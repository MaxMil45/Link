/**
 * StoneSoup WebGPU: a radar floor running real Kalman filters. Each glowing volume
 * is the filter's own 2-sigma covariance: it swells while the filter only predicts
 * and tightens when the sweep passes and a detection arrives. When a target turns
 * and the filter does not expect it, the innovation test fails and the track warms.
 */
import * as THREE from 'three';
import { beam, light } from '../materials';
import { G, ICE, TEAL, clamp, random, smooth } from '../shared';
import { box, cyl, dais, merge, solid, turned, type ExhibitDef } from './kit';

const R = 13.4;
const FLOOR = 1.32;
const COUNT = 8;
const TRAIL = 70;
const SWEEP = 2.1; // radians a second

/** Constant-velocity Kalman filter on one axis; state is position and velocity. */
class Axis {
  p = 0; v = 0; a = 1; b = 0; c = 1; // covariance [[a, b], [b, c]]
  constructor(private q: number, private r: number) {}
  start(p: number, v: number) { this.p = p; this.v = v; this.a = this.r; this.b = 0; this.c = 0.12; }
  predict(dt: number) {
    const { a, b, c, q } = this;
    this.p += this.v * dt;
    this.a = a + 2 * dt * b + dt * dt * c + (q * dt ** 3) / 3;
    this.b = b + dt * c + (q * dt * dt) / 2;
    this.c = c + q * dt;
  }
  /** Returns this axis's share of the normalised innovation squared. */
  update(z: number) {
    const s = this.a + this.r;
    const y = z - this.p;
    const k = this.a / s;
    const l = this.b / s;
    this.p += k * y;
    this.v += l * y;
    this.c -= l * this.b;
    this.b *= 1 - k;
    this.a *= 1 - k;
    return (y * y) / s;
  }
}

interface Target { x: number; y: number; z: number; h: number; v: number; climb: number; turn: number; until: number; f: [Axis, Axis, Axis]; nis: number; seen: number; trail: Float32Array }

export const stonesoup: ExhibitDef = {
  framing: { pos: [7, 14, 36], look: [0, 4.6, 0], tall: 1.95 },
  poster: 0,
  key: [0.5, 1, 0.6],
  accent: [0, 9, 0],
  warm: [-13, 5, 8],
  create(c) {
    const { mats, power } = c;
    const group = new THREE.Group();
    group.add(dais(c, 15.6, 1.2));

    // ----- the floor: range rings, bearings and the turning sweep
    const sweep = { value: 0 };
    solid(new THREE.CylinderGeometry(R, R, 0.12, 128).translate(0, 1.25, 0), mats.gloss, group);
    const dial = new THREE.Mesh(new THREE.CircleGeometry(R, 128).rotateX(-Math.PI / 2).translate(0, FLOOR, 0), beam({
      power, uniforms: { uSweep: sweep }, pars: 'uniform float uSweep; float ln(float d, float w) { float f = fwidth(d); return 1.0 - smoothstep(w, w + f * 1.4, abs(d)); }',
      body: `float r = length(vP.xz); float an = atan(vP.x, vP.z);
        float rings = ln(mod(r + 1.34, 2.68) - 1.34, 0.022) * step(1.0, r);
        float grid = (ln(mod(vP.x + 0.67, 1.34) - 0.67, 0.008) + ln(mod(vP.z + 0.67, 1.34) - 0.67, 0.008)) * 0.35;
        float deg = an * 57.29578; float t10 = ln((mod(deg + 5.0, 10.0) - 5.0) * r * 0.01745, 0.02) * step(${(R - 0.75).toFixed(2)}, r);
        float t2 = ln((mod(deg + 1.0, 2.0) - 1.0) * r * 0.01745, 0.012) * step(${(R - 0.35).toFixed(2)}, r);
        float cross = (ln(vP.x, 0.016) + ln(vP.z, 0.016)) * 0.8;
        float back = mod(uSweep - an, 6.2831853); float beamA = exp(-back * 2.6) * 0.5 + exp(-back * r * 5.0) * 1.6;
        a = rings * 0.55 + grid * 0.5 + t10 + t2 * 0.6 + cross * 0.5 + beamA * (0.4 + 0.5 * r / ${R.toFixed(1)});`,
    }));
    group.add(dial);

    // ----- marble: a broken colonnade marks the horizon, a turning sensor the centre
    const posts: THREE.BufferGeometry[] = [];
    const caps: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      if (Math.cos(a) > 0.35) continue;
      const h = 3.1 + 2.4 * smooth(-Math.cos(a), -0.35, 1);
      const put = (g: THREE.BufferGeometry) => g.translate(0, 0, 14.6).rotateY(a);
      posts.push(put(cyl(0.42, 0.48, h, 0, 1.2 + h / 2, 0, 20)), put(box(1.3, 0.35, 1.3, 0, 1.35, 0)), put(box(1.3, 0.35, 1.3, 0, 1.2 + h, 0)));
      caps.push(put(cyl(0.5, 0.5, 0.08, 0, 1.0 + h - 0.05, 0, 20)));
    }
    solid(posts, mats.marble({ scale: 0.12 }), group);
    group.add(new THREE.Mesh(merge(caps), light(TEAL, 1.6, power)));
    solid(turned([[1.5, 1.2], [1.5, 1.6], [1.1, 1.8], [0.75, 2.2], [0.62, 4.2], [0.95, 4.5], [0.95, 4.8], [0, 4.8]], 48), mats.marble({ scale: 0.2 }), group);
    const head = new THREE.Group();
    head.position.y = 5.3;
    group.add(head);
    const dish = new THREE.SphereGeometry(2.6, 40, 10, 0, Math.PI * 2, 0, 0.62).rotateX(-Math.PI / 2).scale(1, 0.62, 1).translate(0, 0.25, 2.75);
    const dm = mats.steel.clone();
    dm.side = THREE.DoubleSide;
    solid(dish, dm, head);
    solid([cyl(0.2, 0.28, 1.0, 0, -0.2, 0, 20), box(0.3, 0.3, 1.0, 0, 0.25, 0.4), cyl(0.05, 0.05, 1.5, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 0.25, 1.2)], mats.dark, head);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10).translate(0, 0.25, 1.95), light(ICE, 5, power)));

    // ----- targets
    const rnd = random(7);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
    const NOISE = 0.035;
    const targets: Target[] = Array.from({ length: COUNT }, (_, i) => {
      const a = (i / COUNT) * 6.283 + rnd() * 0.4;
      const r = 5 + rnd() * 6.2;
      const mk = () => new Axis(0.06, NOISE);
      const t: Target = { x: Math.sin(a) * r, z: Math.cos(a) * r, y: 3.2 + rnd() * 4.6, h: a + 1.9 + rnd() * 0.6, v: 0.8 + rnd() * 0.7, climb: 0, turn: 0, until: 2 + rnd() * 5, f: [mk(), mk(), mk()], nis: 1, seen: 0, trail: new Float32Array(TRAIL * 3) };
      t.f[0].start(t.x, Math.sin(t.h) * t.v);
      t.f[1].start(t.y, 0);
      t.f[2].start(t.z, Math.cos(t.h) * t.v);
      for (let k = 0; k < TRAIL; k++) t.trail.set([t.x, t.y, t.z], k * 3);
      return t;
    });

    const heat = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1);
    const shell = (gain: number, body: string) => {
      const g = new THREE.SphereGeometry(1, 40, 24);
      g.setAttribute('aHeat', heat);
      const m = new THREE.InstancedMesh(g, beam({
        gain, power, side: THREE.FrontSide, vertexPars: 'attribute float aHeat; varying float vHeat;', vertex: 'vHeat = aHeat;', pars: 'varying float vHeat;',
        body: `float f = clamp(1.0 - abs(dot(normalize(vN + 1e-5), normalize(vV))), 0.0, 1.0); tint = mix(vec3(0.1, 0.78, 0.74), vec3(1.0, 0.46, 0.14), vHeat); ${body}`,
      }), COUNT);
      m.frustumCulled = false;
      group.add(m);
      return m;
    };
    const outer = shell(0.75, 'float lat = abs(fract(vP.y * 3.0) - 0.5); float lon = abs(fract(atan(vP.x, vP.z) * 1.9099) - 0.5); a = pow(f, 2.2) * 1.3 + 0.05 + (smoothstep(0.47, 0.5, lat) + smoothstep(0.47, 0.5, lon)) * 0.22;');
    const innerS = shell(0.9, 'a = pow(1.0 - f, 2.0) * 0.35 + pow(f, 3.0) * 0.9;');
    const cores = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.16), light(ICE, 3.5, power), COUNT);
    cores.frustumCulled = false;
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5).translate(0, 0.5, 0), beam({ gain: 0.6, power }), COUNT);
    stems.frustumCulled = false;
    const pads = new THREE.InstancedMesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), beam({ gain: 0.9, power }), COUNT);
    pads.frustumCulled = false;
    const pings = new THREE.InstancedMesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), beam({ color: ICE, gain: 1.4, power }), COUNT);
    pings.frustumCulled = false;
    group.add(cores, stems, pads, pings);

    const line = new THREE.BufferGeometry();
    const lp = new Float32Array(COUNT * (TRAIL - 1) * 6);
    const la = new Float32Array(COUNT * (TRAIL - 1) * 2);
    line.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    line.setAttribute('aAge', new THREE.BufferAttribute(la, 1));
    for (let i = 0, n = 0; i < COUNT; i++) for (let k = 0; k < TRAIL - 1; k++) { la[n++] = k / TRAIL; la[n++] = (k + 1) / TRAIL; }
    const trails = new THREE.LineSegments(line, beam({ gain: 2.4, power, vertexPars: 'attribute float aAge; varying float vAge;', vertex: 'vAge = aAge;', pars: 'varying float vAge;', body: 'a = pow(1.0 - vAge, 1.5);' }));
    trails.frustumCulled = false;
    group.add(trails);

    let dark = false;
    let tick = 0;
    let bearing = 0;
    const M = new THREE.Matrix4();
    const step = (dt: number) => {
      const before = bearing;
      bearing += SWEEP * dt;
      tick += dt;
      for (const t of targets) {
        // Truth: straight legs broken by turns the filter's motion model does not include.
        t.until -= dt;
        if (t.until < 0) {
          const turning = t.turn !== 0;
          t.turn = turning ? 0 : (rnd() < 0.5 ? -1 : 1) * (0.55 + rnd() * 0.5);
          t.until = turning ? 9 + rnd() * 9 : 0.9 + rnd() * 0.9;
          t.climb = (5.2 - t.y) * 0.08 + (rnd() - 0.5) * 0.3;
        }
        const r = Math.hypot(t.x, t.z);
        const home = Math.atan2(-t.x, -t.z);
        const off = Math.atan2(Math.sin(home - t.h), Math.cos(home - t.h));
        t.h += (r > 9.6 ? clamp(off, -1, 1) * 0.42 : r < 3.4 ? -Math.sign(off) * 0.3 : t.turn) * dt;
        t.x += Math.sin(t.h) * t.v * dt;
        t.z += Math.cos(t.h) * t.v * dt;
        t.y += t.climb * dt;
        t.f.forEach((f) => f.predict(dt));
        t.seen += dt;
        const at = Math.atan2(t.x, t.z);
        const from = ((at - before) % 6.2831853 + 6.2831853) % 6.2831853;
        if (!dark && from < SWEEP * dt) {
          const s = Math.sqrt(NOISE);
          const nis = t.f[0].update(t.x + gauss() * s) + t.f[1].update(t.y + gauss() * s) + t.f[2].update(t.z + gauss() * s);
          t.nis = nis;
          t.seen = 0;
        }
        if (dark) {
          // Without detections the volume would grow without limit; keep it on the disc.
          for (const f of t.f) f.a = Math.min(f.a, 1.5);
        }
      }
      if (tick > 0.09) {
        tick = 0;
        for (const t of targets) {
          t.trail.copyWithin(3, 0, (TRAIL - 1) * 3);
          t.trail.set([t.f[0].p, t.f[1].p, t.f[2].p], 0);
        }
      }
    };
    for (let i = 0; i < 700; i++) step(1 / 60);

    const paint = () => {
      targets.forEach((t, i) => {
        const [x, y, z] = [t.f[0].p, t.f[1].p, t.f[2].p];
        const s = t.f.map((f) => 2 * Math.sqrt(f.a)) as [number, number, number];
        outer.setMatrixAt(i, M.makeScale(s[0], s[1], s[2]).setPosition(x, y, z));
        innerS.setMatrixAt(i, M.makeScale(s[0] / 2, s[1] / 2, s[2] / 2).setPosition(x, y, z));
        // 7.81 is the 95% chi-squared limit for three measured axes.
        const hot = t.nis > 7.81 ? 1 : 0;
        heat.setX(i, heat.getX(i) + (hot - heat.getX(i)) * 0.08);
        cores.setMatrixAt(i, M.makeRotationY(G.time.value).setPosition(x, y, z));
        stems.setMatrixAt(i, M.makeScale(1, Math.max(0.01, y - s[1] - FLOOR), 1).setPosition(x, FLOOR, z));
        pads.setMatrixAt(i, M.makeScale(s[0], 1, s[2]).setPosition(x, FLOOR + 0.02, z));
        const ping = Math.min(1, t.seen / 0.7);
        const size = ping < 1 ? 0.3 + ping * 1.5 : 0.0001;
        pings.setMatrixAt(i, M.makeScale(size, 1, size).setPosition(x, FLOOR + 0.03, z));
        for (let k = 0; k < TRAIL - 1; k++) {
          const o = (i * (TRAIL - 1) + k) * 6;
          lp.set(t.trail.subarray(k * 3, k * 3 + 6), o);
        }
      });
      for (const m of [outer, innerS, cores, stems, pads, pings]) m.instanceMatrix.needsUpdate = true;
      heat.needsUpdate = true;
      line.attributes.position!.needsUpdate = true;
      sweep.value = bearing % 6.2831853;
      head.rotation.y = bearing;
    };
    paint();

    return {
      exhibit: {
        group,
        movers: [head],
        update(_t, dt) {
          step(dt);
          paint();
        },
        action() {
          dark = !dark;
          return dark ? 'Restore the detections' : 'Cut the detections';
        },
      },
    };
  },
};
