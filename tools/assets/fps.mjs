// Measures frame times at every stop and in flight: node tools/assets/fps.mjs <url> [--low-power] [--phone] [--cpu=4]
import { chromium } from 'playwright-core';
const args = process.argv.slice(2);
const phone = args.includes('--phone');
const cpu = Number(args.find((a) => a.startsWith('--cpu='))?.slice(6) ?? 1);
const gpu = args.includes('--low-power') ? ['--force_low_power_gpu'] : ['--force_high_performance_gpu'];
const browser = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed'), args: ['--enable-gpu', '--ignore-gpu-blocklist', ...gpu] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const page = await context.newPage();
if (cpu > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
const t0 = Date.now();
await page.goto(args[0]);
await page.waitForSelector('[data-ready]', { timeout: 120_000 });
console.log('ready', Date.now() - t0, 'ms', await page.evaluate(() => { const g = window.__stage.renderer.getContext(); return `${window.__stage.stats.tier} | ${g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}`; }));
await page.waitForTimeout(8000);
const measure = (ms, scrollTo_) => page.evaluate(([ms, to]) => new Promise((done) => {
  const d = []; let last = performance.now(); const start = last; const from = scrollY;
  const tick = (t) => { d.push(t - last); last = t; if (to !== null) scrollTo(0, from + (to - from) * Math.min(1, (t - start) / ms)); if (t - start < ms) requestAnimationFrame(tick); else { d.shift(); d.sort((a, b) => a - b); done({ fps: Math.round(1000 / (d.reduce((a, b) => a + b) / d.length)), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), dpr: +window.__stage.stats.dpr.toFixed(2) }); } };
  requestAnimationFrame(tick);
}), [ms, scrollTo_ ?? null]);
for (let i = 0; i < 8; i++) {
  const y = await page.evaluate((i) => document.querySelectorAll('[data-stop]')[i].offsetTop + 2, i);
  const flight = i ? await measure(2500, y) : null;
  await page.waitForTimeout(700);
  console.log(i, 'at stop', JSON.stringify(await measure(3000)), flight ? `flight in ${JSON.stringify(flight)}` : '');
}
await browser.close();
