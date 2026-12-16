---
id: spec
title: Specification
summary: The format of idk-plans files. It defines nodes, trees, tasks, rollups, links, generated blocks, and the checks.
parent: idk-plans
kind: reference
order: 1
aliases: [Specification]
tags: [system/spec]
---
# idk-plans specification

**Version:** 0.5.0-draft · **Status:** draft, expect breaking changes

idk-plans is a convention for keeping a project's architecture and progress in plain Markdown files that live next to the code. A tool reads those files, checks them, keeps generated parts current, and can build a website from them.

The files stay useful without the tool. Any Markdown viewer (a code host, a notes app, an editor) shows readable text, working links, and the tasks. The site, `tree`, and the progress note (7.6) show the progress. The [Tested viewers](./docs/compatibility.md "compatibility") page lists the viewers that we test.

## 1. Goals

1. A reader can understand the whole system from the top page alone, and can open more detail when they need it.
2. Each concept has exactly one home page. Other pages link to it.
3. Every page can be reached from the root page.
4. Progress is recorded only on tasks. The site, `tree`, and the progress note show progress that the tool calculates from the tasks below them. The files do not store it, so two branches that tick different tasks do not conflict.
5. One page can appear in more than one tree (for example, "parts of the system" and "security concerns").
6. The source files are Markdown, YAML frontmatter, and Mermaid. People can read and edit them without the tool.
7. The tool can find stale or broken content before it is pushed.

## 2. Terms

| Term | Meaning |
|---|---|
| **node** | One Markdown file that has an `id` in its frontmatter. |
| **id** | The stable name of a node. A short, readable stub, such as `trust-store`. |
| **tree** | One way to arrange nodes, such as `system` or `concern`. Each tree has a name. |
| **primary tree** | The tree that gives each node its home. It sets the breadcrumbs and the site URL. |
| **parent** | The node directly above a node in a tree. |
| **path** | A list of ids, separated by dots, from the top of a tree down to a node. Example: `security.peer-auth`. |
| **virtual node** | A node that a path names but no file defines. The tool creates an index page for it. |
| **task** | One checkbox list item in a node's body. |
| **rollup** | The progress of a node: the tasks it owns plus every task below it in a tree. |
| **generated block** | Part of a file that the tool writes. Marked with HTML comments. |

## 3. Nodes

A Markdown file is a node when its frontmatter has an `id`. The tool ignores Markdown files without frontmatter `id`, except the root (see 3.4).

### 3.1 Where nodes live

Put a node next to what it describes:

- For a module or directory, use that directory's `README.md`. Code hosts show this file when you open the directory.
- For a concern that has no single directory, put the file in a docs folder (for example `docs/concerns/security.md`).

The configuration (section 9) sets which files the tool scans.

### 3.2 Frontmatter

```yaml
---
id: trust-store                 # required, unique in the project
title: Trust store              # required
summary: >-                     # required, one or two plain sentences
  Keeps the list of peers that you trust, and their public keys.
parent: gateway                 # required, except on the root
parents:                        # optional, positions in other trees
  concern: security.peer-auth
kind: module                    # optional, see 3.3
status: todo                    # optional, see 5.4
code:                           # optional, paths from the project root
  - gateway/server/src/trust/
aliases: [trusted peers]        # optional, other names for search and the index
order: 2                        # optional, position among siblings
---
```

**id**

- Lowercase letters, digits, and single hyphens: `^[a-z0-9]+(-[a-z0-9]+)*$`.
- Unique in the project, across all trees.
- Do not change an id after other pages link to it. If you must change it, the `fix` command updates the links (see 7.2).

**title**: short name for headings, links, and diagrams.

**summary**: the plain-language description of the node. See section 6.

**parent**: the id of the parent in the primary tree. Every node except the root must have one. Short for `parents.<primary tree>`.

**parents**: a map from tree name to a parent reference in that tree. See section 4.

**order**: a number that sets the position of the node among its siblings. Siblings with an order come first, from low to high. The other siblings follow, sorted by title.

**aliases**: other names for the node. `fix` adds the `title` to `aliases` when it is not there, so that viewers which show file names, where many pages are `README.md`, can find the page by its title.

**code**: files or directories that this node describes. Paths start at the project root. The tool reports paths that do not exist.

### 3.3 Kinds

`kind` is optional. It changes how the site shows a node and which checks apply. It does not change rollups.

| Kind | Use for |
|---|---|
| `system` | The root, or a whole deployable thing. |
| `module` | A part of the code with clear edges. |
| `feature` | Something a user can do. |
| `concern` | A topic that crosses modules, such as security. |
| `guide` | Instructions for people, such as setup steps. |
| `reference` | Facts to look up, such as a protocol format. |
| `plan` | Work that is not finished yet. See section 8. |

If you do not give a kind, the node is a `module` when it has a `code` field, and a `reference` when it does not.

### 3.4 The root

The project has one root node: the top of the primary tree. The root is usually the project `README.md`.

The root can have frontmatter like any other node. If you do not want frontmatter in the README, set `root` in the configuration. The tool then treats that file as a node with the id from the configuration and the title from its first heading.

## 4. Trees

### 4.1 Tree names

The configuration lists the trees. One of them is the primary tree. If the configuration lists no trees, there is one tree, named `system`, and it is primary.

A tree name follows the same rules as an id. In the primary tree, the top is the root. In each other tree, the top is a virtual node whose id is the tree name, unless a real node has that id.

### 4.2 The primary tree

- Each non-root node has exactly one primary parent.
- The primary tree must have no cycles.
- Each node must reach the root through its primary parents.

Together these rules mean that every node can be reached from the root, and every node has one home.

### 4.3 Other trees

A node can be in any other tree. Use `parents`:

```yaml
parents:
  concern: security.peer-auth          # one parent
  journey:                             # more than one parent
    - onboarding.add-a-friend
    - recovery
```

In trees other than the primary tree, a node can have more than one parent. The first parent is the one that the site uses for breadcrumbs.

A node that is not in a tree is not shown in that tree. That is valid.

### 4.4 Paths

A parent reference is a path: ids separated by dots. The last id is the parent. The ids before it are that parent's parents, from the top down.

- `peer-auth` means: the parent is `peer-auth`.
- `security.peer-auth` means: the parent is `peer-auth`, and the parent of `peer-auth` is `security`.

A path does not have to start at the top of the tree. The first id in a path keeps the position that other nodes or paths give it.

The tool checks each path:

- If a node with an id in the path exists and gives its own parent in that tree, the path must agree with it. If it does not, that is an error (`path-mismatch`).
- If a node with an id in the path exists but does not give its own parent in that tree, the path gives it its parent. All paths that name the node must agree, or that is an error (`path-mismatch`).
- If a node is a parent in a tree but nothing gives its own parent there, it is at the top level of that tree.
- If no node has that id, and some path in the project has more than one id and includes it, the tool makes a **virtual node** with that id. Its title comes from the id (`peer-auth` becomes "Peer auth"). Its page lists its children.
- If no node has that id, and the configuration declares it as a group of that tree (section 9), the tool makes a virtual node for it too.
- If no node has that id, no longer path includes it, and no group declares it, that is an error (`missing-parent`). This finds spelling mistakes such as `parent: gatway`.
- In the primary tree, a virtual node that nothing else positions is a child of the root.
- The ids in a path follow the same rules as node ids.

Use a short path (one id) when the parent is a real node with its own position. Use a full path to make a tree quickly without writing a file for each group.

Virtual nodes and real nodes share one id namespace. If you later write a file for a virtual node, give it the same id. The links stay the same.

### 4.5 Tree tops

Each tree other than the primary tree has a top that the tool makes. The top has the id of the tree name, and its page lists the top-level nodes in that tree. The root page shows each other tree (in a `trees` generated block, see 7.2).

## 5. Tasks and progress

### 5.1 Tasks

A task is a list item that starts with a status mark in square brackets:

```markdown
- [x] Generate an Ed25519 key pair at first boot
- [/] Show the key fingerprint in the dashboard
- [ ] Rotate the key
- [-] Store keys in the OS keychain
- [>] Back up the key to a USB drive
- [ ] Import keys from v1 nodes #blocked until the v1 export format is known
```

| Mark | State | Counts as |
|---|---|---|
| `[ ]` | todo | open |
| `[/]` | doing | open |
| `[ ]` or `[/]` with `#blocked` | blocked | open |
| `[x]` or `[X]` | done | done |
| `[>]` | deferred | not in scope |
| `[-]` or `[~]` | dropped | not in scope |

`[ ]` and `[x]` are standard task list marks. `[/]`, `[>]`, and `[-]` come from the Obsidian Tasks plugin and themes such as Minimal. `[~]` is GitLab's mark for a task that does not apply. Use `[-]` unless your readers use GitLab. Most viewers show `[ ]` and `[x]` as checkboxes. Many show the other marks as text, which is still easy to read.

**Blocked** is not a mark, because no checkbox convention for it is common. Add the tag `#blocked` to an open task, and say what blocks it after the tag. Viewers that read tags list every blocked task under that tag.

The tool reports a list item with any other mark (`unknown-mark`), so that a typo does not silently remove a task.

Write a task as a result that someone can check, not as an activity. "Show the key fingerprint" is good. "Work on fingerprints" is not.

The tool ignores tasks inside code blocks and inside generated blocks.

### 5.2 Subtasks

A task can have subtasks: list items with marks, indented under it.

- Only tasks without subtasks are counted.
- The mark on a task with subtasks is calculated from its subtasks. A `#blocked` tag on a subtask does not change the calculation. The tool reports a mark that does not agree (`task-parent-mismatch`), and `fix` corrects it.

### 5.3 Which nodes own tasks

Any node can own tasks. A leaf node (a node with no children) usually owns most of them. A parent node can own tasks that belong to the whole parent, such as "write end-to-end tests for the gateway".

Each task belongs to its node in every tree that the node is in.

### 5.4 Node status

A node can have a `status` in its frontmatter. Use it in two cases:

1. **A leaf node without tasks.** The status counts as one task with that state. Values: `todo`, `doing`, `blocked`, `done`, `deferred`, `dropped`.
2. **To take a whole branch out of scope.** On a node that has tasks or children, the only allowed values are `deferred` and `dropped`. All tasks in that node and the nodes below it in the primary tree count as out of scope.

A leaf node with no tasks and no status has unknown progress. The tool reports it as information (`no-progress`). It does not count in rollups.

### 5.5 Rollups

The rollup of a node in a tree is the **set** of tasks that the node owns and that every node below it owns. Because it is a set, a task counts one time even when there are two routes to it.

```
done     = tasks in the set that are done
open     = tasks that are todo, doing, or blocked
scope    = done + open
percent  = floor(100 * done / scope)     # no percent when scope is 0
```

Deferred and dropped tasks are not in `scope`. The tool still shows how many there are.

A rollup also records the count of each state, so a reader can see "2 blocked".

### 5.6 How progress is written

The tool and the site show a rollup like this:

| Case | Text |
|---|---|
| All tasks done | `● 100% (12/12)` |
| Some tasks done | `◐ 53% (8/15)` |
| Nothing done | `○ 0% (0/7)` |
| Something blocked | the text above, then `· 2 blocked` |
| Some tasks deferred or dropped | the text above, then `· 1 deferred · 3 dropped` |
| No tasks in scope | `· no tasks` |

### 5.7 Branches

Progress describes the branch that the files are on. Do not write about progress on another branch in a node. When the work merges, the progress merges with it.

## 6. Writing

### 6.1 Levels of detail

Each page has two levels:

1. **The summary level.** The `summary` field and the first paragraphs of the body. Write for a person who uses the system, not for a person who changes the code. Say what the part does and why it matters.
2. **The detail level.** Mechanics, code links, edge cases, and reasons for decisions. Put these in collapsible sections, so that they are closed by default.

```markdown
Your node keeps a list of the peers that you trust. Only those peers can use your services.

<details>
<summary>How it works</summary>

The list is in the `peers` table. Each row has the peer's Ed25519 public key …

</details>

<details>
<summary>Why it works this way</summary>

…

</details>
```

Leave an empty line after `<summary>…</summary>` and before `</details>`, so that Markdown inside the element is shown correctly.

A collapsible section has two allowed forms, because viewers do not show `<details>` in the same way. Some show the Markdown inside it as raw text, or show part of it when it is closed. [Tested viewers](./docs/compatibility.md "compatibility") lists the known problems and workarounds. Use the form that suits the viewers your readers use:

| Form | Example | Strong in | Weak in |
|---|---|---|---|
| HTML `<details>` | above | Code hosts, the site | Viewers that show Markdown inside HTML as raw text |
| Callout | `> [!note]- How it works` | Notes apps, the site | Code hosts, which show it as a plain quote |

A callout is a quote whose first line is `[!type]`, then an optional fold mark, then the title. Each line of the body starts with `>`:

```markdown
> [!note]- How it works
> The list is in the `peers` table. …
```

- `-` after the type: closed by default. Use this for the detail level.
- `+` after the type: open by default.
- No fold mark: not collapsible.

The tool treats both forms the same. It counts tasks in both, and the site shows both as collapsible sections.

### 6.2 Plain language

Write the summary level in a style like ASD-STE100 Simplified Technical English:

- One idea in each sentence.
- At most 25 words in each sentence.
- Use the active voice.
- Use one word for one concept. Use the same word on every page.
- Explain a term at its home, and link to the home from other pages.

**Exception: cause and effect.** A sentence can join two clauses with a cause-and-effect word, such as "because", "so", "so that", "if", or "unless", when the link between the two ideas is the point. "The gateway refuses the request, because the peer is not trusted" says more than two separate sentences. Without this exception, text in STE style can read as a list of unrelated facts. The 25-word limit still applies.

The tool checks only some of these rules (section 10). The others are for reviewers.

### 6.3 Line breaks

Write each paragraph, list item, and table row on one line. Do not wrap prose by hand. Some viewers join wrapped lines, but others show each line break, so hand-wrapped text breaks in the middle of sentences. Let the viewer wrap the text.

By default, `check` reports text that is wrapped across lines (`hard-wrap`), and `fix` joins the lines. It joins only lines that Markdown already joins, so the rendered page does not change. It does not touch frontmatter, code, tables, HTML, headings, or lines that end in a hard break.

Some teams read Markdown mostly as raw text, in a terminal or a code editor. They can keep their own line breaks: set `"proseWrap": "preserve"` in the configuration (section 9). Then `check` and `fix` ignore line breaks in prose.

### 6.4 Links between nodes

A link to a node is a normal inline Markdown link. Its title is the node's id:

```markdown
The [trust store](../trust-store/README.md "trust-store") checks the signature.
```

The id in the title makes the link **managed**: `fix` writes its path. When a file moves, `fix` corrects every link to it. A path in a managed link is never reported as broken, because `fix` corrects it.

Inline links work in every viewer, and some viewers count them as backlinks. Reference-style links do not work in every viewer. Most viewers show the title (the id) as a tooltip.

You do not have to write paths. Write one of these short forms, and `fix` changes it to a managed link:

| You write | `fix` writes |
|---|---|
| `[trust-store]` | `[Trust store](<path> "trust-store")` (the node's title) |
| `[the list][trust-store]` | `[the list](<path> "trust-store")` |
| `[trusted peers]` (an alias) | `[trusted peers](<path> "trust-store")` |

A label that is not an id or alias is not changed. The tool reports a full reference (`[text][label]`) with an unknown label (`broken-ref`), unless the file defines that label itself.

A link to a virtual node goes to the page of its nearest real ancestor in the primary tree, if there is one. Otherwise it goes to the root.

Normal relative links without an id title are also allowed. The tool checks that their targets exist.

## 7. Generated blocks

### 7.1 Markers

A generated block starts and ends with an HTML comment:

```markdown
<!-- idk-plans:<name>:start (generated) -->
…
<!-- idk-plans:<name>:end -->
```

Do not edit text between the markers. `fix` replaces it. `check` reports a block that is not current (`stale-generated`).

### 7.2 Block names

| Name | Where | Contents |
|---|---|---|
| `progress` | where the author puts it, usually under the title | The node's rollup in the primary tree. Only with `rollupsInFiles` (deprecated). |
| `children` | where the author puts it | A list of children in the primary tree, with summaries. |
| `trees` | the root | Each other tree as a nested list. |
| `zoom` | directly after a Mermaid block | Links to the nodes that the diagram shows (7.4). |

Authors place the blocks where they want them. `fix` fills each block that it finds.

Generated blocks have no rollups. A rollup in a file changes with each ticked task below it, so two branches that tick different tasks would conflict on the same lines. `tree`, `site`, and `serve` show every rollup, because they compute them from the tasks. `fix` removes `progress` blocks.

`"rollupsInFiles": true` in the configuration (section 9) brings the rollups back into the files, as in version 0.5. Then `fix` adds a `progress` block under the first heading of a node that owns or is above tasks, unless the file has the comment `<!-- idk-plans:progress:off -->`, and writes rollups in `children` and `trees` blocks. This setting is deprecated, and a later version removes it.

When an id changes, give the old id in the node's `aliases`, then run `fix`. `fix` changes every link that uses the old id to the new id.

Earlier drafts wrote a `refs` block of link definitions. `fix` removes it.

### 7.3 Example

```markdown
# Gateway

The gateway is the front door of your node. …

## Parts

<!-- idk-plans:children:start (generated) -->
- [Trust store](./trust/README.md "trust-store"): Keeps the list of peers that you trust.
- [Request signing](./signing/README.md "request-signing"): Proves that a request is from you.
<!-- idk-plans:children:end -->
```

### 7.4 Diagrams

Draw diagrams in Mermaid, in fenced code blocks marked `mermaid`.

If a Mermaid node id is equal to a node id, the diagram shows that node, and the site makes the shape a link to its page. Mermaid ids can not always contain hyphens, so `trust_store` also matches `trust-store`.

```mermaid
flowchart LR
  gateway[Gateway] --> trust_store[Trust store]
  gateway --> guestbook[Guestbook]
```

Most viewers do not allow clicks in Mermaid diagrams. So that readers can go to each node without the site, `fix` writes a `zoom` block after each Mermaid block that shows nodes:

```markdown
<!-- idk-plans:zoom:start (generated) -->
Zoom in: [Gateway](./README.md "gateway") · [Trust store](./trust/README.md "trust-store") · [Guestbook](../services/guestbook/README.md "guestbook")
<!-- idk-plans:zoom:end -->
```

The site does not show the `zoom` block, because the diagram itself has the links.

A diagram should show one level: a node and its children, and the links between them. To show more detail, draw a diagram on the child's page.

### 7.5 Tree tags

`fix` writes each node's place in each tree into the frontmatter `tags`, as nested tags. A tag is the tree name, then the ids from the top of that tree down to the node:

```yaml
tags: [system/gateway/trust-store, concern/security/peer-auth/trust-store, feature/connect/add-a-friend/trust-store]
```

- Tags for the primary tree come first, then the other trees in the order of the configuration. Tree tops are not in the path.
- A node with two parents in a tree has two tags for that tree.
- The tool owns only the tags whose first part is a tree name. It keeps all other tags, after its own.
- Do not rely on tag order. `parent` and `parents` are the source; tags are a copy that viewers can use without idk-plans. In a viewer with nested tags, the tag list shows each tree, and a search for the tag `system/gateway` finds the whole gateway branch.

Set `"tags": false` in the configuration to turn this off.

### 7.6 Progress note

The files have no rollups, so `fix` and `serve` write a progress note, `PROGRESS.md`, at the project root. It lists each tree as nested links to its nodes, with the rollup of each node. In an editor or a notes app, it is the place to see progress without the site.

- `fix` writes it after it fixes the files, and `serve` after each good build. Each writes it only when its text changes. `fix --dry-run` does not write it.
- It is not a node. The tool does not scan it, and `serve` does not rebuild when it changes.
- Do not commit it: add `PROGRESS.md` to `.gitignore`. `init` does this. A committed note would bring back the conflicts that 7.2 describes.
- `fix` reports it as `wrote PROGRESS.md`, not `fixed`, so a pre-commit hook that adds the fixed files does not add it.

## 8. Plans

A plan describes work that is not finished. Plans go out of date quickly, so:

1. A plan is a node with `kind: plan`. Its `parent` is the node that it changes most.
2. When the design is settled, move the design facts into the home pages of the concepts. Move the tasks to the nodes that they change.
3. When a plan has no more open tasks and its facts are moved, delete the plan file. Git history keeps it.

The tool reports a plan whose tasks are all done or out of scope (`plan-finished`).

Reasons for decisions belong on the home page of the concept, in a `<details>` element named "Why it works this way". They do not belong in a separate decisions file.

## 9. Configuration

The configuration is `idk-plans.config.json` in the project root.

```json
{
  "$schema": "./node_modules/@method-run/idk-plans/schema/config.schema.json",
  "include": ["**/*.md"],
  "exclude": ["**/node_modules/**", "**/dist/**", "**/CHANGELOG.md"],
  "root": { "file": "README.md", "id": "my-app" },
  "trees": {
    "system":  { "title": "System",   "primary": true },
    "concern": { "title": "Concerns", "groups": ["reachability", "security.peer-auth"] }
  },
  "rules": {
    "summary-max-words": ["warn", 25],
    "no-progress": "off"
  }
}
```

| Field | Default | Meaning |
|---|---|---|
| `include` | `["**/*.md"]` | Files to scan. Glob patterns from the project root. |
| `exclude` | node_modules, dist, build, coverage, .git | Files not to scan. |
| `root` | the node without a primary parent | The root file and id, if the root has no frontmatter. |
| `trees` | `{ "system": { "primary": true } }` | The trees. Exactly one must be primary. |
| `tags` | `true` | Write tree tags into frontmatter (7.5). |
| `proseWrap` | `"never"` | `"never"`: one line per paragraph; `check` reports wrapped text and `fix` joins it. `"preserve"`: keep line breaks as they are (6.3). |
| `rollupsInFiles` | `false` | Deprecated. `true`: `fix` writes rollups into the Markdown files, as in version 0.5 (7.2). A later version removes it. |
| `site.title` | the root title | The site name. |
| `site.mermaid` | `"cdn"` | `"local"`: copy the project's `mermaid` package into the site, so diagrams work offline (13). The project must install `mermaid`. |
| `site.theme` | none | The path of an [idk-themetron](https://www.npmjs.com/package/@method-run/idk-themetron) theme, from the project root: an inputs file (`.json`), which the site builds with themetron, or a CSS export, the `css` format, for token contract 0.2, 0.3, 0.4, or 0.5 (13). `--theme` overrides it. |
| `site.looks` | none | Themetron's `looks.css`: its package name, `@method-run/idk-themetron/looks.css`, or its path from the project root. The site's buttons, search field, cards, and settings menu then wear themetron's `tm-look-*` classes. A theme from an inputs file gets the looks of the installed themetron without it; `false` turns them off. Needs a theme. |
| `site.sourceUrl` | none | Base URL for links to repository files, for example `https://<host>/<owner>/<repo>/src/branch/main`. `--source-url` overrides it. |
| `trees.<name>.groups` | `[]` | Paths of virtual nodes that this tree may use without a page (4.4). A one-id group sits at the top level of the tree. |
| `rules` | see section 10 | Severity (`warn`, `info`, `off`) and options for each warning rule. Error rules can not be changed. |

## 10. Checks

`check` reports problems. It does not change files.

A problem is an **error** when pages can not be built: the site has no root, or a page would be left out. Errors can not be changed in the configuration. `check` exits with 1 when it finds one, and `site`, `serve`, and `tree` stop with the same text.

| Rule | Problem |
|---|---|
| `no-root` | The project has no root page (3.4). |
| `frontmatter` | The frontmatter is not valid YAML, or the `id` is not valid. The page is not built. |
| `duplicate-id` | Two nodes have the same id. The second page is not built. |

Every other problem is a **warning** or **info**. Pages are still built. The configuration can make each of these rules `warn`, `info`, or `off`, but not `error`. `check --strict` exits with 1 on warnings too, so CI and hooks use it.

| Rule | Default | Problem |
|---|---|---|
| `bad-field` | warn | A required field is missing, or a field has a bad value. |
| `missing-parent` | warn | A parent id does not exist and is not a valid virtual node. |
| `no-primary-parent` | warn | A non-root node has no primary parent. |
| `cycle` | warn | A tree has a cycle. |
| `path-mismatch` | warn | A path does not agree with the position of a node in it (4.4). |
| `unknown-tree` | warn | `parents` names a tree that the configuration does not have. |
| `broken-ref` | warn | A reference link label is not a node id or an alias. |
| `broken-link` | warn | A relative link points to a file that does not exist. |
| `missing-code` | warn | A path in `code` does not exist. |
| `stale-generated` | warn | A generated block is not current. `fix` corrects it. |
| `bad-status` | warn | A node status is not allowed for that node (5.4). |
| `task-parent-mismatch` | warn | A task mark does not agree with its subtasks. |
| `unknown-mark` | warn | A list item has a mark in brackets that is not a task mark (5.1). |
| `hard-wrap` | warn | A paragraph, list item, or quote is wrapped across lines (6.3). `fix` joins it. Off when `proseWrap` is `"preserve"`. |
| `summary-max-words` | warn (25) | A sentence in `summary` has too many words. |
| `plan-finished` | warn | A plan has no open tasks. |
| `unlinked-child` | warn | A node's page has no link to one of its children in the primary tree. A `children` block counts as a link. |
| `orphan-file` | info | A Markdown file in `include` is not a node. |
| `no-progress` | info | A leaf node has no tasks and no status. |

## 11. Commands

| Command | Changes files | Use |
|---|---|---|
| `idk-plans check [--strict] [--quiet]` | no | In CI and in a pre-push hook, with `--strict`. |
| `idk-plans fix` | yes | Before you commit. Writes generated blocks and corrects what it can. Writes the progress note (7.6). |
| `idk-plans tree [--tree <name>] [--depth <n>]` | no | Shows a tree with rollups in the terminal. |
| `idk-plans model` | no | Writes the model (section 12) as JSON to standard output. |
| `idk-plans site [--out <dir>] [--source-url <url>]` | no | Builds the static site (section 13). Stops if there is an error. |
| `idk-plans serve [--port <n>] [--host <host>]` | the progress note | Serves the site on your computer, and rebuilds and reloads it when a file changes. Shows errors and warnings on the page. |

### 11.1 Hooks

Recommended setup:

- **pre-commit:** `idk-plans fix`, then add the changed files to the commit.
- **pre-push:** `idk-plans check --strict`.
- **CI:** `idk-plans check --strict`.

## 12. Model

`model` writes one JSON object. A site builder or another tool uses it. It does not need to read the Markdown files again.

```jsonc
{
  "version": "0.5",
  "root": "my-app",
  "primaryTree": "system",
  "trees": { "system": { "title": "System", "top": "my-app" }, "concern": { "title": "Concerns", "top": "concern" } },
  "nodes": {
    "trust-store": {
      "id": "trust-store",
      "title": "Trust store",
      "summary": "…",
      "kind": "module",
      "file": "gateway/server/src/trust/README.md",   // null for a virtual node
      "virtual": false,
      "status": null,
      "code": ["gateway/server/src/trust/"],
      "aliases": [],
      "parents":  { "system": ["gateway"], "concern": ["peer-auth"] },
      "children": { "system": [], "concern": [] },
      "tasks": [ { "text": "…", "state": "done", "line": 42 } ],
      "rollup": {
        "system":  { "done": 3, "open": 1, "scope": 4, "percent": 75,
                     "states": { "todo": 1, "doing": 0, "blocked": 0, "done": 3, "deferred": 0, "dropped": 0 } }
      },
      "links": ["gateway", "request-signing"]          // ids this node links to
    }
  },
  "problems": [ { "rule": "…", "severity": "warn", "file": "…", "line": 1, "message": "…" } ]
}
```

## 13. Site

`idk-plans site` builds a static website from the model. It needs no server: every link is relative, so the site works from any path, and from `file://`.

- One page for each node, virtual node, and tree top. A page shows its breadcrumbs, progress, summary, body, children, its place in the other trees, and the pages that link to it.
- The sidebar shows every tree. Search finds pages by title, alias, summary, and id.
- In Mermaid diagrams, each box whose id is a node id links to that node's page.
- `children` and `trees` blocks are drawn by the site in the same place. `progress` and `zoom` blocks are not shown, because the page header and the diagram links replace them.
- A Tasks page lists every open task by state, an Index page lists every title and alias, and each heading has the id that GitHub gives it, so a link to `page.md#heading` works on both.
- Links to files that are not nodes go to `site.sourceUrl`, if it is set.
- Pages load Mermaid from a CDN. With `"site": { "mermaid": "local" }`, the site copies the project's own `mermaid` package instead, so diagrams work offline.
- With `site.theme`, the site loads a themetron theme (an inputs file, which it builds, or the `css` format, for [token contract 0.2 to 0.5](https://method-run.github.io/idk-themetron/schema/0.5.0/tokens.manifest.json)) before its own stylesheet, and takes its colors, fonts, edges, and shadows from it. Task states and callouts take the colors of the theme's `success`, `warning`, `danger`, `info`, and `important` themes, when the theme has them. With `site.looks`, or a theme in the `looks` format, the site's parts wear themetron's looks. Without a theme, the site keeps its own look.

## 14. Versions

The specification and the package have the same version number.

**Before 1.0**, a minor version can change the format. Read the specification again before you update.

**From 1.0**, versions follow semantic versioning:

| Change | Version |
|---|---|
| A valid project becomes invalid, or a valid file changes its meaning. For example: a field, mark, or path rule changes or goes away, or a generated block marker or name changes. | major |
| A field is removed or renamed in the model JSON (section 12). | major |
| A new rule reports `error` by default. | major |
| A new optional field, mark, rule with a default of `warn` or `info`, model field, command, or site feature. | minor |
| A bug fix. If the fix changes what `fix` writes, the release notes say so. | patch |

The model JSON has a `version` field with the major and minor version of the specification. A tool that reads the model should ignore fields that it does not know.

## 15. Not in this version

- [>] Weights for tasks
- [>] Ids for single tasks, and links to them
- [>] A single task in a different tree from its node
