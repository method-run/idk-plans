---
id: themes
title: Themes
summary: Skin the site with a theme from idk-themetron. Download the theme's inputs file from the playground, put it in your project, and name it in the configuration.
parent: site
parents:
  viewer: site
kind: guide
tags: [system/engine/site/themes, viewer/site/themes]
---
# Themes

<!-- idk-plans:progress:start (generated) -->
● 100% (8/8)
<!-- idk-plans:progress:end -->

The site can take its colors, fonts, edges, and shadows from a theme made with [idk-themetron](https://www.npmjs.com/package/@method-run/idk-themetron). Without a theme, the site keeps its own look.

## Use a theme

1. Make the theme in the [themetron playground](https://method-run.github.io/idk-themetron/), and download its inputs file.
2. Put the file in your project, such as `docs/theme.inputs.json`, and name it in `idk-plans.config.json`, as `site.theme`. The path starts at the project root.

   ```json
   {
     "site": { "theme": "docs/theme.inputs.json" }
   }
   ```

3. Run `idk-plans serve` to see it. `serve` builds the site again when you save the file. `idk-plans site`, and so CI, builds the site with the theme too.

That is all. idk-plans builds the theme from the inputs with themetron, which it installs with itself, and gives the site's parts themetron's [looks](#looks). To change the theme, edit the inputs in the playground, download them again, and replace the file.

Themetron runs only while idk-plans builds the site. The site gets two stylesheets: `assets/theme.css`, the theme's tokens, and `assets/looks.css`, themetron's looks, minified. The looks are the same for every theme, so a browser keeps them. Browsers load no themetron code. The theme loads its web fonts and icons from Google Fonts, so the site needs the network for them. Each page links them in its `<head>`, before `theme.css`, and connects to Google Fonts early, so the browser finds the fonts with the page, not after it loads the theme.

To try another theme for a moment, give it on the command line. `--theme` replaces `site.theme` for that command only: `idk-plans serve --theme ~/Downloads/inputs.json`.

### A CSS theme

`site.theme` can also be a stylesheet that themetron exported, such as `npx themetron build inputs.json --out docs/theme.css`. Use it to pin a theme to one build of themetron, or for a theme from another tool's build. A CSS theme gets looks only from `site.looks`, or when it is a `looks` or `stylesheet` export. `site.looks` takes the package name of themetron's `looks.css`, as themetron's docs give it, or the path of a `looks.css` from the project root:

```json
{
  "site": {
    "theme": "docs/theme.css",
    "looks": "@method-run/idk-themetron/looks.min.css"
  }
}
```

## Theme files that idk-plans reads

idk-plans reads a themetron **inputs file** (`.json`), and builds it with the themetron that it installs. It also reads stylesheets that **idk-themetron** made for **token contract 0.2, 0.3, 0.4, or 0.5**.

| Setting | Read | Not read |
|---|---|---|
| Maker | [idk-themetron](https://www.npmjs.com/package/@method-run/idk-themetron) 0.2 and later | Other CSS. A file that sets no `--tm-*` tokens stops the build. |
| `site.theme` format | `css`: the tokens only. Use this one, with `site.looks`. `looks` works too: the tokens and the looks in one file. `stylesheet` also works: the tokens, the looks, and themetron's components. The site does not use the components. | `dtcg`, `tailwind`, `shadcn`, `bootstrap`, `bootstrap-css`, `mui`, and `daisyui` |
| `site.looks` | `looks.css` from the themetron package, by its package name (`@method-run/idk-themetron/looks.css`) or by its path: the `tm-look-*` classes. Or `false`, for no looks. A theme from an inputs file needs no `site.looks`. | Any other file. A file with no `tm-look-*` classes stops the build. |
| Token contract | 0.2.x, 0.3.x, 0.4.x, and 0.5.x: the [token manifest](https://method-run.github.io/idk-themetron/schema/0.5.0/tokens.manifest.json), and the [consumer contract](https://github.com/method-run/idk-themetron/blob/main/spec/consumers.md) | Any other version. The build stops, and says which version the file is for. |
| Prefixes | The defaults: tokens `--tm-*`, theme classes `.theme-*` | Other prefixes (`--prefix`, `--class-prefix`). The build stops. |

A theme names its contract on its first line, for example `/* Made by themetron for my-site, token contract 0.3.0: … */`. Exports from before themetron 0.2.1 have no such line. idk-plans reads them as contract 0.2. Contracts 0.3, 0.4, and 0.5 only added to 0.2, so the site reads them all the same way.

When a new version of themetron changes the contract, a new version of idk-plans reads it. Until then, build the theme with a themetron version for one of these contracts.

## Looks

With looks, the site's parts wear themetron's own look classes, so they look exactly like themetron's parts. The site's own drawing of these parts turns off. Looks are experimental in themetron, so their names can still change.

| Part | Look |
|---|---|
| The menu button (on narrow screens) | `tm-look-quiet` |
| The search field | `tm-look-field` |
| The settings and collapse buttons | `tm-look-ghost` |
| The settings menu | `tm-look-surface`, and it pops in with `tm-enter-pop` |
| Cards | `tm-look-surface` |
| `#blocked` tags | `tm-look-tint`, in the danger colorway |

The site has looks:

- with a theme from an inputs file, from the installed themetron. Set `site.looks` to `false` to turn them off.
- with `site.looks`: `@method-run/idk-themetron/looks.css`, or the path of a `looks.css`.
- with a theme in the `looks` or `stylesheet` format.

Without looks, the site draws these parts from the tokens, following themetron's recipes. Without a theme, the site keeps its own look.

## Colorways

The site colors task states and callouts with the theme's child themes. It looks for these theme names, and takes the first one that the theme has. The names are themetron's `SEMANTIC_THEMES`.

| Colorway | Theme names, first match first | The site uses it for |
|---|---|---|
| Success | `success`, `positive` | Done tasks and progress, and `tip`, `success`, and `check` callouts |
| Warning | `warning`, `caution`, `attention`, `notice` | Tasks in progress, and `warning` and `question` callouts |
| Danger | `danger`, `error`, `critical`, `negative`, `destructive` | Blocked tasks, `#blocked` tags, and `caution`, `danger`, `error`, and `bug` callouts |
| Info | `info`, `information`, `informative` | `note` and `info` callouts |
| Important | `important`, `secondary` | `important` and `example` callouts |

Everything else, such as links, the current page, and the selected tab, uses the root theme, `default`.

When the theme has no colorway for a part, the part looks as it does without a theme. For example, without a `warning` theme, tasks in progress keep the site's own amber.

A `caution` callout is danger, as on GitHub. In Obsidian, it is a warning.

## What the theme changes

- Colors, in light and dark mode, and the more-contrast variant.
- Fonts: body, heading, and code. The theme loads web fonts from Google Fonts, so the site needs the network for them.
- Shape: buttons are one control tall, with the theme's control radius, so a round theme gives pills. Badges and progress bars round by the theme's roundness.
- Depth and shine: shadows, the lift of a button on hover, and the shine on fills. Buttons shine the way themetron's own buttons do: through backdrop filters, so a see-through button still shows its highlight and shadow.
- Clarity: fills, tints, fields, and edges show at the theme's opacity.
- Space: padding and gaps come from the theme's space scale.
- Gradients: when the theme's action color is a gradient, fills, tints, and links show it.
- Icons: when the theme has icons, callouts, the menu button, the sidebar chevrons, and the settings gear show them.

The layout stays the same: the sidebar, the top bar, and the width of the text.

The top bar and the sidebar are always in dark mode, with or without a theme. The page itself follows the reader's setting. The settings button (a gear at the bottom of the sidebar) opens a menu with the color mode of the page, and, with a theme, the contrast. The reader's choice stays in their browser.

<details>
<summary>How it works</summary>

[src/theme.js](../src/theme.js) reads the theme file. An inputs file goes through themetron's `buildThemes()` and `toCss()`, and the looks come from the same package, as `looks.min.css`. Then it checks that the file sets `--tm-bg-canvas`, and that its token contract is one that `THEMETRON_CONTRACTS` names. Then it finds the theme classes in the file, and picks a class for each colorway. It takes the theme's Google Fonts `@import`s out of the CSS, for the pages to link. The site builder copies the file into the site as `assets/theme.css`, and the looks as `assets/looks.css`, and links them in that order, before `site.css`.

With looks, `<html>` also gets the `tm-looks` class. The rules in `site.css` that draw the looked parts are scoped to `:root:not(.tm-looks)`, so they do not fight the looks. Their layout rules apply either way: a look sets no layout.

[site-assets/site.css](../site-assets/site.css) follows themetron's consumer contract: it reads the tokens only with `var()`, and each token has a fallback, which is the site's own look. A part in a colorway has the theme class itself, such as `class="task-mark theme-success"`, and reads the theme's action tokens inside it. `npm run css:check` runs `themetron check site-assets/site.css`, and CI runs it too: it fails when the stylesheet reads a token that the contract does not have.

`<html>` gets the `theme-default` class, so the root theme applies even when the theme was made with `--no-root`. The rules for clarity, shape, and space are scoped to `:root.theme-default`, because a see-through fill has no fallback that looks like the site without a theme. They follow the recipes in themetron's consumer contract.

</details>

## Tasks

- [x] Read a themetron CSS theme from `site.theme` or `--theme`
- [x] Color task states and callouts with the theme's colorways, and keep the site's own colors where the theme has none
- [x] Rebuild in `serve` when the theme file changes
- [x] Wear themetron's looks on the site's parts, from `site.looks` or a `looks` theme
- [x] Build a theme from a themetron inputs file, with the looks of the same themetron
- [x] Take the looks from the themetron package, not a copy in this repository
- [x] Check `site.css` against the token contract in CI, with `themetron check`
- [x] Check the site with the theme in the more-contrast mode, in a screen reader
