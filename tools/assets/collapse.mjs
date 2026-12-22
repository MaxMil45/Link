// Runs the terrace collapse once in Rapier and records every chunk's path, so
// the page can play a real rigid-body simulation forwards and backwards.
// Usage: node collapse.mjs <raw dir>
import { readFileSync, writeFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';

await RAPIER.init();
const dir = process.argv[2];
const { origin, chunks } = JSON.parse(readFileSync(`${dir}/chunks.json`, 'utf8'));
const FPS = 12, SECONDS = 5.5, HZ = 120;
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / HZ;
world.createCollider(RAPIER.ColliderDesc.cuboid(80, 1, 80).setTranslation(0, -1, 0).setFriction(0.9));

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const items = chunks.map((c) => {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...c.c).setLinearDamping(0.05).setAngularDamping(0.4));
  const hull = Float32Array.from(c.hull, (v) => v * 0.8);
  const desc = RAPIER.ColliderDesc.convexHull(hull) ?? RAPIER.ColliderDesc.ball(0.2);
  world.createCollider(desc.setDensity(2).setFriction(0.75).setRestitution(0.02), body);
  const d = Math.hypot(c.c[0] - origin[0], (c.c[1] - origin[1]) * 0.75, (c.c[2] - origin[2]) * 0.6);
  // The pier goes first; what it carried follows as the failure climbs.
  return { body, c, release: d < 7.6 ? 0.15 + d * 0.16 : Infinity, free: false };
});

const frames = Math.round(FPS * SECONDS) + 1;
const n = chunks.length;
const out = new Float32Array(frames * n * 7);
for (let step = 0, f = 0; f < frames; step++) {
  const t = step / HZ;
  if (step % (HZ / FPS) === 0) {
    items.forEach(({ body }, i) => {
      const p = body.translation(), q = body.rotation();
      out.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (f * n + i) * 7);
    });
    f++;
  }
  for (const it of items) {
    if (it.free || t < it.release) continue;
    it.free = true;
    it.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const front = it.c.c[2] > -1.5 ? 1 : 0.2;
    it.body.setLinvel({ x: (it.c.c[0] - origin[0]) * 0.16 + rnd() * 0.5, y: rnd() * 0.4, z: front * (1.1 + rnd() * 1.2) }, true);
    it.body.setAngvel({ x: front * (0.3 + rnd() * 0.8), y: rnd() * 0.9, z: rnd() * 0.9 }, true);
  }
  world.step();
}
// position relative to rest, then quaternion; both as 16-bit integers
let max = 0;
for (let f = 0; f < frames; f++) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
  const at = (f * n + i) * 7 + k;
  out[at] -= chunks[i].c[k];
  max = Math.max(max, Math.abs(out[at]));
}
const q = new Int16Array(out.length);
for (let i = 0; i < out.length; i++) q[i] = Math.round((i % 7 < 3 ? out[i] / max : out[i]) * 32767);
writeFileSync(`${dir}/collapse.bin`, Buffer.from(q.buffer));
writeFileSync(`${dir}/collapse.json`, JSON.stringify({ frames, fps: FPS, chunks: n, range: max, centres: chunks.map((c) => c.c) }));
console.log({ frames, n, range: max.toFixed(2), kb: (q.byteLength / 1024).toFixed(0), freed: items.filter((i) => i.free).length });
