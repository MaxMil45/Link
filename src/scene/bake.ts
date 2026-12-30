/**
 * Joins still shapes into a few large ones. The browser pays for every separate shape it
 * draws, several times a frame, so the scene is built from many small pieces for clarity
 * and then baked down to one per kind of surface.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Materials } from './materials';

/** A copy of `a` that stands alone, in the layout every other shape uses. */
function plain(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, transform?: (v: THREE.Vector3) => void) {
  const out = new Float32Array(a.count * a.itemSize);
  const v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    if (transform) {
      transform(v.fromBufferAttribute(a, i));
      v.toArray(out, i * 3);
    } else for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  }
  return new THREE.BufferAttribute(out, a.itemSize);
}

/** One geometry from many, keeping only the named attributes. `extra` adds one value of its own to every corner of a part. */
export function fuse(parts: THREE.BufferGeometry[], names: string[], extra?: { name: string; size: number; value(part: number): number[] }) {
  const ready = parts.map((g, n) => {
    const out = new THREE.BufferGeometry();
    for (const name of names) out.setAttribute(name, plain(g.getAttribute(name)));
    const { count } = g.getAttribute('position');
    if (extra) {
      const data = new Float32Array(count * extra.size);
      const value = extra.value(n);
      for (let i = 0; i < data.length; i++) data[i] = value[i % extra.size]!;
      out.setAttribute(extra.name, new THREE.BufferAttribute(data, extra.size));
    }
    return out.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: count }, (_, i) => i));
  });
  const g = mergeGeometries(ready);
  if (!g) throw new Error('could not join shapes');
  return g;
}

/**
 * Join everything under `root` that never moves on its own. `movers` are the parts that do;
 * each is baked separately and keeps its place in the tree.
 */
export function bake(root: THREE.Object3D, movers: THREE.Object3D[], mats: Materials) {
  root.updateMatrixWorld(true);
  const homes = new Set([root, ...movers]);
  const groups = new Map<string, { home: THREE.Object3D; meshes: THREE.Mesh[]; material: THREE.Material; kind: 'metal' | 'stone' | 'light' }>();
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) {
      o.material = mats.instanced(o.material as THREE.Material);
      if (o.castShadow) o.customDepthMaterial = mats.shade;
      return;
    }
    if (!(o instanceof THREE.Mesh) || homes.has(o) || o.children.length) return;
    const joinable = mats.joinable(o.material as THREE.Material);
    if (!joinable) return;
    let home = o.parent!;
    while (!homes.has(home)) home = home.parent!;
    const key = [home.id, joinable.material.uuid, o.castShadow, o.receiveShadow, o.renderOrder].join();
    const g = groups.get(key);
    if (g) g.meshes.push(o);
    else groups.set(key, { home, meshes: [o], ...joinable });
  });

  const place = new THREE.Matrix4();
  const turn = new THREE.Matrix3();
  for (const { home, meshes, material, kind } of groups.values()) {
    const toHome = home.matrixWorld.clone().invert();
    const first = meshes[0]!;
    const parts = meshes.map((m) => {
      place.multiplyMatrices(toHome, m.matrixWorld);
      turn.getNormalMatrix(place);
      const { position, normal } = m.geometry.attributes as Record<string, THREE.BufferAttribute>;
      const g = new THREE.BufferGeometry().setIndex(m.geometry.index);
      const at = plain(position!, (v) => v.applyMatrix4(place));
      g.setAttribute('position', at);
      if (kind !== 'light') g.setAttribute('normal', plain(normal!, (v) => v.applyMatrix3(turn).normalize()));
      const look = mats.look(m.material as THREE.Material);
      if (kind === 'stone') {
        // Veins belong to the shape as it was carved, wherever it stands now.
        const { scale, roughness } = look as { scale: number; roughness: number };
        const vein = new Float32Array(at.count * 4);
        for (let i = 0; i < at.count; i++) vein.set([position!.getX(i) * scale, position!.getY(i) * scale, position!.getZ(i) * scale, roughness], i * 4);
        g.setAttribute('aStone', new THREE.BufferAttribute(vein, 4));
        g.setAttribute('aFlat', plain(normal!));
      } else if (kind === 'light') {
        const { color, gain } = look as { color: THREE.Color; gain: number };
        const glow = new Float32Array(at.count * 4);
        for (let i = 0; i < at.count; i++) glow.set([color.r, color.g, color.b, gain], i * 4);
        g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 4));
      }
      return g;
    });
    const mesh = new THREE.Mesh(fuse(parts, Object.keys(parts[0]!.attributes)), material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    for (const m of meshes) m.removeFromParent();
    home.add(mesh);
  }

  // What is left standing still needs no new sums each frame, and empty groups can go.
  const still: THREE.Object3D[] = [];
  root.traverse((o) => void (homes.has(o) || still.push(o)));
  for (const o of still.reverse()) {
    if (o.type === 'Group' && !o.children.length) o.removeFromParent();
    else o.matrixAutoUpdate = false;
  }
}
