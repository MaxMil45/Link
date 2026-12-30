// Renders the stills the page uses before the scene loads, without WebGL and with
// reduced motion, plus the background of the social image.
//
//   npm run build && npm run preview        (in another terminal)
//   node tools/assets/capture.mjs [url]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:4321/';
const out = fileURLToPath(new URL('../../src/assets/stills/', import.meta.url));
mkdirSync(out, { recursive: true });

/** Seconds after each stop wakes: the moment that best explains it. */
const TIMINGS = {
  arrival: 6,
  smartdoorbell: 6.2,
  knightforge: 5.4,
  contextflow: 4.6,
  ownership: 7.4,
  stonesoup: 6,
  gamesboard: 13,
  whydunit: 9.2,
  overview: 3,
};
const SHAPES = { wide: [1600, 900], tall: [720, 1280] };

// Written together at the end: a dev server reloads the page when these files change.
const done = new Map();
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
for (const [shape, [width, height]] of Object.entries(SHAPES)) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${url}?capture&quality=high`);
  await page.waitForSelector('[data-ready]', { timeout: 90_000 });
  await page.addStyleTag({ content: '.bar,.map,.panel,.view-shade,.labels,.skip-link,astro-dev-toolbar{display:none!important}.view canvas{transition:none!important}' });
  const shoot = async (name, stop, seconds, size) => {
    if (size) await page.setViewportSize({ width: size[0], height: size[1] });
    await page.evaluate(async ([s, t]) => {
      const stage = window.__stage;
      stage.resize();
      stage.settle(s, t);
      await new Promise(requestAnimationFrame);
      stage.settle(s, 0);
    }, [stop, seconds]);
    const png = await page.screenshot();
    done.set(name, await sharp(png).webp({ quality: 74, smartSubsample: true }).toBuffer());
    console.log(name);
  };
  const stopNames = await page.evaluate(() =>
    [...document.querySelectorAll('[data-stop]')].map((el) => (el.id === 'top' ? 'arrival' : el.id)),
  );
  for (const [i, name] of stopNames.entries()) await shoot(`${name}-${shape}`, i, TIMINGS[name] ?? 5);
  if (shape === 'wide') await shoot('social', 0, 6, [1200, 630]);
  await page.close();
}
await browser.close();
for (const [name, data] of done) writeFileSync(`${out}${name}.webp`, data);
