// Serve the build directly from disk to an isolated Chromium context.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';
import { parse } from 'yaml';

const { projects } = parse(await readFile('tessera.yml', 'utf8'));
const root = resolve('dist');
async function routeBuild(context, onFile) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = resolve(root, decodeURIComponent(url.pathname.slice(1)) || 'index.html');
    if (url.origin !== 'https://portfolio.test' || !path.startsWith(root + sep)) return route.abort();
    if (onFile) onFile((await stat(path)).size);
    return route.fulfill({ path });
  });
}

// Fresh contexts avoid carrying over storage or a warm browser cache.
// Count uncompressed local files requested through the first focusable project link.
async function coldLoad(width, project) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
  try {
    let bytes = 0;
    const errors = [];
    await routeBuild(context, size => { bytes += size; });
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('https://portfolio.test/#' + project.id, { waitUntil: 'domcontentloaded' });
    const link = page.locator('[data-exhibit="' + project.id + '"] a.button');
    await link.waitFor({ state: 'visible', timeout: 4000 });
    const href = await link.getAttribute('href');
    assert.ok(href && href === project.url, 'Project link href must match catalog URL');
    await link.focus();
    const ms = await link.evaluate(el => el === document.activeElement ? performance.now() : null);
    assert.ok(ms !== null, 'Project link must accept keyboard focus');
    assert.deepEqual(errors, [], 'Cold still load must not throw page errors');
    return { bytes, ms: Math.round(ms) };
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] });
try {
  const firstLink = projects.find(project => project.url);
  assert.ok(firstLink, 'Expected at least one project with a link');
  for (const width of [390, 1280]) {
    const baseline = width === 390 ? 442563 : 592189;
    const samples = [];
    for (let i = 0; i < 5; i++) samples.push(await coldLoad(width, firstLink));
    const median = key => samples.map(s => s[key]).sort((a, b) => a - b)[2];
    console.log(width, 'cold still loads', samples, 'median', median('bytes'), 'bytes', median('ms'), 'ms');
    assert.ok(median('bytes') <= baseline * 1.1,
      `At ${width}px the median payload grew more than 10% from ${baseline} bytes`);
    const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await routeBuild(context);
    for (const project of projects) {
      await page.goto('https://portfolio.test/#' + project.id);
      const panel = page.locator('[data-exhibit="' + project.id + '"]');
      await panel.locator('h2').waitFor({ timeout: 4000 });
      assert.equal(await panel.locator('h2').innerText().then(s => s.toLowerCase()), project.title.toLowerCase());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), project.id);
      await page.waitForFunction(id => {
        const box = document.getElementById(id + '-title').getBoundingClientRect();
        return box.bottom > 0 && box.top < innerHeight;
      }, project.id, { timeout: 4000 });
      const link = panel.locator('a.button');
      if (project.url) {
        assert.equal(await link.getAttribute('href'), project.url);
        await page.keyboard.press('Tab');
        if (!await link.evaluate(el => el === document.activeElement)) {
          throw new Error('First tab missed ' + project.id + ' at ' + width);
        }
        assert.ok(await link.evaluate(el => el === document.activeElement && el.getBoundingClientRect().width > 0));
      } else assert.equal(await link.count(), 0);
      await page.goto('about:blank');
    }
    await page.goto('https://portfolio.test/');
    assert.equal(await page.locator('[data-stills]').isVisible(), false);
    const live = await context.newPage();
    await live.emulateMedia({ reducedMotion: 'no-preference' });
    // Click at DOM ready, before the asynchronous renderer can finish loading.
    await live.addInitScript(() => {
      window.WebGL2RenderingContext ||= class {};
      document.addEventListener('DOMContentLoaded', () => {
        const toggle = document.querySelector('[data-stills]');
        if (toggle?.textContent === 'Use still images') toggle.click();
      });
    });
    await live.goto('https://portfolio.test/');
    assert.equal(await live.evaluate(() => localStorage.getItem('portfolio-stills')), 'yes');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-scene'), 'still');
    // Simulate loss during renderer loading without relying on a GPU in CI.
    const lost = await context.newPage();
    await lost.emulateMedia({ reducedMotion: 'no-preference' });
    await lost.addInitScript(() => {
      localStorage.removeItem('portfolio-stills');
      window.WebGL2RenderingContext ||= class {};
    });
    await lost.route('**/stage.*.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export class Stage {
        constructor(canvas) { this.canvas = canvas; }
        async load() { this.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); }
        dispose() { window.disposed = true; }
      }`,
    }));
    await lost.goto('https://portfolio.test/');
    await lost.waitForFunction(() => window.disposed, null, { timeout: 5000 });
    assert.equal(await lost.locator('html').getAttribute('data-scene'), 'still');
    assert.equal(await lost.locator('[data-ready]').count(), 0);
    await context.close();
    console.log(width, projects.length, 'fallback panels checked');
  }
} finally {
  await browser.close();
}
