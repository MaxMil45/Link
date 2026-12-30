/** Building blocks the exhibits share. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../assets';
import type { Framing } from '../director';
import { light, type Materials } from '../materials';
import { TEAL, type Exhibit, type Quality } from '../shared';
import type { World } from '../world';

export interface Context {
  assets: Assets;
  mats: Materials;
  /** This exhibit's power, 0 to 1, ready to hand to shaders. */
  power: { value: number };
  quality: Quality;
  world: World;
}

type Triple = [number, number, number];

export interface ExhibitDef {
  create(c: Context): { exhibit: Exhibit };
  framing: Framing;
  /** Seconds after waking that show it best; its resting pose when seen from afar. */
  poster: number;
  /** Direction of the key light, and where the two coloured lights hang, in the exhibit's own space. */
  key: Triple;
  accent: Triple;
  warm: Triple;
}

export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const rbox = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0, seg = 2) => weld(new RoundedBoxGeometry(w, h, d, seg, r)).translate(x, y, z);
export const cyl = (r1: number, r2: number, h: number, x = 0, y = 0, z = 0, seg = 48) => new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y, z);

/** Share corners that are the same in every way, so the graphics chip works each out once. */
function weld(g: THREE.BufferGeometry) {
  const from = Object.entries(g.attributes) as [string, THREE.BufferAttribute][];
  const seen = new Map<string, number>();
  const kept: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < from[0]![1].count; i++) {
    let key = '';
    for (const [, a] of from) for (let k = 0; k < a.itemSize; k++) key += `${Math.round(a.getComponent(i, k) * 1e4)},`;
    let at = seen.get(key);
    if (at === undefined) {
      seen.set(key, (at = kept.length));
      kept.push(i);
    }
    index.push(at);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of from) {
    const data = new Float32Array(kept.length * a.itemSize);
    kept.forEach((i, n) => {
      for (let k = 0; k < a.itemSize; k++) data[n * a.itemSize + k] = a.getComponent(i, k);
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  return out.setIndex(index);
}

/** Shapes can only be merged if all of them list their corners the same way. */
function indexed(g: THREE.BufferGeometry) {
  return g.index ? g : g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
}

/** Merge shapes that share a material into one draw call. */
export function merge(parts: THREE.BufferGeometry[]) {
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return joined(parts);
}

export function solid(g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, parent?: THREE.Object3D, shadow = true) {
  const mesh = new THREE.Mesh(Array.isArray(g) ? merge(g) : g, m);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent?.add(mesh);
  return mesh;
}

/** A turned profile: pairs of radius and height, with crisp edges between them. */
export function turned(profile: [number, number][], seg = 72) {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const lines = profile.slice(1).map((to, i) => [profile[i]!, to] as const);
  // Profiles may run either way; faces always look outwards.
  const out = Math.sign(lines.reduce((sum, [[r0, y0], [r1, y1]]) => sum + (r0 + r1) * (r0 * (y1 - y0) - y0 * (r1 - r0)), 0)) || 1;
  lines.forEach(([[r0, y0], [r1, y1]], j) => {
    const length = Math.hypot(r1 - r0, y1 - y0) || 1;
    const side = (out * (y1 - y0)) / length;
    const up = (-out * (r1 - r0)) / length;
    const first = position.length / 3;
    for (let i = 0; i <= seg; i++) {
      const [x, z] = [Math.sin((i / seg) * Math.PI * 2), Math.cos((i / seg) * Math.PI * 2)];
      position.push(x * r0, y0, z * r0, x * r1, y1, z * r1);
      normal.push(x * side, up, z * side, x * side, up, z * side);
      uv.push(i / seg, j / lines.length, i / seg, (j + 1) / lines.length);
      if (i === seg) break;
      const [a, d, b, c] = [0, 1, 2, 3].map((k) => first + i * 2 + k) as [number, number, number, number];
      if (r0 > 0) index.push(...(out > 0 ? [a, b, c] : [a, c, b]));
      if (r1 > 0) index.push(...(out > 0 ? [a, c, d] : [a, d, c]));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(index);
}

/** The low marble dais every exhibit stands on, with a lit reveal under its lip. */
export function dais(c: Context, r: number, h = 1.1) {
  const g = new THREE.Group();
  solid(turned([[r + 0.6, 0], [r + 0.6, h * 0.42], [r - 0.35, h * 0.42], [r - 0.35, h * 0.62], [r, h * 0.62], [r, h - 0.1], [r - 0.1, h], [r - 1.1, h]], 120), c.mats.marble({ scale: 0.06, roughness: 0.3 }), g);
  solid(turned([[r - 1.1, h - 0.3], [r - 1.1, h - 0.02], [0, h - 0.02]], 120), c.mats.marble({ dark: true, scale: 0.05, roughness: 0.16 }), g);
  solid(new THREE.TorusGeometry(r - 1.1, 0.05, 6, 120).rotateX(Math.PI / 2).translate(0, h, 0), c.mats.bronze, g);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.33, r - 0.33, h * 0.16, 120, 1, true).translate(0, h * 0.52, 0), light(TEAL, 1.7, c.power));
  g.add(glow);
  return g;
}

/** Tube through points, carrying `aLine` (which line) and `aT` (progress from t0 to t1). */
export function strand(points: THREE.Vector3[], radius: number, line: number, t0: number, t1: number, seg = 24, sides = 5) {
  const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points) : new THREE.LineCurve3(points[0]!, points[1]!);
  const g = new THREE.TubeGeometry(curve, points.length > 2 ? seg : 1, radius, sides);
  const uv = g.attributes.uv!;
  const at = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) at[i] = t0 + (t1 - t0) * uv.getX(i);
  g.setAttribute('aT', new THREE.BufferAttribute(at, 1));
  g.setAttribute('aLine', new THREE.BufferAttribute(new Float32Array(uv.count).fill(line), 1));
  return g;
}

/** Any small solid placed as a marker on a strand. */
export function marker(g: THREE.BufferGeometry, line: number, t: number) {
  const { count } = g.attributes.position!;
  g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(count).fill(t), 1));
  g.setAttribute('aLine', new THREE.BufferAttribute(new Float32Array(count).fill(line), 1));
  return g;
}

export const joined = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts.map(indexed));
  if (!g) throw new Error('could not join shapes');
  return g;
};

/** Which cell of a `cols` by `rows` sheet of pictures each instance shows, in reading order. */
export const cells = (count: number, cols: number, rows: number) =>
  new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, n) => [(n % cols) / cols, 1 - (Math.floor(n / cols) + 1) / rows]).flat()), 2);

/** Make a material read its picture from the instance's cell. */
export function atlased<T extends THREE.Material>(m: T, cols: number, rows: number): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 aCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vMapUv / vec2(${cols}.0, ${rows}.0) + aCell;`);
  };
  m.customProgramCacheKey = () => `sheet${cols}x${rows}`;
  return m;
}

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S = new THREE.Vector3();
const P = new THREE.Vector3();
/** Set one instance from plain numbers. */
export function put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) {
  m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.setScalar(s)));
}
