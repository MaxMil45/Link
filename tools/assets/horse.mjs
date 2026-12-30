// Makes the light copy of the knight used for the small chess pieces, from pack.mjs's knight.glb.
// Usage: node horse.mjs <scene asset dir>
import { statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dequantize, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const dir = process.argv[2];
/** Triangles kept. A piece is about 60 pixels tall on the page. */
const KEEP = 1500;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const from = await io.read(`${dir}/knight.glb`);
await from.transform(dequantize());

// Both halves of the head as one surface, corners joined by place alone.
const position = [];
const index = [];
const seen = new Map();
for (const node of from.getRoot().listNodes()) {
  if (!/__(skin|ghost)/.test(node.getName())) continue;
  const world = node.getWorldMatrix();
  for (const prim of node.getMesh().listPrimitives()) {
    const p = prim.getAttribute('POSITION');
    const at = Array.from({ length: p.getCount() }, (_, i) => {
      const [x, y, z] = p.getElement(i, []);
      const v = [0, 1, 2].map((k) => world[k] * x + world[4 + k] * y + world[8 + k] * z + world[12 + k]);
      const key = v.map((n) => Math.round(n * 4000)).join();
      if (!seen.has(key)) {
        seen.set(key, position.length / 3);
        position.push(...v);
      }
      return seen.get(key);
    });
    const tri = [...prim.getIndices().getArray()].map((i) => at[i]);
    for (let i = 0; i < tri.length; i += 3) if (new Set(tri.slice(i, i + 3)).size === 3) index.push(...tri.slice(i, i + 3));
  }
}
const [kept, error] = MeshoptSimplifier.simplify(new Uint32Array(index), new Float32Array(position), 3, KEEP * 3, 0.05);

// Smooth normals from the original surface, weighted by area.
const normal = new Float32Array(position.length);
for (let i = 0; i < index.length; i += 3) {
  const [a, b, c] = index.slice(i, i + 3).map((v) => position.slice(v * 3, v * 3 + 3));
  const u = b.map((v, k) => v - a[k]);
  const w = c.map((v, k) => v - a[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  for (const v of index.slice(i, i + 3)) n.forEach((x, k) => (normal[v * 3 + k] += x));
}
const used = [...new Set(kept)];
const slot = new Map(used.map((v, i) => [v, i]));
const doc = new Document();
const buf = doc.createBuffer();
const pick = (all, unit) => doc.createAccessor().setType('VEC3').setBuffer(buf).setArray(new Float32Array(used.flatMap((v) => {
  const e = [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]];
  const l = unit ? Math.hypot(...e) || 1 : 1;
  return e.map((x) => x / l);
})));
const prim = doc.createPrimitive().setAttribute('POSITION', pick(position)).setAttribute('NORMAL', pick(normal, true))
  .setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buf).setArray(new Uint32Array(kept).map((v) => slot.get(v))));
doc.createScene().addChild(doc.createNode('horse__stone').setMesh(doc.createMesh('horse').addPrimitive(prim)));
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 8 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(`${dir}/horse.glb`, doc);
console.log(`horse: ${index.length / 3} -> ${kept.length / 3} triangles, ${used.length} corners, error ${error.toFixed(4)}, ${(statSync(`${dir}/horse.glb`).size / 1024).toFixed(0)} KB`);
