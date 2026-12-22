// Packs cut.py's raw output into meshopt-compressed .glb files, plus textures.
// Usage: node pack.mjs <source dir> <raw dir> <scene asset dir>
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [src, raw, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

for (const file of ['bust', 'knight', 'visitor', 'terrace']) {
  if (!existsSync(`${raw}/${file}.json`)) continue;
  const parts = JSON.parse(readFileSync(`${raw}/${file}.json`, 'utf8'));
  const bin = readFileSync(`${raw}/${file}.bin`);
  const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const f32 = ([o, n]) => new Float32Array(ab, o, n);
  const doc = new Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene();
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buf);
  for (const p of parts) {
    const prim = doc.createPrimitive().setMode(p.f ? 4 : 1);
    prim.setAttribute('POSITION', acc('VEC3', f32(p.p)));
    if (p.n) prim.setAttribute('NORMAL', acc('VEC3', f32(p.n)));
    if (p.uv) prim.setAttribute('TEXCOORD_0', acc('VEC2', f32(p.uv)));
    if (p.a) {
      const a = f32(p.a);
      prim.setAttribute('_AO', acc('SCALAR', Uint8Array.from(a, (v) => (Number.isFinite(v) ? Math.min(255, Math.max(0, v * 255)) : 255))).setNormalized(true));
    }
    if (p.attrs.chunk) prim.setAttribute('_CHUNK', acc('SCALAR', Uint8Array.from(f32(p.attrs.chunk))));
    if (p.f) prim.setIndices(acc('SCALAR', new Uint32Array(ab, p.f[0], p.f[1]).slice()));
    const mesh = doc.createMesh(p.name).addPrimitive(prim);
    scene.addChild(doc.createNode(`${p.name}__${p.material}`).setMesh(mesh).setExtras(p.extra));
  }
  await doc.transform(
    weld(), dedup(), prune({ keepAttributes: true }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(`${out}/${file}.glb`, doc);
  console.log(file, (statSync(`${out}/${file}.glb`).size / 1024).toFixed(0), 'KB');
}
if (existsSync(`${raw}/collapse.bin`)) {
  copyFileSync(`${raw}/collapse.bin`, `${out}/collapse.bin`);
  copyFileSync(`${raw}/collapse.json`, `${out}/collapse.json`);
}

// Textures: greyscale colour for the sculptures, their normal maps, and one tiling stone.
const tex = async (from, to, size, opts = {}) => {
  let img = sharp(`${src}/${from}`).resize(size, size);
  if (opts.grey) img = img.greyscale();
  if (opts.linear) img = img.linear(...opts.linear);
  await img.webp({ quality: opts.q ?? 82, smartSubsample: true }).toFile(`${out}/${to}`);
  console.log(to, (statSync(`${out}/${to}`).size / 1024).toFixed(0), 'KB');
};
await tex('marble_bust_01/textures/marble_bust_01_diff_2k.jpg', 'bust-colour.webp', 1024, { q: 80 });
await tex('marble_bust_01/textures/marble_bust_01_nor_gl_2k.jpg', 'bust-normal.webp', 2048, { q: 84 });
await tex('horse_head/textures/horse_head_nor_gl_2k.jpg', 'knight-normal.webp', 1024, { q: 84 });
// Red: pale Carrara. Green: black marble.
const grey = (id) => sharp(`${src}/../tex/${id}/${id}_1K-JPG_Color.jpg`).resize(1024, 1024).greyscale().raw().toBuffer();
const [a, b] = [await grey('Marble012'), await grey('Marble006')];
const rgb = Buffer.alloc(1024 * 1024 * 3);
for (let i = 0; i < 1024 * 1024; i++) { rgb[i * 3] = a[i]; rgb[i * 3 + 1] = b[i]; rgb[i * 3 + 2] = 128; }
await sharp(rgb, { raw: { width: 1024, height: 1024, channels: 3 } }).webp({ quality: 72, smartSubsample: true }).toFile(`${out}/stone.webp`);
console.log('stone.webp', (statSync(`${out}/stone.webp`).size / 1024).toFixed(0), 'KB');
