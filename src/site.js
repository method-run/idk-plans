import { existsSync } from 'node:fs';
import { mkdir, writeFile, rm, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';
import { normalizeLabel } from './parse.js';
import { rollupText } from './fix.js';
import { titleFromId } from './model.js';
import { readTheme, readLooks, packageLooks } from './theme.js';

export const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-assets');
const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs';
const TASK_SENTINEL = /([a-z]+)/g;

// The colorway of each task state, and of each callout type, and the icon of a callout.
// A part gets its colorway's theme class only when the theme has that colorway; without one
// it looks as it does with no theme.
const STATE_COLORWAYS = { done: 'success', doing: 'warning', blocked: 'danger' };
const CALLOUT_COLORWAYS = {
  note: 'info', info: 'info', abstract: 'info', summary: 'info', tldr: 'info', todo: 'info',
  tip: 'success', hint: 'success', success: 'success', check: 'success', done: 'success',
  warning: 'warning', attention: 'warning', question: 'warning', help: 'warning', faq: 'warning',
  caution: 'danger', danger: 'danger', error: 'danger', failure: 'danger', fail: 'danger', missing: 'danger', bug: 'danger',
  important: 'important', example: 'important',
};
const COLORWAY_ICONS = { info: 'info', success: 'check_circle', warning: 'warning', danger: 'error', important: 'star' };

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A heading id as GitHub makes it: the heading's text in lower case, without
// punctuation, and with each space made a hyphen.
const slug = (html) => html
  .replace(/<[^>]*>/g, '')
  .replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e])
  .toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
  .replace(/ /g, '-');

// GitHub adds -1, -2, and so on to a repeated id on the same page.
const uniqueSlug = (seen, id) => {
  const n = seen.get(id) ?? 0;
  seen.set(id, n + 1);
  return n === 0 ? id : `${id}-${n}`;
};

/** Show #blocked as a tag, except inside code. `theme` is the class of the danger colorway, if any. */
function tagBlocked(html, theme) {
  const cls = theme ? `tag blocked ${theme}` : 'tag blocked';
  return html.split(/(<pre[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>)/).map((part, i) => (
    i % 2 ? part : part.replace(/(^|[\s>(])#blocked\b/g, `$1<span class="${cls}">#blocked</span>`)
  )).join('');
}

/** Site path of a node page, relative to the site root. The root is index.html. */
function pagePath(model, id) {
  return id === model.rootId ? 'index.html' : `${id}/index.html`;
}

/** A link from one page to another page or asset. All links are relative. */
function href(fromPage, toPage) {
  const rel = path.posix.relative(path.posix.dirname(fromPage), toPage) || path.posix.basename(toPage);
  return rel.replace(/(^|\/)index\.html$/, '$1') || './';
}

/** Ids, from the top down, of the first path to a node in a tree. */
function trail(model, tree, id) {
  const t = model.trees[tree];
  const out = [];
  const seen = new Set();
  for (let cur = id; cur && !seen.has(cur); cur = t.parents.get(cur)?.[0]) {
    seen.add(cur);
    out.unshift(cur);
    if (cur === t.top) break;
  }
  return out[0] === t.top ? out : null;
}

function inTree(model, tree, id) {
  const t = model.trees[tree];
  return id === t.top || t.parents.has(id);
}

// The bar and its glyph text are for the eye. A screen reader says `words` instead.
function progressBar(r, stateClass, words) {
  if (!r || r.scope + r.states.deferred + r.states.dropped === 0) return '';
  const pct = (n) => (r.scope ? (100 * n) / r.scope : 0);
  const seg = (cls, n) => (n ? `<span class="${stateClass('seg', cls)}" style="width:${pct(n).toFixed(2)}%"></span>` : '');
  return `<div class="progress" title="${esc(rollupText(r))}">
  <div class="bar" aria-hidden="true">${seg('done', r.done)}${seg('doing', r.states.doing)}${seg('blocked', r.states.blocked)}</div>
  <span class="progress-text" aria-hidden="true">${esc(rollupText(r))}</span>
  <span class="sr-only">${esc(words)}</span>
</div>`;
}

/**
 * The project's own Mermaid browser build, or null if the project does not install `mermaid`.
 * Looks in node_modules from cwd upward, as Node does.
 */
export function findLocalMermaid(cwd) {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');
    if (existsSync(file)) return file;
    if (path.dirname(dir) === dir) return null;
  }
}

/** Build the whole site into outDir. Returns the list of written pages. */
export async function buildSite(project, outDir, options = {}) {
  const { model, cwd, config } = project;
  const siteConfig = { ...(config.site ?? {}), ...options };
  const sourceUrl = siteConfig.sourceUrl?.replace(/\/$/, '') ?? null;
  const siteTitle = siteConfig.title ?? model.nodes.get(model.rootId)?.title ?? 'Architecture';
  const treeOrder = [model.primary, ...Object.keys(model.trees).filter((t) => t !== model.primary)];

  // Backlinks.
  const backlinks = new Map();
  for (const node of model.nodes.values()) {
    for (const target of node.links ?? []) {
      if (!backlinks.has(target)) backlinks.set(target, []);
      backlinks.get(target).push(node.id);
    }
  }

  // "local" copies the project's Mermaid, so diagrams work offline. It is a
  // classic script, not a module, because browsers block modules on file:// pages.
  const mermaidMode = siteConfig.mermaid ?? 'cdn';
  if (!['cdn', 'local'].includes(mermaidMode)) throw new Error(`site.mermaid must be "cdn" or "local"`);
  const localMermaid = mermaidMode === 'local' ? findLocalMermaid(cwd ?? '.') : null;
  if (mermaidMode === 'local' && !localMermaid) {
    throw new Error('site.mermaid is "local", but the mermaid package is not installed; run `npm install --save-dev mermaid`');
  }

  // A themetron theme (site.theme): loaded before site.css, which reads its tokens.
  const theme = siteConfig.theme ? await readTheme(cwd ?? '.', siteConfig.theme) : null;
  // themetron's looks.css, loaded after the theme: the looks read its tokens. From site.looks,
  // or, for a theme built from inputs, from the same themetron, unless site.looks is false.
  if (siteConfig.looks && !theme) throw new Error('site.looks needs a theme: set site.theme, or use --theme');
  const looksFile = siteConfig.looks ? await readLooks(cwd ?? '.', siteConfig.looks)
    : theme?.inputs && siteConfig.looks !== false ? await packageLooks() : null;
  if (looksFile) theme.looks = true;
  const colorway = (name) => theme?.classes[name] ?? null;
  const classes = (...names) => names.filter(Boolean).join(' ');
  // A part that shows a task state: its own class, the state, and the state's colorway.
  const stateClass = (part, state) => classes(part, state, colorway(STATE_COLORWAYS[state === 'partial' ? 'doing' : state]));
  const markClass = (state) => classes('task-mark', colorway(STATE_COLORWAYS[state]));
  const icon = (name) => (theme?.icons && name ? `<span class="icon" aria-hidden="true">${name}</span>` : '');
  // A theme with looks (the "looks" export) draws the site's buttons, field, panels, and tags
  // with themetron's own tm-look-* classes. Without them, site.css draws these parts itself.
  const look = (name) => (theme?.looks ? `tm-look-${name}` : null);
  const blockedTag = (html) => tagBlocked(html, classes(colorway('danger'), colorway('danger') && look('tint')));
  // A rollup in words, for screen readers: the counts, and where the tasks come from. `here`
  // is true on the node's own page, which says "this page"; elsewhere it says "its own tasks".
  const STATE_WORDS = { todo: 'to do', doing: 'in progress', blocked: 'blocked', done: 'done', deferred: 'deferred', dropped: 'dropped' };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const counted = (r) => r && r.scope + r.states.deferred + r.states.dropped > 0;
  const rollupWords = (node, tree, here) => {
    const r = node?.rollup?.[tree];
    if (!counted(r)) return '';
    const status = node.tasks?.find((t) => t.implicit);
    if (status) return `Status: ${STATE_WORDS[status.state]}.`;
    const own = node.tasks?.length > 0;
    const kids = (model.trees[tree].children.get(node.id) ?? []).filter((k) => counted(model.nodes.get(k)?.rollup?.[tree])).length;
    const pages = plural(kids, 'child page');
    const ownTasks = here ? "this page's tasks" : 'its own tasks';
    const from = own && kids ? `${here ? 'this page' : 'its own tasks'} and ${pages}` : own ? ownTasks : pages;
    const counts = r.scope ? `${r.done} of ${plural(r.scope, 'task')} done, ${r.percent}%` : 'no open tasks';
    const more = ['blocked', 'deferred', 'dropped'].filter((st) => r.states[st]).map((st) => `${r.states[st]} ${st}`);
    return `Progress: ${counts}, from ${from}.${more.length ? ` ${more.join(', ')}.` : ''}`;
  };
  const bar = (node, tree, here = false) => progressBar(node?.rollup?.[tree], stateClass, rollupWords(node, tree, here));

  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, 'assets'), { recursive: true });
  for (const asset of ['site.css', 'site.js']) {
    await copyFile(path.join(ASSETS, asset), path.join(outDir, 'assets', asset));
  }
  if (theme) await writeFile(path.join(outDir, 'assets', 'theme.css'), theme.css);
  if (looksFile) await writeFile(path.join(outDir, 'assets', 'looks.css'), looksFile.css);
  if (localMermaid) await copyFile(localMermaid, path.join(outDir, 'assets', 'mermaid.min.js'));

  // Search index, as a script so that the site also works from file://.
  const index = [...model.nodes.values()].map((n) => ({
    id: n.id,
    title: n.title,
    summary: n.summary ?? '',
    aliases: n.aliases,
    kind: n.kind,
    url: pagePath(model, n.id),
  }));
  await writeFile(path.join(outDir, 'assets', 'search-index.js'),
    `window.IDK_INDEX = ${JSON.stringify(index)};\n`);

  const nodeLink = (fromPage, id, text, anchor = '') => {
    const n = model.nodes.get(id);
    return `<a href="${esc(href(fromPage, pagePath(model, id)) + anchor)}">${text ?? esc(n?.title ?? id)}</a>`;
  };

  // ── Markdown rendering ────────────────────────────────────────────
  // Generated blocks: the site draws `children` and `trees` itself, in the same
  // place; it drops `progress` and `zoom` (the page header and the diagram links
  // replace them).
  // A page's description, for search engines and link previews: its summary; or the first
  // paragraph of its body, as plain text; or, for a group with no file, the pages in it.
  const describe = (node, kids) => {
    if (node.summary) return node.summary;
    if (node.doc) {
      const { lines, bodyStart, generated, firstHeading } = node.doc;
      const skip = (i) => i < bodyStart || i === firstHeading?.line || generated.some((g) => i >= g.start && i <= g.end);
      const text = lines.filter((_, i) => !skip(i)).join('\n');
      const first = new Marked({ gfm: true }).lexer(text).find((t) => t.type === 'paragraph');
      if (!first) return null;
      const plain = first.text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
      return plain.length > 160 ? `${plain.slice(0, plain.lastIndexOf(' ', 159))}…` : plain;
    }
    const titles = kids.map((k) => model.nodes.get(k)?.title).filter(Boolean);
    if (!titles.length) return null;
    const list = titles.length > 2 ? `${titles.slice(0, -1).join(', ')}, and ${titles.at(-1)}` : titles.join(' and ');
    return `${node.title} in ${siteTitle}: ${list}.`;
  };

  const renderBody = (node, fromPage, blocks) => {
    const doc = node.doc;
    const drop = new Set();
    for (let i = 0; i < doc.bodyStart; i++) drop.add(i);
    if (doc.firstHeading?.level === 1) drop.add(doc.firstHeading.line);
    const lines = doc.lines.map((l) => l);
    for (const g of doc.generated) {
      for (let i = g.start; i <= g.end; i++) drop.add(i);
      if (blocks[g.name]) {
        drop.delete(g.start);
        lines[g.start] = `\uE002${g.name}\uE003`;
      }
    }
    for (const task of doc.tasks) {
      lines[task.line] = lines[task.line].replace(`[${task.mark}]`, `${task.state}`);
    }

    const md = new Marked({ gfm: true });
    const headingIds = new Map();
    md.use({
      renderer: {
        // Ids as GitHub makes them, so a link to `page.md#heading` works on GitHub and here.
        heading(token) {
          const text = this.parser.parseInline(token.tokens);
          const id = uniqueSlug(headingIds, slug(text));
          return `<h${token.depth} id="${esc(id)}">${text}</h${token.depth}>\n`;
        },
        // Callouts (`> [!note]- Title`) are the second form of a collapsible section.
        blockquote(token) {
          const m = token.text.match(/^\[!([\w-]+)\]([+-]?)[ \t]*(.*)(?:\n|$)/);
          if (!m) return false;
          const [head, type, fold, title] = m;
          const label = title ? md.parseInline(title) : esc(titleFromId(type.toLowerCase()));
          const body = md.parse(token.text.slice(head.length));
          const kind = CALLOUT_COLORWAYS[type.toLowerCase()];
          const attrs = `class="${classes('callout', colorway(kind))}" data-callout="${esc(type.toLowerCase())}"`;
          const heading = `${icon(COLORWAY_ICONS[kind])}${label}`;
          if (!fold) return `<div ${attrs}><p class="callout-title">${heading}</p>\n${body}</div>\n`;
          return `<details ${attrs}${fold === '+' ? ' open' : ''}><summary>${heading}</summary>\n${body}</details>\n`;
        },
        link(token) {
          const text = this.parser.parseInline(token.tokens);
          const target = token.href;
          const hash = target.indexOf('#');
          const anchor = hash > 0 ? target.slice(hash) : '';
          const t = token.title != null ? model.labels.get(normalizeLabel(token.title)) : null;
          if (t) return nodeLink(fromPage, t, text, anchor);
          if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) {
            return `<a href="${esc(target)}">${text}</a>`;
          }
          const [p] = target.split('#');
          let rel;
          try { rel = path.posix.normalize(path.posix.join(path.posix.dirname(node.file), decodeURIComponent(p))); } catch { rel = p; }
          const linked = model.byFile.get(rel) ?? model.byFile.get(path.posix.join(rel, 'README.md'));
          if (linked) return nodeLink(fromPage, linked.id, text, anchor);
          if (sourceUrl) return `<a class="source" href="${esc(`${sourceUrl}/${rel}${anchor}`)}">${text}</a>`;
          return `<span class="source">${text}</span>`;
        },
        code(token) {
          if (token.lang === 'mermaid') {
            const map = {};
            const words = token.text.replace(/"[^"]*"|\|[^|]*\||\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
              .match(/[A-Za-z0-9][A-Za-z0-9_-]*/g) ?? [];
            for (const w of words) {
              const id = w.toLowerCase().replace(/_/g, '-');
              const n = model.nodes.get(id);
              if (n && !n.virtual && id !== node.id) map[w] = href(fromPage, pagePath(model, id));
            }
            return `<pre class="mermaid" data-links="${esc(JSON.stringify(map))}">${esc(token.text)}</pre>\n`;
          }
          return false;
        },
      },
    });

    let html = md.parse(lines.filter((_, i) => !drop.has(i)).join('\n'));
    html = html.replace(/(?:<p>)?\uE002([a-z-]+)\uE003(?:<\/p>)?/g, (_, name) => blocks[name]());
    html = html.replace(TASK_SENTINEL, (_, state) => `<span class="${markClass(state)}" data-state="${state}" title="${state}"></span>`);
    return blockedTag(html);
  };

  // ── Page parts ────────────────────────────────────────────────────
  const sidebarTree = (fromPage, tree, currentId) => {
    const t = model.trees[tree];
    const open = new Set(inTree(model, tree, currentId) ? trail(model, tree, currentId) ?? [] : []);
    const item = (id, seen) => {
      const n = model.nodes.get(id);
      const kids = (t.children.get(id) ?? []).filter((k) => !seen.has(k));
      // A row: a chevron (an empty space for a leaf), then the link. A branch's chevron is a
      // button that opens and closes the pages below it (site.js). Without JS, every branch is open.
      const row = id === currentId ? 'row current' : 'row';
      const link = `<a href="${esc(href(fromPage, pagePath(model, id)))}"${id === currentId ? ' aria-current="page"' : ''}>${esc(n.title)}${badgeDot(n.rollup?.[tree])}</a>`;
      if (!kids.length) return `<li><div class="${row}"><span class="twisty" aria-hidden="true"></span>${link}</div></li>`;
      const list = `tree-${tree}-${id}`;
      const twisty = `<button type="button" class="twisty branch" aria-expanded="${open.has(id) || id === t.top}" aria-controls="${esc(list)}" aria-label="Pages in ${esc(n.title)}">${icon('chevron_right')}</button>`;
      const inner = kids.map((k) => item(k, new Set([...seen, k]))).join('');
      return `<li><div class="${row}">${twisty}${link}</div><ul id="${esc(list)}">${inner}</ul></li>`;
    };
    return `<ul class="tree">${item(t.top, new Set([t.top]))}</ul>`;
  };

  // A switch for color mode or contrast. It sets data-tm-mode or data-tm-contrast on <html>.
  const lookSwitch = (key, label, values) => `<span>${label}</span><div class="switch segmented" role="group" aria-label="${label}" data-look="${key}">${
    values.map((v, i) => `<button type="button" data-value="${i ? v.toLowerCase() : ''}">${v}</button>`).join('')}</div>`;

  const badgeDot = (r) => {
    if (!r || !r.scope) return '';
    const cls = r.done === r.scope ? 'done' : r.done === 0 ? 'todo' : 'partial';
    const words = cls === 'done' ? 'done' : cls === 'todo' ? 'not started' : `${r.percent}% done`;
    return `<span class="sr-only">, ${words}${r.states.blocked ? `, ${r.states.blocked} blocked` : ''}</span> <span class="${stateClass('dot', cls)}" title="${esc(rollupText(r))}" aria-hidden="true"></span>`;
  };

  const layout = ({ page, title, description, currentId, main }) => {
    const root = (p) => href(page, p);
    const selected = treeOrder.find((t) => currentId && inTree(model, t, currentId)) ?? treeOrder[0];
    const tabs = treeOrder.map((tree) => `<button type="button" role="tab" data-tree="${esc(tree)}" aria-selected="${tree === selected}" title="${esc(model.trees[tree].title)}">${esc(model.trees[tree].title)}</button>`).join('');
    const panels = treeOrder.map((tree) => `<div class="tree-panel" data-tree="${esc(tree)}"${tree === selected ? '' : ' hidden'}>${sidebarTree(page, tree, currentId)}</div>`).join('');
    return `<!doctype html>
<html lang="en"${theme?.root || theme?.looks ? ` class="${classes(theme.root, theme.looks && 'tm-looks')}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(siteTitle)}</title>
${description ? `<meta name="description" content="${esc(description)}">\n` : ''}${!localMermaid && main.includes('<pre class="mermaid"') ? `<link rel="preconnect" href="${new URL(MERMAID_URL).origin}" crossorigin>\n` : ''}<script>document.documentElement.classList.add('js');
try {
  const look = JSON.parse(localStorage.getItem('idk-look') || '{}');
  const html = document.documentElement;
  for (const k of ['tmMode', 'tmContrast', 'sidebar']) if (look[k]) html.dataset[k] = look[k];
  if (look.sidebarWidth > 0) html.style.setProperty('--sidebar', look.sidebarWidth + 'px');
} catch { /* storage may be blocked */ }</script>
${theme?.fonts.length ? `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${theme.fonts.map((url) => `<link rel="stylesheet" href="${esc(url)}">\n`).join('')}` : ''}${theme ? `<link rel="stylesheet" href="${root('assets/theme.css')}">\n` : ''}${looksFile ? `<link rel="stylesheet" href="${root('assets/looks.css')}">\n` : ''}<link rel="stylesheet" href="${root('assets/site.css')}">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="topbar" data-tm-mode="dark">
  <button type="button" class="${classes('menu', look('quiet'))}" aria-label="Show navigation" aria-expanded="false">${icon('menu') || '☰'}</button>
  <a class="site-title" href="${root('index.html')}">${esc(siteTitle)}</a>
  <nav class="top-links"><a href="${root('tasks.html')}">Tasks</a><a href="${root('pages.html')}">Index</a></nav>
  <div class="search"><input type="search"${theme?.looks ? ` class="${look('field')}"` : ''} placeholder="Search pages" aria-label="Search pages"><ul class="results" hidden></ul></div>
</header>
<div class="shell">
<nav class="sidebar" aria-label="Site map" data-tm-mode="dark">
  <div class="sidebar-scroll" id="sidebar-content">
  <div class="tabs segmented" role="tablist">${tabs}</div>
  ${panels}
  </div>
  <div class="sidebar-foot">
    <button type="button" class="${classes('ghost gear', look('ghost'))}" popovertarget="settings" aria-label="Settings" title="Settings">${icon('settings') || '⚙\uFE0E'}</button>
    <div class="${classes('settings', look('surface'), theme?.looks && 'tm-enter-pop')}" id="settings" popover>${lookSwitch('tmMode', 'Mode', ['Auto', 'Light', 'Dark'])}${theme ? lookSwitch('tmContrast', 'Contrast', ['Auto', 'Base', 'More']) : ''}</div>
    <button type="button" class="${classes('ghost collapse', look('ghost'))}" aria-controls="sidebar-content" aria-expanded="true" aria-label="Collapse the sidebar" title="Collapse the sidebar">${icon('chevron_left') || '<span class="glyph">‹</span>'}</button>
  </div>
  <div class="resize" role="separator" aria-orientation="vertical" aria-label="Sidebar width" aria-controls="sidebar-content" tabindex="0"></div>
</nav>
<main id="main">
${main}
</main>
</div>
<script>window.IDK_ROOT = ${JSON.stringify(root('index.html').replace(/index\.html$|\.\/$/, '') || './')};</script>
<script src="${root('assets/search-index.js')}" defer></script>
<script src="${root('assets/site.js')}" defer></script>
<script type="module">
  const blocks = document.querySelectorAll('pre.mermaid');
  if (blocks.length) {
    const mermaid = ${localMermaid
    ? `await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = ${JSON.stringify(root('assets/mermaid.min.js'))};
      s.onload = () => resolve(window.mermaid);
      s.onerror = reject;
      document.head.append(s);
    })`
    : `(await import('${MERMAID_URL}')).default`};
    const mode = document.documentElement.dataset.tmMode;
    const dark = mode ? mode === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    // In the dark theme, Mermaid's arrow labels are 4.4:1. A darker label background makes them 4.5:1 or more.
    mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', themeVariables: dark ? { edgeLabelBackground: '#404040' } : {}, securityLevel: 'strict', fontFamily: getComputedStyle(document.body).fontFamily });
    await mermaid.run({ nodes: blocks });
    // A phone does not shrink a diagram below this width (site.css).
    for (const svg of document.querySelectorAll('pre.mermaid svg')) svg.style.setProperty('--natural-width', svg.viewBox.baseVal.width + 'px');
    window.idkLinkDiagrams?.();
    window.idkScrollers?.();
  }
</script>
</body>
</html>
`;
  };

  const crumbs = (page, tree, id) => {
    const ids = trail(model, tree, id);
    if (!ids || ids.length < 2) return '';
    return `<nav class="crumbs" aria-label="${esc(model.trees[tree].title)} path">${ids.slice(0, -1)
      .map((c) => nodeLink(page, c)).join('<span aria-hidden="true">›</span>')}</nav>`;
  };

  // Every tree except the primary one, as nested lists (for a `trees` block).
  const treeOverview = (page) => treeOrder.slice(1).map((tree) => {
    const t = model.trees[tree];
    const list = (id, seen) => {
      const kids = (t.children.get(id) ?? []).filter((k) => !seen.has(k));
      if (!kids.length) return '';
      return `<ul>${kids.map((k) => {
        const n = model.nodes.get(k);
        return `<li>${nodeLink(page, k)}${badgeDot(n.rollup?.[tree])}${list(k, new Set([...seen, k]))}</li>`;
      }).join('')}</ul>`;
    };
    return `<div class="view"><h3>${nodeLink(page, t.top, esc(t.title))}</h3>${bar(model.nodes.get(t.top), tree)}<div class="tree-overview">${list(t.top, new Set([t.top]))}</div></div>`;
  }).join('');

  const card = (page, id, tree) => {
    const n = model.nodes.get(id);
    return `<li class="${classes('card', look('surface'))}"><a href="${esc(href(page, pagePath(model, id)))}"><span class="card-title">${esc(n.title)}</span>${n.virtual ? '<span class="kind">group</span>' : n.kind ? `<span class="kind">${esc(n.kind)}</span>` : ''}</a>
  ${n.summary ? `<p>${esc(n.summary)}</p>` : ''}${bar(n, tree)}</li>`;
  };

  const written = [];
  const write = async (page, html) => {
    const file = path.join(outDir, page);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, html);
    written.push(page);
  };

  // ── Node pages ────────────────────────────────────────────────────
  for (const node of model.nodes.values()) {
    const page = pagePath(model, node.id);
    const primaryKids = model.trees[model.primary].children.get(node.id) ?? [];
    const otherTrees = treeOrder.slice(1).filter((t) => inTree(model, t, node.id));
    const homeTree = inTree(model, model.primary, node.id) ? model.primary : otherTrees[0] ?? model.primary;

    let main = '';
    main += crumbs(page, homeTree, node.id);
    main += `<h1>${esc(node.title)}</h1>`;
    const meta = [node.virtual ? 'group' : node.kind, node.status ? `status: ${node.status}` : null].filter(Boolean);
    if (meta.length) main += `<p class="meta">${meta.map(esc).join(' · ')}</p>`;
    main += bar(node, homeTree, true);
    if (node.summary) main += `<p class="lead">${esc(node.summary)}</p>`;
    const kids = homeTree === model.primary ? primaryKids : model.trees[homeTree].children.get(node.id) ?? [];
    const childCards = () => `<ul class="cards">${kids.map((k) => card(page, k, homeTree)).join('')}</ul>`;
    let placedChildren = false;
    if (node.doc) {
      const blocks = {
        children: () => { placedChildren = true; return kids.length ? childCards() : ''; },
        trees: () => treeOverview(page),
      };
      main += `<article class="body">${renderBody(node, page, blocks)}</article>`;
    }
    if (kids.length && !placedChildren) {
      main += `<section><h2>Parts</h2>${childCards()}</section>`;
    }

    const places = otherTrees.filter((t) => t !== homeTree);
    if (places.length) {
      main += '<section><h2>In other views</h2>';
      for (const t of places) {
        const tKids = model.trees[t].children.get(node.id) ?? [];
        main += `<div class="view"><h3>${esc(model.trees[t].title)}</h3>${crumbs(page, t, node.id) || '<p class="meta">Top level</p>'}${bar(node, t, true)}`;
        if (tKids.length) main += `<ul class="cards">${tKids.map((k) => card(page, k, t)).join('')}</ul>`;
        main += '</div>';
      }
      main += '</section>';
    }

    const back = (backlinks.get(node.id) ?? []).filter((b) => model.nodes.has(b));
    if (back.length) {
      main += `<section><h2>Linked from</h2><ul class="links">${back.map((b) => `<li>${nodeLink(page, b)}</li>`).join('')}</ul></section>`;
    }

    if (node.file) {
      const src = sourceUrl ? `<a href="${esc(`${sourceUrl}/${node.file}`)}">${esc(node.file)}</a>` : esc(node.file);
      main += `<footer class="page-footer">Source: ${src}${node.code.length ? ` · Code: ${node.code.map((c) => (sourceUrl ? `<a href="${esc(`${sourceUrl}/${c}`)}">${esc(c)}</a>` : esc(c))).join(', ')}` : ''}</footer>`;
    }

    await write(page, layout({ page, title: node.title, description: describe(node, kids), currentId: node.id, main }));
  }

  // ── Tasks page ────────────────────────────────────────────────────
  {
    const page = 'tasks.html';
    const groups = { blocked: [], doing: [], todo: [] };
    for (const id of orderedIds(model)) {
      const n = model.nodes.get(id);
      for (const task of n.tasks ?? []) {
        if (groups[task.state] && !task.implicit) groups[task.state].push({ id, task });
      }
    }
    const titles = { blocked: 'Blocked', doing: 'In progress', todo: 'To do' };
    let main = `<h1>Tasks</h1>${bar(model.nodes.get(model.rootId), model.primary)}<p class="lead">Every open task, grouped by state and then by page. Deferred and dropped tasks are on their pages.</p>`;
    for (const state of ['blocked', 'doing', 'todo']) {
      const items = groups[state];
      main += `<section><h2>${titles[state]} <span class="count">${items.length}</span></h2>`;
      if (!items.length) { main += '<p class="meta">None.</p></section>'; continue; }
      let current = null;
      for (const { id, task } of items) {
        if (id !== current) {
          if (current) main += '</ul>';
          main += `<h3>${nodeLink(page, id)}</h3><ul class="task-list">`;
          current = id;
        }
        const md = new Marked();
        const text = blockedTag(md.parseInline(task.text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')));
        main += `<li><span class="${markClass(state)}" data-state="${state}"></span>${text}</li>`;
      }
      main += '</ul></section>';
    }
    await write(page, layout({ page, title: 'Tasks', description: `The tasks of ${siteTitle}, by page.`, currentId: null, main }));
  }

  // ── Index ─────────────────────────────────────────────────────────
  // Every page title and alias. A project's own glossary page can then use the name
  // "Glossary" for its terms.
  {
    const page = 'pages.html';
    const entries = [];
    for (const n of model.nodes.values()) {
      entries.push({ term: n.title, id: n.id, summary: n.summary });
      for (const a of n.aliases) {
        if (normalizeLabel(a) !== normalizeLabel(n.title)) entries.push({ term: a, id: n.id, see: n.title });
      }
    }
    entries.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }));
    let main = '<h1>Index</h1><p class="lead">Every page and every other name for it. Each term has one home page.</p><dl class="page-index">';
    for (const e of entries) {
      main += e.see
        ? `<dt>${esc(e.term)}</dt><dd>See ${nodeLink(page, e.id, esc(e.see))}.</dd>`
        : `<dt>${nodeLink(page, e.id, esc(e.term))}</dt><dd>${esc(e.summary ?? '')}</dd>`;
    }
    main += '</dl>';
    await write(page, layout({ page, title: 'Index', description: `Every page of ${siteTitle}, and the other names for each page.`, currentId: null, main }));

    // The Index was glossary.html before 0.5. Keep old links working.
    await write('glossary.html', '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Index</title>'
      + '<meta name="robots" content="noindex"><link rel="canonical" href="pages.html">'
      + '<meta http-equiv="refresh" content="0; url=pages.html"></head>'
      + '<body><p>The index moved to <a href="pages.html">pages.html</a>.</p></body></html>\n');
  }

  return written;
}

/** Node ids in primary-tree order, then nodes that are only in other trees. */
function orderedIds(model) {
  const out = [];
  const seen = new Set();
  const walk = (tree, id) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    for (const k of model.trees[tree].children.get(id) ?? []) walk(tree, k);
  };
  for (const tree of [model.primary, ...Object.keys(model.trees)]) walk(tree, model.trees[tree].top);
  for (const id of model.nodes.keys()) if (!seen.has(id)) out.push(id);
  return out;
}
