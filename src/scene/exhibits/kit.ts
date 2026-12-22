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
export const rbox = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r).translate(x, y, z);
export const cyl = (r1: number, r2: number, h: number, x = 0, y = 0, z = 0, seg = 48) => new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y, z);

/** Merge shapes that share a material into one draw call. */
export function merge(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    return n;
  });
  const out = mergeGeometries(flat);
  if (!out) throw new Error('could not merge geometry');
  return out;
}

export function solid(g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, parent?: THREE.Object3D, shadow = true) {
  const mesh = new THREE.Mesh(Array.isArray(g) ? merge(g) : g, m);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent?.add(mesh);
  return mesh;
}

const volume = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
  let v = 0;
  for (let i = 0; i < p.count; i += 3) {
    v += p.getX(i) * (p.getY(i + 1) * p.getZ(i + 2) - p.getZ(i + 1) * p.getY(i + 2))
      + p.getY(i) * (p.getZ(i + 1) * p.getX(i + 2) - p.getX(i + 1) * p.getZ(i + 2))
      + p.getZ(i) * (p.getX(i + 1) * p.getY(i + 2) - p.getY(i + 1) * p.getX(i + 2));
  }
  return v;
};

/** A turned profile: pairs of radius and height, with crisp edges between them. */
export function turned(profile: [number, number][], seg = 72) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg).toNonIndexed();
  // Smooth around the axis, sharp along the profile.
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  if (volume(p) < 0) {
    const e = p.array as Float32Array;
    const u = g.attributes.uv!.array as Float32Array;
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) [e[(i + 1) * 3 + k], e[(i + 2) * 3 + k]] = [e[(i + 2) * 3 + k]!, e[(i + 1) * 3 + k]!];
      for (let k = 0; k < 2; k++) [u[(i + 1) * 2 + k], u[(i + 2) * 2 + k]] = [u[(i + 2) * 2 + k]!, u[(i + 1) * 2 + k]!];
    }
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const f = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const flat = Math.hypot(f.x, f.z);
    [a, b, c].forEach((v, k) => {
      const r = Math.hypot(v.x, v.z);
      if (r < 1e-4 || flat < 1e-4) n.setXYZ(i + k, f.x, f.y, f.z);
      else n.setXYZ(i + k, (v.x / r) * flat * Math.sign(f.x * v.x + f.z * v.z || 1), f.y, (v.z / r) * flat * Math.sign(f.x * v.x + f.z * v.z || 1));
    });
  }
  return g;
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
  const g = new THREE.TubeGeometry(curve, points.length > 2 ? seg : 1, radius, sides).toNonIndexed();
  const uv = g.attributes.uv!;
  const at = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) at[i] = t0 + (t1 - t0) * uv.getX(i);
  g.setAttribute('aT', new THREE.BufferAttribute(at, 1));
  g.setAttribute('aLine', new THREE.BufferAttribute(new Float32Array(uv.count).fill(line), 1));
  return g;
}

/** Any small solid placed as a marker on a strand. */
export function marker(g: THREE.BufferGeometry, line: number, t: number) {
  const n = g.index ? g.toNonIndexed() : g;
  n.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n.attributes.position!.count).fill(t), 1));
  n.setAttribute('aLine', new THREE.BufferAttribute(new Float32Array(n.attributes.position!.count).fill(line), 1));
  return n;
}

export const joined = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('could not join strands');
  return g;
};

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
