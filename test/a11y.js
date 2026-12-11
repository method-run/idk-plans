// Accessibility check of the built site, with axe in headless Chrome: npm run test:a11y.
// It serves this project's docs and the basic fixture, opens each page in each look (light and
// dark, base and more contrast, and a phone with the menu open), and runs axe's WCAG 2.2 A and AA
// rules. It fails on any violation. It is not part of npm test, because it needs Chrome.
// CHROME_PATH sets the browser; by default it is the installed Google Chrome.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright-core';
import { serveSite } from '../src/serve.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SITES = [
  { cwd: ROOT, pages: ['/', '/engine/', '/site/', '/spec/', '/themes/', '/tasks.html', '/glossary.html'] },
  { cwd: path.join(ROOT, 'test/fixtures/basic'), pages: ['/', '/gateway/', '/tasks.html'] },
];

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
// Each look gets all the rules once. The other color looks get only the contrast rule, the only
// rule that the colors change, so the check stays fast.
const LOOKS = [
  { name: 'light', viewport: DESKTOP, look: { tmMode: 'light' } },
  { name: 'dark', viewport: DESKTOP, look: { tmMode: 'dark' }, contrastOnly: true },
  { name: 'light, more contrast', viewport: DESKTOP, look: { tmMode: 'light', tmContrast: 'more' }, contrastOnly: true },
  { name: 'dark, more contrast', viewport: DESKTOP, look: { tmMode: 'dark', tmContrast: 'more' }, contrastOnly: true },
  { name: 'phone, menu open', viewport: PHONE, look: { tmMode: 'light' }, menu: true },
  { name: 'phone, dark, menu open', viewport: PHONE, look: { tmMode: 'dark' }, menu: true, contrastOnly: true },
];

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const started = Date.now();
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
let checked = 0;
const problems = [];
try {
  for (const [i, site] of SITES.entries()) {
    const server = await serveSite(site.cwd, { port: 4790 + i });
    try {
      // The looks run side by side, each in its own tab.
      await Promise.all(LOOKS.map(async (look) => {
        const context = await browser.newContext({ viewport: look.viewport, isMobile: look.viewport === PHONE, hasTouch: look.viewport === PHONE });
        // The site reads its look from storage before it draws the page.
        await context.addInitScript((saved) => localStorage.setItem('idk-look', saved), JSON.stringify(look.look));
        const page = await context.newPage();
        for (const p of site.pages) {
          await page.goto(new URL(p, server.url).href);
          // Wait for Mermaid to draw the diagrams, so axe checks them too.
          await page.waitForFunction(() => [...document.querySelectorAll('pre.mermaid')].every((pre) => pre.querySelector('svg')), null, { timeout: 20000 });
          if (look.menu) await page.click('.menu');
          const axe = new AxeBuilder({ page }).withTags(TAGS);
          if (look.contrastOnly) axe.withRules(['color-contrast']);
          const { violations } = await axe.analyze();
          checked++;
          for (const v of violations) problems.push({ url: `${path.relative(ROOT, site.cwd) || '.'} ${p}`, look: look.name, v });
        }
        await context.close();
      }));
    } finally {
      await server.close();
    }
  }
} finally {
  await browser.close();
}

for (const { url, look, v } of problems) {
  console.log(`\n${url} (${look}): ${v.id} (${v.impact}): ${v.help}\n  ${v.helpUrl}`);
  for (const node of v.nodes.slice(0, 5)) console.log(`  - ${node.target.join(' ')}\n    ${node.failureSummary.split('\n').slice(1).join(' ').slice(0, 200)}`);
  if (v.nodes.length > 5) console.log(`  … and ${v.nodes.length - 5} more`);
}
console.log(`\n${checked} page checks, ${problems.length} problems, ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exitCode = problems.length ? 1 : 0;
