import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { serveSite } from '../src/serve.js';

const CONFIG = JSON.stringify({ root: { file: 'README.md', id: 'demo' } });
const README = (text) => `# Demo\n\n${text}\n`;

/** Read server-sent events until one has the given name. */
async function nextEvent(res, name) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error('event stream ended');
    buffer += decoder.decode(value, { stream: true });
    for (const message of buffer.split('\n\n').slice(0, -1)) {
      const event = message.match(/^event: (.*)$/m)?.[1];
      if (event === name) { reader.cancel(); return JSON.parse(message.match(/^data: (.*)$/m)[1]); }
    }
    buffer = buffer.slice(buffer.lastIndexOf('\n\n') + 2);
  }
}

test('serve: serves the site with live reload, and rebuilds when a file changes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'idk-serve-'));
  await writeFile(path.join(dir, 'idk-plans.config.json'), CONFIG);
  await writeFile(path.join(dir, 'README.md'), README('First version.'));
  const server = await serveSite(dir, { port: 0 });
  try {
    let page = await (await fetch(server.url)).text();
    assert.match(page, /First version\./);
    assert.match(page, /new EventSource\("\/__idk-plans\/events"\)/);
    assert.equal((await fetch(`${server.url}assets/site.css`)).headers.get('content-type'), 'text/css; charset=utf-8');
    assert.equal((await fetch(`${server.url}nope.html`)).status, 404);
    assert.equal((await fetch(`${server.url}..%2f..%2fetc/passwd`)).status, 404);

    const events = await fetch(`${server.url}__idk-plans/events`);
    const reloaded = nextEvent(events, 'reload');
    await writeFile(path.join(dir, 'README.md'), README('Second version.'));
    await reloaded;
    page = await (await fetch(server.url)).text();
    assert.match(page, /Second version\./);
    // Each good build writes the progress note.
    assert.match(await readFile(path.join(dir, 'PROGRESS.md'), 'utf8'), /^# Progress\n/);

    const failed = nextEvent(await fetch(`${server.url}__idk-plans/events`), 'problems');
    await writeFile(path.join(dir, 'idk-plans.config.json'), '{ not json');
    const [problem] = await failed;
    assert.equal(problem.severity, 'error');
    assert.match(problem.text, /^error {2}\(project\) {2}idk-plans\.config\.json:/);
    // The last good site is still served, with the error on it.
    page = await (await fetch(server.url)).text();
    assert.match(page, /Second version\./);
    assert.match(page, /idk-plans\.config\.json:/);
  } finally {
    await server.close();
    await rm(dir, { recursive: true });
  }
});

test('serve: starts without a site when there is an error, and builds it when the error is fixed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'idk-serve-'));
  await writeFile(path.join(dir, 'README.md'), README('No frontmatter.'));
  const lines = [];
  const server = await serveSite(dir, { port: 0, log: (line) => lines.push(line) });
  try {
    assert.match(lines.join('\n'), /not built: 1 error[^]*error {2}\(project\) {2}there is no root page.*\[no-root\]/);
    const waiting = await fetch(`${server.url}any/page/`);
    assert.equal(waiting.status, 200);
    assert.match(await waiting.text(), /there is no root page/);

    const reloaded = nextEvent(await fetch(`${server.url}__idk-plans/events`), 'reload');
    await writeFile(path.join(dir, 'README.md'), `---\nid: demo\ntitle: Demo\n---\n${README('Now a node.')}`);
    await reloaded;
    const page = await (await fetch(server.url)).text();
    assert.match(page, /Now a node\./);
    // Pages build with a warning, and show it.
    assert.match(page, /warning {2}README\.md:1 {2}summary is required {2}\[bad-field\]/);
  } finally {
    await server.close();
    await rm(dir, { recursive: true });
  }
});

test('serve: rebuilds when the theme changes, also from outside the project', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'idk-serve-'));
  const themes = await mkdtemp(path.join(tmpdir(), 'idk-theme-'));
  const theme = path.join(themes, 'theme.css');
  await writeFile(path.join(dir, 'idk-plans.config.json'), CONFIG);
  await writeFile(path.join(dir, 'README.md'), README('Themed.'));
  await writeFile(theme, ':root { --tm-bg-canvas: white; }');
  const server = await serveSite(dir, { port: 0, siteOptions: { theme } });
  try {
    assert.match(await (await fetch(`${server.url}assets/theme.css`)).text(), /white/);
    const reloaded = nextEvent(await fetch(`${server.url}__idk-plans/events`), 'reload');
    await writeFile(theme, ':root { --tm-bg-canvas: black; }');
    await reloaded;
    assert.match(await (await fetch(`${server.url}assets/theme.css`)).text(), /black/);
  } finally {
    await server.close();
    await rm(dir, { recursive: true });
    await rm(themes, { recursive: true });
  }
});

test('serve: rebuilds when the site assets change, and asks for a restart when its code changes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'idk-serve-'));
  const assets = await mkdtemp(path.join(tmpdir(), 'idk-assets-'));
  const code = await mkdtemp(path.join(tmpdir(), 'idk-code-'));
  await writeFile(path.join(dir, 'idk-plans.config.json'), CONFIG);
  await writeFile(path.join(dir, 'README.md'), README('Assets.'));
  const lines = [];
  const server = await serveSite(dir, { port: 0, log: (line) => lines.push(line), own: { assets, code, restartsItself: false } });
  try {
    // Each connection learns the server's id, so a page can tell when the server restarted.
    const hello = await fetch(`${server.url}__idk-plans/events`);
    const reader = hello.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    reader.cancel();
    assert.match(first, /^event: hello\ndata: \d+-\d+\n\n/);

    const reloaded = nextEvent(await fetch(`${server.url}__idk-plans/events`), 'reload');
    await writeFile(path.join(assets, 'site.css'), 'body {}');
    await reloaded;

    const warned = nextEvent(await fetch(`${server.url}__idk-plans/events`), 'problems');
    await writeFile(path.join(code, 'site.js'), '// new code');
    const [note] = await warned;
    assert.equal(note.severity, 'warn');
    assert.match(note.text, /idk-plans changed \(.*site\.js\); restart serve/);
    assert.ok(lines.some((l) => /restart serve/.test(l)));
  } finally {
    await server.close();
    for (const d of [dir, assets, code]) await rm(d, { recursive: true });
  }
});
