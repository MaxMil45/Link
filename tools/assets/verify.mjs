// Checks the built site in a real browser: node tools/assets/verify.mjs <url> [screenshot dir]
import { chromium } from 'playwright-core';
const url = process.argv[2] ?? 'http://localhost:4321/';
const out = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] });
const check = (name, ok, extra = '') => {
  if (!ok) process.exitCode = 1;
  console.log(ok ? 'ok  ' : 'FAIL', name, extra);
};
const watch = (page) => {
  const bad = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
  return bad;
};
const open = async (options, path = '') => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, ...options });
  const page = await context.newPage();
  const bad = watch(page);
  await page.goto(url + path, { waitUntil: 'load' });
  return { page, bad, context };
};
const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.png` });
const ready = (page) => page.waitForSelector('[data-ready]', { timeout: 60_000 });
const shown = (page) => page.evaluate(() => window.__stage.shown);

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 } });
  const page = await context.newPage();
  const bad = watch(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const i = document.querySelector('.view-still img'); return i?.complete && i.naturalWidth; });
  const still = Date.now() - t0;
  await ready(page);
  console.log('     still ready', still, 'ms; scene ready', Date.now() - t0, 'ms; transferred', Math.round(bytes / 1024), 'KB');
  // Scroll through at a steady pace with the wheel, as a visitor would.
  await page.mouse.move(700, 400);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  let reached = 0;
  for (let y = 0; y < height; y += 400) { await page.mouse.wheel(0, 400); await page.waitForTimeout(30); reached = Math.max(reached, await shown(page)); }
  await page.waitForTimeout(400);
  check('wheel scroll reaches the end of the page', await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2));
  check('camera travelled the route', reached > 7, reached.toFixed(2));
  await shot(page, 'end');
  const f0 = await page.evaluate(() => window.__stage.stats.frames);
  await page.waitForTimeout(500);
  check('rendering pauses off screen', (await page.evaluate(() => window.__stage.stats.frames)) === f0);
  await page.locator('#index').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('#index').scrollIntoView());
  await shot(page, 'index');
  for (const i of [6, 0, 3, 1]) {
    await page.evaluate((i) => scrollTo(0, document.querySelectorAll('[data-stop]')[i + 1].offsetTop - 300), i);
    await page.locator('[data-node]').nth(i).click();
    await page.waitForTimeout(8200);
    const s = await shown(page);
    check(`map jumps to exhibit ${i + 1}`, Math.abs(s - i - 1) < 0.05 && (await page.locator('[data-node]').nth(i).getAttribute('aria-current')) === 'true', s.toFixed(2));
  }
  for (const i of [0, 1, 2, 3, 4, 5, 6]) {
    await page.evaluate((i) => scrollTo(0, document.querySelectorAll('[data-stop]')[i + 1].offsetTop + 2), i);
    await page.waitForTimeout(1900);
    const label = await page.locator('[data-action]').nth(i).innerText();
    await page.locator('[data-action]').nth(i).click();
    console.log('     button', label.replace(/\n/g, ' '), '->', (await page.locator('[data-action]').nth(i).innerText()).replace(/\n/g, ' '));
  }
  await page.evaluate(() => scrollTo(0, document.querySelector('#contextflow').offsetTop + 2));
  await page.waitForTimeout(2600);
  const pressed = await page.evaluate(() => { const s = window.__stage; let n = 0; const a = s.action.bind(s); s.action = (i) => { n++; return a(i); }; window.__n = () => n; return n; });
  await page.keyboard.press('w');
  await page.keyboard.press('Control+Alt+w');
  check('W and Ctrl+Alt+W restore ContextFlow', (await page.evaluate(() => window.__n())) === 2 && pressed === 0);
  await page.evaluate(() => scrollTo(0, 0));
  const order = [];
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => document.activeElement.textContent.trim().slice(0, 30))); }
  console.log('     tab order', order.join(' > '));
  await page.evaluate(() => document.querySelector('#index a').focus());
  await page.keyboard.press('Shift+Tab');
  check('the map shows while the keyboard is in it', await page.evaluate(() => { const e = document.activeElement; const r = e.getBoundingClientRect(); return !!e.closest('.map') && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
  check('no console messages', bad.length === 0, bad.join(' | '));
  await page.evaluate(() => window.__stage.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await page.waitForTimeout(300);
  check('losing the GPU falls back to stills', (await page.evaluate(() => document.documentElement.dataset.scene)) === 'still');
  await context.close();
}
for (const [name, options] of [['reduced', { reducedMotion: 'reduce' }], ['nojs', { javaScriptEnabled: false }], ['reduced-phone', { reducedMotion: 'reduce', viewport: { width: 390, height: 844 } }]]) {
  const { page, bad, context } = await open(options);
  await page.locator('#stonesoup').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  check(`${name}: still shown`, await page.locator('#stonesoup .stop-still img').isVisible());
  await shot(page, name);
  check(`${name}: clean`, bad.length === 0, bad.join(' | '));
  await context.close();
}
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 } });
  await context.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  const page = await context.newPage();
  await page.goto(url + '#whydunit');
  await page.waitForFunction(() => document.documentElement.dataset.scene === 'still', null, { timeout: 20_000 }).then(() => check('no WebGL falls back to stills', true), () => check('no WebGL falls back to stills', false));
  const top = await page.evaluate(() => Math.round(document.querySelector('#whydunit').getBoundingClientRect().top));
  check('no WebGL: a link to a project still lands on it', Math.abs(top) < 2, `${top}px`);
  await context.close();
}
for (const [name, path, options] of [['404', '404.html', {}], ['phone', '', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const { page, bad, context } = await open(options, path);
  if (name === 'phone') await ready(page);
  await page.waitForTimeout(900);
  await shot(page, name);
  check(`${name}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (name === 'phone' && out) { await page.evaluate(() => document.querySelector('#index').scrollIntoView()); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/phone-index.png` }); }
  check(`${name}: clean`, bad.length === 0, bad.join(' | '));
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href));
  for (const l of new Set(links.filter((l) => l.startsWith(new URL(url).origin)))) {
    const [file, hash] = l.split('#');
    const r = await page.request.get(file);
    if (!r.ok() || (hash && !(await r.text()).includes(`id="${hash}"`))) check('internal link', false, l);
  }
  await context.close();
}
await browser.close();
