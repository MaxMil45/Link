/**
 * Ownership Engine: a rack of stone filings. A line of light reads each one, its
 * facts lift out, and they settle on a timeline where links join what belongs together.
 */
import * as THREE from 'three';
import { beam, light } from '../materials';
import { BRONZE, ICE, SANS, TEAL, canvasTexture, easeOut, smooth } from '../shared';
import { V, box, dais, joined, merge, put, rbox, solid, strand, type ExhibitDef } from './kit';

/** Form types the engine reads, from its README. */
const FORMS = ['FORM 4', 'SCHEDULE 13D', 'FORM 144', 'FORM 13F', 'SCHEDULE 13G', 'FORM N-PORT', 'FORM 3'];
const N = FORMS.length;
const GAP = 3.75;
const X = (i: number) => (i - (N - 1) / 2) * GAP;
const SLAB = { w: 3.1, h: 6.4, d: 0.62 };
const PERIOD = 17;
const RAIL = 11.6;

/** Fact k of filing i: where it sits on the slab, and its place on the timeline above. */
const FACTS = Array.from({ length: N }, (_, i) => [0, 1, 2].map((k) => {
  const row = [1.35, 0.05, -1.25][k]!;
  const lane = [[2, 4, 1], [3, 1, 4], [1, 3, 2], [4, 2, 1], [2, 4, 3], [3, 1, 2], [4, 2, 1]][i]![k]!;
  return { i, k, row, x: X(i) * 1.02 + (k - 1) * 1.18 + (lane - 2.5) * 0.12, y: RAIL + 0.8 + lane * 1.55, lane };
}));
/** Links between facts on neighbouring filings that share a lane: the same person or company, seen again. */
const LINKS: [number, number][] = [];
{
  const flat = FACTS.flat().sort((a, b) => a.x - b.x);
  const seen = new Map<number, (typeof flat)[number]>();
  for (const f of flat) {
    const p = seen.get(f.lane);
    if (p) LINKS.push([p.i * 3 + p.k, f.i * 3 + f.k]);
    seen.set(f.lane, f);
  }
  LINKS.push([1, 5], [7, 11], [9, 13], [14, 16], [4, 6], [17, 19]);
}

export const ownership: ExhibitDef = {
  framing: { pos: [27, 9.5, 37], look: [0, 9.6, 0], tall: 1.95 },
  poster: 8,
  key: [-0.6, 0.85, 0.9],
  accent: [0, 13, 7],
  warm: [12, 4, 8],
  create(c) {
    const { mats, power } = c;
    const group = new THREE.Group();
    const plate = dais(c, 15.6, 1.2);
    group.add(plate);
    const stone = mats.marble({ scale: 0.12, roughness: 0.38 });

    // ----- rack and slabs
    const y0 = 2.1;
    solid([rbox(N * GAP + 2.4, 0.9, 4.4, 0.12, 0, 1.65, 0), ...FORMS.map((_, i) => box(0.5, 0.5, 4.0, X(i) + GAP / 2, 2.2, 0)), box(0.5, 0.5, 4.0, X(0) - GAP / 2, 2.2, 0)], mats.marble({ dark: true, scale: 0.09 }), group);
    solid([box(N * GAP + 2.5, 0.12, 0.12, 0, 2.05, 2.22), box(N * GAP + 2.5, 0.12, 0.12, 0, 2.05, -2.22)], mats.bronze, group);
    const scan = { value: -20 };
    const lean = -0.13;
    const slabs = new THREE.Group();
    slabs.position.set(0, y0, 0);
    slabs.rotation.x = lean;
    group.add(slabs);
    solid(FORMS.map((_, i) => rbox(SLAB.w, SLAB.h, SLAB.d, 0.09, X(i), SLAB.h / 2, 0)), stone, slabs);
    // All the engraving on one sheet, so the rack is drawn in one go.
    const art = canvasTexture(512 * N, 1056, (x) => {
      FORMS.forEach((name, i) => {
        x.setTransform(1, 0, 0, 1, i * 512, 0);
        x.fillStyle = '#fff';
        x.font = `640 ${name.length > 9 ? 52 : 70}px ${SANS}`;
        x.fillText(name, 44, 128);
        x.fillRect(44, 160, 424, 5);
        // Ruled entry lines, with the three facts the engine will lift marked by a box.
        for (let k = 0; k < 13; k++) {
          x.globalAlpha = 0.55;
          x.fillRect(44, 800 + k * 17, 150 + ((k * 73 + i * 41) % 240), 4);
        }
        x.globalAlpha = 1;
        [252, 432, 612].forEach((y, k) => {
          x.lineWidth = 4;
          x.strokeRect(44, y, 424, 132);
          x.fillRect(66, y + 28, 120 + ((i * 53 + k * 31) % 90), 9);
          x.fillRect(66, y + 62, 260 + ((i * 29 + k * 67) % 110), 16);
          x.fillRect(66, y + 98, 70 + ((i * 17 + k * 47) % 130), 7);
        });
      });
    });
    const sheets = merge(FORMS.map((_, i) => {
      const g = new THREE.PlaneGeometry(SLAB.w, SLAB.h).translate(X(i), SLAB.h / 2, SLAB.d / 2 + 0.012);
      const uv = g.attributes.uv!;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / N);
      return g;
    }));
    const face = new THREE.Mesh(sheets, new THREE.MeshStandardMaterial({ map: art, color: '#12191b', transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }));
    face.receiveShadow = true;
    slabs.add(face);
    // The same engraving, relit in teal as the scan passes and left faintly on.
    const lit = new THREE.Mesh(face.geometry.clone().translate(0, 0, 0.01), beam({
      color: TEAL, gain: 1, power, uniforms: { uArt: { value: art }, uScan: scan }, pars: 'uniform sampler2D uArt; uniform float uScan;',
      body: 'float m = texture2D(uArt, vUv).a; float d = uScan - vP.x; a = m * (d > 0.0 ? 0.9 + exp(-d * 1.4) * 2.6 : 0.0) + exp(-d * d * 24.0) * 1.1;',
    }));
    slabs.add(lit);

    // ----- the scanner: a bronze gantry that carries the line of light
    const gantry = new THREE.Group();
    group.add(gantry);
    solid([box(0.28, 7.9, 0.28, 0, 5.1, 2.6), box(0.28, 7.9, 0.28, 0, 5.1, -2.6), box(0.4, 0.4, 5.5, 0, 9.1, 0), box(0.9, 0.5, 0.7, 0, 1.55, 2.6), box(0.9, 0.5, 0.7, 0, 1.55, -2.6)], mats.steel, gantry);
    gantry.add(new THREE.Mesh(box(0.12, 6.9, 0.12, 0, 5.3, 2.42), light(ICE, 4, power)));
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7.4).rotateY(Math.PI / 2).translate(0, 5.3, 0.2), beam({ color: ICE, gain: 0.5, power, body: 'a = smoothstep(-2.2, 2.4, vP.z) * smoothstep(3.7, 3.0, abs(vP.y - 5.3));' }));
    gantry.add(sheet);
    solid([box(N * GAP + 3.6, 0.16, 0.3, 0, 1.3, 2.6), box(N * GAP + 3.6, 0.16, 0.3, 0, 1.3, -2.6)], mats.bronze, group);

    // ----- the timeline
    const L = N * GAP + 1.5;
    solid([box(L, 0.16, 0.16, 0, RAIL, 0), ...[-1, 1].map((s) => box(0.36, RAIL - 1.2, 0.36, (s * L) / 2, RAIL / 2 + 0.6, -1.2)), ...[-1, 1].map((s) => box(0.36, 0.36, 1.5, (s * L) / 2, RAIL, -0.6))], mats.bronze, group);
    const ticks: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 48; i++) ticks.push(box(0.04, i % 4 ? 0.3 : 0.62, 0.05, -L / 2 + (i / 48) * L, RAIL - (i % 4 ? 0.22 : 0.38), 0.05));
    group.add(new THREE.Mesh(joined(ticks), light(TEAL, 0.9, power)));

    // ----- facts: thin glass tablets with a bronze spine
    const flat = FACTS.flat();
    const tablets = new THREE.InstancedMesh(rbox(2.55, 0.8, 0.1, 0.05), new THREE.MeshStandardMaterial({ color: '#0a2126', roughness: 0.1, metalness: 0.2, envMapIntensity: 2, emissive: new THREE.Color(0.02, 0.2, 0.2) }), flat.length);
    const spines = new THREE.InstancedMesh(box(0.09, 0.8, 0.14, -1.27, 0, 0), light(BRONZE, 1.6, power), flat.length);
    const text = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 0.66).translate(0.05, 0, 0.07), beam({
      color: ICE, gain: 1, power,
      body: 'vec2 u = vUv; float l1 = step(0.68, u.y) * step(u.y, 0.78) * step(u.x, 0.45); float l2 = step(0.36, u.y) * step(u.y, 0.54) * step(u.x, 0.86); float l3 = step(0.14, u.y) * step(u.y, 0.22) * step(u.x, 0.3); a = l1 * 0.5 + l2 * 1.1 + l3 * 0.5;',
    }), flat.length);
    for (const m of [tablets, spines, text]) {
      m.frustumCulled = false;
      group.add(m);
    }

    // ----- links and the drop line from each fact to its date
    const parts: THREE.BufferGeometry[] = [];
    LINKS.forEach(([a, b]) => {
      const p = flat[a]!;
      const q = flat[b]!;
      const start = Math.max(p.i, q.i);
      const from = V(p.x + 0.6, p.y, 0);
      const to = V(q.x - 0.6, q.y, 0);
      const bend = p.lane === q.lane ? 0.5 : 0;
      parts.push(strand([from, V((from.x * 2 + to.x) / 3, from.y + bend, 0.35), V((from.x + to.x * 2) / 3, to.y + bend, 0.35), to], p.lane === q.lane ? 0.05 : 0.032, p.lane === q.lane ? 1 : 0, start, start + 1, 20));
    });
    flat.forEach((f) => parts.push(strand([V(f.x, f.y - 0.4, 0), V(f.x, RAIL, 0)], 0.022, 0, f.i, f.i + 0.6)));
    const graph = new THREE.Mesh(joined(parts), beam({
      gain: 1, power, uniforms: { uScan: scan, uFade: { value: 1 } },
      vertexPars: 'attribute float aT, aLine; varying float vT, vL;', vertex: 'vT = aT; vL = aLine;', pars: 'varying float vT, vL; uniform float uScan, uFade;',
      body: `float grow = (uScan + ${(X(N - 1) + 0).toFixed(2)}) / ${GAP.toFixed(2)} - 0.62; float d = grow - vT; if (d < 0.0) discard;
        a = uFade * (0.4 + vL * 0.35 + exp(-d * 5.0) * 3.0 + pow(fract(vP.x * 0.06 - uTime * 0.25), 18.0) * 1.6);`,
    }));
    graph.frustumCulled = false;
    group.add(graph);

    let offset = 0;
    let last = 0;
    return {
      exhibit: {
        group,
        movers: [gantry],
        update(t) {
          last = t;
          const q = (t + offset) % PERIOD;
          const x = q < 14.5 ? X(0) - 3 + smooth(q, 0.3, 8) * (X(N - 1) - X(0) + 6) : X(0) - 3 + (1 - smooth(q, 14.6, 16.8)) * (X(N - 1) - X(0) + 6);
          gantry.position.x = x;
          scan.value = q < 14.5 ? x : X(0) - 3;
          const fade = 1 - smooth(q, 13.6, 14.4);
          (graph.material as THREE.ShaderMaterial).uniforms.uFade!.value = fade;
          if (q >= 14.4) scan.value = -30;
          flat.forEach((f, n) => {
            const hit = (x - X(f.i)) / 2.6 - f.k * 0.16;
            const up = q < 13.6 ? easeOut(hit / 1.6) : easeOut((14.8 - q) / 1.2) * 1;
            const out = Math.sin(Math.min(1, up) * Math.PI);
            const sy = y0 + SLAB.h / 2 + f.row;
            const sz = SLAB.d / 2 + 0.05 - (sy - y0) * Math.sin(-lean) * 1;
            const px = X(f.i) + (f.x - X(f.i)) * up;
            const py = sy + (f.y - sy) * up;
            const pz = sz * (1 - up) + out * 2.4;
            const s = up <= 0 ? 0.0001 : 1 - 0.56 * smooth(up, 0.3, 1);
            put(tablets, n, px, py, pz, lean * (1 - up), 0, 0, s);
            put(spines, n, px, py, pz, lean * (1 - up), 0, 0, s);
            put(text, n, px, py, pz, lean * (1 - up), 0, 0, s);
          });
          for (const m of [tablets, spines, text]) m.instanceMatrix.needsUpdate = true;
        },
        action() {
          offset += PERIOD - ((last + offset) % PERIOD);
        },
      },
    };
  },
};
