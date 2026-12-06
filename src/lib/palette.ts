/**
 * Theme generation: photo → seed → design tokens.
 *
 * Pure functions with no Node or DOM APIs, so the same code runs at build time
 * (pixels from sharp) and in the browser builder (pixels from a canvas).
 *
 * Works in OKLCH, where equal steps in lightness look equal to the eye. That
 * is what keeps generated themes even, whatever photo they came from.
 */
import { converter, formatHex, toGamut, wcagContrast } from 'culori';

const toOklch = converter('oklch');
const inGamut = toGamut('rgb', 'oklch');

/** The two hues (and how colourful the photo is) that every token derives from. */
export interface Seed {
  h: number;
  c: number;
  h2: number;
}

export type Mode = 'dark' | 'light';
export type Tokens = Record<string, string>;

export const DEFAULT_SEED: Seed = { h: 285, c: 0.14, h2: 185 };

const BINS = 36; // 10° of hue each

/**
 * Pick the dominant colourful hue in an image, plus a second hue for accents.
 * `pixels` is RGB or RGBA bytes; pass `channels` to match.
 */
export function seedFromPixels(pixels: ArrayLike<number>, channels: 3 | 4 = 3): Seed {
  const bins = Array.from({ length: BINS }, () => ({ w: 0, c: 0, n: 0, x: 0, y: 0 }));
  let total = 0;
  let hx = 0;
  let hy = 0;

  for (let i = 0; i + 2 < pixels.length; i += channels) {
    if (channels === 4 && pixels[i + 3]! < 128) continue;
    const o = toOklch({ mode: 'rgb', r: pixels[i]! / 255, g: pixels[i + 1]! / 255, b: pixels[i + 2]! / 255 });
    const c = o.c ?? 0;
    const h = o.h ?? 0;
    const rad = (h * Math.PI) / 180;
    hx += Math.cos(rad) * c;
    hy += Math.sin(rad) * c;
    // Skip near-black, near-white and grey pixels: they say nothing about hue.
    if (o.l < 0.18 || o.l > 0.95 || c < 0.035) continue;
    const b = bins[Math.floor(h / (360 / BINS)) % BINS]!;
    const w = c * c; // favour vivid colours over large dull areas
    b.w += w;
    b.c += c;
    b.n += 1;
    b.x += Math.cos(rad) * w;
    b.y += Math.sin(rad) * w;
    total += w;
  }

  // A grey or black-and-white photo: keep its faint tint, low chroma.
  if (total < 0.05) {
    const h = hy || hx ? norm((Math.atan2(hy, hx) * 180) / Math.PI) : DEFAULT_SEED.h;
    return { h, c: 0.02, h2: norm(h + 40) };
  }

  // Smooth across neighbouring bins so one hue split over two bins still wins.
  const score = (i: number) =>
    bins[i]!.w + 0.5 * (bins[(i + BINS - 1) % BINS]!.w + bins[(i + 1) % BINS]!.w);
  let best = 0;
  for (let i = 1; i < BINS; i++) if (score(i) > score(best)) best = i;
  const b = bins[best]!;
  const h = norm((Math.atan2(b.y, b.x) * 180) / Math.PI);
  const c = b.c / Math.max(b.n, 1);

  // Second hue: the strongest one at least 50° away, else a gentle shift.
  let second = -1;
  for (let i = 0; i < BINS; i++) {
    const hi = i * (360 / BINS) + 5;
    if (hueDistance(hi, h) < 50 || bins[i]!.w < total * 0.04) continue;
    if (second < 0 || score(i) > score(second)) second = i;
  }
  const h2 =
    second < 0
      ? norm(h + 45)
      : norm((Math.atan2(bins[second]!.y, bins[second]!.x) * 180) / Math.PI);

  return { h, c, h2 };
}

/** Recreate a seed from the hex values the builder hands out. */
export function seedFromHex(seed: string, seed2?: string): Seed {
  const a = toOklch(seed);
  if (!a) return DEFAULT_SEED;
  const h = a.h ?? DEFAULT_SEED.h;
  const b = seed2 ? toOklch(seed2) : undefined;
  return { h, c: a.c ?? 0.1, h2: b?.h ?? norm(h + 45) };
}

/** The hex pair to paste into tessera.yml. */
export function seedToHex(s: Seed): { seed: string; seed2: string } {
  return { seed: hex(0.65, s.c, s.h), seed2: hex(0.7, Math.max(s.c, 0.08), s.h2) };
}

/** All colour tokens for one mode. Text tokens are adjusted until they pass WCAG AA. */
export function tokens(s: Seed, mode: Mode): Tokens {
  const vivid = Math.min(Math.max(s.c, 0.11), 0.2);
  const tint = Math.min(s.c * 0.2, 0.024);
  const dark = mode === 'dark';

  const bg = dark ? hex(0.165, tint * 0.8, s.h) : hex(0.975, tint * 0.4, s.h);
  const surface = dark ? hex(0.215, tint, s.h) : hex(0.995, tint * 0.15, s.h);
  const surface2 = dark ? hex(0.26, tint * 1.1, s.h) : hex(0.945, tint * 0.6, s.h);
  const border = dark ? hex(0.31, tint, s.h) : hex(0.9, tint * 0.6, s.h);
  const text = dark ? hex(0.97, 0.008, s.h) : hex(0.2, Math.min(tint, 0.02), s.h);
  const bgs = [bg, surface, surface2];

  const muted = readable(dark ? 0.76 : 0.5, 0.025, s.h, bgs, dark ? 1 : -1);
  const accent = readable(dark ? 0.8 : 0.52, vivid, s.h, bgs, dark ? 1 : -1);
  const accent2 = readable(dark ? 0.78 : 0.55, Math.max(vivid * 0.9, 0.09), s.h2, bgs, dark ? 1 : -1);
  const accentInk =
    wcagContrast(accent, '#ffffff') >= wcagContrast(accent, hex(0.18, 0.02, s.h)) ? '#ffffff' : hex(0.18, 0.02, s.h);

  return { bg, surface, surface2, border, text, muted, accent, accent2, accentInk };
}

/** CSS for both modes, keyed off `data-theme` on <html>. */
export function themeCss(s: Seed, scope = ':root'): string {
  const block = (mode: Mode) =>
    Object.entries(tokens(s, mode))
      .map(([k, v]) => `--${kebab(k)}:${v}`)
      .join(';');
  return `${scope}[data-theme="dark"]{${block('dark')};color-scheme:dark}${scope}[data-theme="light"]{${block('light')};color-scheme:light}`;
}

// helpers

function hex(l: number, c: number, h: number): string {
  return formatHex(inGamut({ mode: 'oklch', l, c, h }));
}

/** Move lightness in `dir` until the colour reaches 4.5:1 against every background. */
function readable(l: number, c: number, h: number, bgs: string[], dir: 1 | -1): string {
  let out = hex(l, c, h);
  for (let i = 0; i < 40 && Math.min(...bgs.map((b) => wcagContrast(out, b))) < 4.5; i++) {
    l = Math.min(Math.max(l + dir * 0.015, 0), 1);
    out = hex(l, c, h);
  }
  return out;
}

function norm(h: number): number {
  return ((h % 360) + 360) % 360;
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(norm(a) - norm(b));
  return Math.min(d, 360 - d);
}

function kebab(s: string): string {
  return s.replace(/[A-Z0-9]/g, (m) => `-${m.toLowerCase()}`);
}
