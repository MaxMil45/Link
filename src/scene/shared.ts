/** Values and small helpers used across the scene. */
import * as THREE from 'three';
import { EXHIBIT_COUNT } from './exhibits/registry';

export const COUNT: number = EXHIBIT_COUNT;

/** Uniforms shared by reference between every custom shader. */
export const G = {
  time: { value: 0 },
  /** How awake the central figure is, 0 to 1. */
  core: { value: 0 },
  /** Power of each exhibit, 0 to 1, in page order. */
  power: { value: new Array<number>(COUNT).fill(0) },
};

/** Resize the shared exhibit power uniform array in place so shader references stay valid. */
export function setPowerCount(count: number) {
  G.power.value = new Array<number>(Math.max(1, count)).fill(0);
}

/** Colour brighter than white in half the memory, where the device can draw to it. */
export function slim(renderer: THREE.WebGLRenderer, ...targets: THREE.WebGLRenderTarget[]) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return;
  for (const { texture } of targets) {
    texture.type = THREE.UnsignedInt101111Type;
    texture.format = THREE.RGBFormat;
  }
}

export const TEAL = new THREE.Color(0.1, 0.78, 0.74);
export const BRONZE = new THREE.Color(1.0, 0.5, 0.18);
export const ICE = new THREE.Color(0.62, 0.95, 1.0);

/** Exhibits stand on a ring around the figure; the camera travels on a ring outside them. */
export const RING = 74;
export const OUTER = 104;
export const DISC = 118;
export const SEA = -7;

/** Angle of exhibit `i`, measured from the front (+z). The front gap is the arrival view. */
export const angleOf = (i: number, count: number = COUNT) => ((i + 1) * Math.PI * 2) / (count + 1);

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number, a = 0, b = 1) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 4);

/** Small seeded generator, so the scene is identical on every visit. */
export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Quality {
  tier: 'high' | 'medium' | 'low';
  /** Upper limit for device pixels per CSS pixel. */
  dpr: number;
  /** Shadow map size, or 0 for none. */
  shadow: number;
  /** Floor reflection resolution relative to the screen, or 0 for none. */
  reflection: number;
  msaa: number;
  /** Contact shade and light rays: how many times smaller than the screen shade is worked out, or 0 for neither. */
  light: number;
}

/** One stop on the journey. */
export interface Exhibit {
  group: THREE.Group;
  /** The parts of it that move or hide on their own. Everything else is joined together once built. */
  movers: THREE.Object3D[];
  /** Runs each frame while the exhibit has power. `t` is seconds since it woke. */
  update(t: number, dt: number, power: number): void;
  /** Runs the exhibit's button. May return the label the button should show next. */
  action?(): string | void;
  /** Extra render work, such as a live camera view. */
  render?(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void;
}

/** Draws once into a canvas and returns it as a texture. */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const MONO = '"Martian Mono Variable", ui-monospace, Consolas, monospace';
export const SANS = '"Archivo Variable", system-ui, sans-serif';
