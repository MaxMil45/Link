// Development helper: node tools/assets/shot.mjs <out dir> <shape> <stop:seconds> ... [--ui] [--q=high]
import { chromium } from 'playwright-core';
const args = process.argv.slice(2);
const [out, shape, ...rest] = args.filter((a) => !a.startsWith('--'));
const ui = args.includes('--ui');
const q = args.find((a) => a.startsWith('--q='))?.slice(4) ?? 'high';
const base = args.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:4321/';
const size = { wide: [1440, 810], tall: [390, 844] }[shape];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] });
const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: shape === 'tall' ? 2 : 1 });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900)));
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 600), e.stack?.slice(0, 500)));
await page.goto(`${base}?capture&quality=${q}`);
await page.waitForSelector('[data-ready],html[data-scene=still]', { timeout: 90_000, state: 'attached' });
if (!ui) await page.addStyleTag({ content: '.bar,.map,.panel,.view-shade,.labels{display:none!important}' });
await page.addStyleTag({ content: '.view canvas{transition:none!important}astro-dev-toolbar{display:none!important}' });
for (const r of rest) {
  const [s, t = '5'] = r.split(':');
  await page.evaluate(async ([s, t, ui]) => {
    if (ui) { const el = document.querySelectorAll('[data-stop]')[Math.round(s)]; scrollTo(0, el.offsetTop + 2); await new Promise((r) => setTimeout(r, 60)); }
    const st = window.__stage; st.resize(); st.settle(s, t); await new Promise(requestAnimationFrame); st.settle(s, 0);
  }, [Number(s), Number(t), ui]);
  await page.screenshot({ path: `${out}/${shape}-${s}.png` });
}
console.log(await page.evaluate(() => ({ gpu: (() => { const g = window.__stage?.renderer.getContext(); const i = g?.getExtension('WEBGL_debug_renderer_info'); return i && g.getParameter(i.UNMASKED_RENDERER_WEBGL); })(), info: window.__stage?.renderer.info.render, mem: window.__stage?.renderer.info.memory })));
await browser.close();
