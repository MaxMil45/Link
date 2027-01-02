/**
 * Connects the page to the scene: scroll position to camera, buttons to exhibits,
 * and the map to both. The 3D code loads only when it will be used; if anything
 * fails, the page falls back to its stills.
 */
import type { Stage } from './stage';

const root = document.documentElement;
const canvas = document.querySelector<HTMLCanvasElement>('[data-canvas]');
const view = document.querySelector<HTMLElement>('[data-view]');
const stops = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
const nodes = [...document.querySelectorAll<HTMLAnchorElement>('[data-node]')];
const spokes = [...document.querySelectorAll<SVGLineElement>('[data-spoke]')];
const hub = document.querySelector<HTMLAnchorElement>('[data-hub]');
const names = document.querySelector<HTMLElement>('[data-labels]');
const labels = [...document.querySelectorAll<HTMLAnchorElement>('[data-labels] a')];
const rows = [...document.querySelectorAll<HTMLElement>('[data-row]')];
const now = document.querySelector<HTMLElement>('[data-now]');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-action]')];
const after = document.querySelector<HTMLElement>('#index');
const exhibitIds = stops.map((s) => s.dataset.exhibit).filter((id): id is string => Boolean(id));
const COUNT = exhibitIds.length;

let stage: Stage | null = null;
let teardown: (() => void) | null = null;
let current = -1;
let labelsVisible = false;

/** Where the scroll position falls on the route: whole numbers are stops. */
function route(): number {
  const h = window.innerHeight;
  for (let i = 0; i < stops.length; i++) {
    const r = stops[i]!.getBoundingClientRect();
    if (r.bottom <= 0 && i < stops.length - 1) continue;
    const p = Math.min(1, Math.max(0, -r.top / r.height));
    // Stay with the exhibit while its text is up, then fly to the next.
    const t = Math.min(1, Math.max(0, (p - 0.26) / 0.7));
    const e = t * t * (3 - 2 * t);
    if (i >= stops.length - 1) return i;
    return r.top > h ? i : i + e;
  }
  return 0;
}

function sync() {
  const s = route();
  stage?.go(s);
  const near = Math.round(s) - 1;
  if (near === current) return;
  current = near;
  nodes.forEach((n, i) => {
    if (i === near) n.setAttribute('aria-current', 'true');
    else n.removeAttribute('aria-current');
    spokes[i]?.classList.toggle('on', i === near);
  });
  if (near >= COUNT) hub?.setAttribute('aria-current', 'true');
  else hub?.removeAttribute('aria-current');
  if (now) now.textContent = near >= COUNT ? 'Overview' : (nodes[near]?.textContent ?? '');
}

/** In the overview, keep each project's name over its exhibit. */
function drawLabels(s: Stage) {
  if (!names) return;
  const seen = Math.min(1, Math.max(0, (s.visibleAt(COUNT + 1) - 0.6) / 0.4));
  if (!seen && !labelsVisible) return;
  labelsVisible = seen > 0;
  names.style.opacity = String(seen);
  names.style.visibility = seen ? 'visible' : 'hidden';
  if (seen) labels.forEach((l, i) => {
    const p = s.above(i);
    l.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
  });
}

// A project's row and its name in the scene light up together.
[labels, rows].forEach((set) => set.forEach((el, i) => {
  for (const [type, on] of [['pointerenter', true], ['pointerleave', false]] as const) {
    el.addEventListener(type, () => [labels[i], rows[i]].forEach((x) => x?.classList.toggle('on', on)));
  }
}));

function run(i: number) {
  const label = stage?.action(i);
  const slot = buttons[i]?.querySelector('[data-label]');
  if (label && slot) slot.textContent = label;
}

buttons.forEach((b, i) => b.addEventListener('click', () => run(i)));

// ContextFlow's own shortcut is Ctrl+Alt+W; plain W works too while its exhibit is on screen.
const contextflow = stops.findIndex((s) => s.id === 'contextflow') - 1;
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'w' || e.repeat || e.metaKey || e.ctrlKey !== e.altKey || current !== contextflow) return;
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
  run(contextflow);
});

addEventListener('scroll', sync, { passive: true });
addEventListener('resize', sync);
sync();

const stills = document.querySelector<HTMLButtonElement>('[data-stills]');
function syncMode() {
  if (!stills) return;
  stills.hidden = !window.WebGL2RenderingContext || matchMedia('(prefers-reduced-motion: reduce)').matches;
  stills.textContent = root.dataset.scene === 'live' ? 'Use still images' : 'Try 3D view';
}
syncMode();
stills?.addEventListener('click', () => {
  const live = root.dataset.scene === 'live';
  try {
    if (live) localStorage.setItem('portfolio-stills', 'yes');
    else localStorage.removeItem('portfolio-stills');
  } catch { /* Storage is optional. */ }
  if (live) useStills();
  else location.reload();
});

function useStills() {
  teardown?.();
  teardown = null;
  stage?.dispose();
  stage = null;
  Reflect.deleteProperty(window, '__stage');
  if (view) delete view.dataset.ready;
  root.classList.remove('flying');
  // Sections are shorter with stills, so hold on to the one being read.
  const reading = [...stops, ...(after ? [after] : [])].filter((s) => s.getBoundingClientRect().top <= innerHeight / 2).pop();
  const top = reading?.getBoundingClientRect().top ?? 0;
  root.dataset.scene = 'still';
  syncMode();
  if (reading) scrollBy(0, reading.getBoundingClientRect().top - (reading === after ? top : Math.max(0, top)));
}

async function begin() {
  if (!canvas || !view || root.dataset.scene !== 'live') return;
  const onLost = (event: Event) => {
    event.preventDefault();
    useStills();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  teardown = () => canvas.removeEventListener('webglcontextlost', onLost);
  let loading: Stage | undefined;
  try {
    const fonts = Promise.all([
      document.fonts.load('600 20px "Archivo Variable"'),
      document.fonts.load('500 20px "Martian Mono Variable"'),
    ]);
    fonts.catch(() => {});
    const { Stage } = await import('./stage');
    if (root.dataset.scene !== 'live') return;
    const assets = Stage.preload?.((done) => view.style.setProperty('--loaded', String(done)));
    // Prevent an unhandled rejection if Stage construction fails (e.g. WebGL2 unavailable).
    assets?.catch(() => {});
    const s = new Stage(canvas, exhibitIds);
    loading = s;
    await s.load((done) => view.style.setProperty('--loaded', String(done)), fonts, assets);
    if (root.dataset.scene !== 'live') {
      s.dispose();
      return;
    }
    stage = s;
    loading = undefined;
    Object.assign(window, { __stage: s });
    s.onDraw = () => {
      drawLabels(s);
      root.classList.toggle('flying', s.flying);
    };
    s.shown = s.wanted = route();
    s.go(route());
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') s.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    };
    const resizeObserver = new ResizeObserver(() => s.resize());

    // Draw only while the scene is on screen and the tab is visible.
    let onScreen = true;
    const capturing = new URLSearchParams(location.search).has('capture');
    const gate = () => (onScreen && !document.hidden && stage && !capturing ? s.start() : s.stop());
    const viewObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry!.isIntersecting;
      gate();
    });

    addEventListener('pointermove', onPointer, { passive: true });
    resizeObserver.observe(canvas);
    viewObserver.observe(view);
    document.addEventListener('visibilitychange', gate);
    teardown = () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      removeEventListener('pointermove', onPointer);
      resizeObserver.disconnect();
      viewObserver.disconnect();
      document.removeEventListener('visibilitychange', gate);
    };
    gate();
    view.dataset.ready = '';
  } catch (error) {
    loading?.dispose();
    console.warn('[scene] showing stills instead:', error);
    useStills();
  }
}

matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
  if (e.matches) useStills();
  else location.reload();
});

// Let the name and still paint first.
if (document.readyState === 'complete') void begin();
else addEventListener('load', () => void begin(), { once: true });
