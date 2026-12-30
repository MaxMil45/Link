/**
 * KnightForge: a marble knight, half stone and half wireframe, over a board where
 * a search tree grows and collapses to the best line. The lines are real output
 * from the Stockfish 19 build the project ships, at depth 20.
 */
import * as THREE from 'three';
import lines from '../../assets/scene/stockfish-lines.json';
import { beam, light } from '../materials';
import { BRONZE, ICE, TEAL, easeOut, smooth } from '../shared';
import { V, box, dais, joined, marker, merge, put, solid, strand, turned, type ExhibitDef } from './kit';

const T = 2.5;
const ZC = 7.4;
const TOP = 1.62;
const sq = (s: string) => V((s.charCodeAt(0) - 97 - 3.5) * T, TOP, ZC - (Number(s[1]) - 1 - 3.5) * T);
const POSITIONS = Object.values(lines);
const PERIOD = 17;

function gear(teeth: number, r: number, depth: number) {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = i % 4 === 0 || i % 4 === 3 ? r : r * (1 - 1.9 / teeth);
    if (i) s.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    else s.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  const holes = teeth > 14 ? 5 : 3;
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.2, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 14 });
  return g.translate(0, 0, -depth / 2).rotateY(Math.PI / 2); // turns about x
}

const PIECES: Record<string, [number, number][]> = {
  p: [[0.72, 0], [0.72, 0.22], [0.5, 0.36], [0.28, 1.0], [0.46, 1.1], [0.2, 1.2], [0.4, 1.45], [0.36, 1.72], [0.18, 1.88], [0, 1.92]],
  r: [[0.8, 0], [0.8, 0.26], [0.55, 0.42], [0.44, 1.5], [0.66, 1.62], [0.66, 2.1], [0.44, 2.1], [0.44, 1.9], [0, 1.9]],
  b: [[0.8, 0], [0.8, 0.26], [0.5, 0.42], [0.3, 1.5], [0.5, 1.62], [0.26, 1.74], [0.46, 2.1], [0.3, 2.5], [0.1, 2.66], [0.13, 2.78], [0, 2.86]],
  q: [[0.86, 0], [0.86, 0.28], [0.54, 0.46], [0.34, 1.9], [0.56, 2.02], [0.36, 2.14], [0.62, 2.8], [0.42, 2.74], [0.2, 2.9], [0.16, 3.1], [0, 3.16]],
  k: [[0.86, 0], [0.86, 0.28], [0.56, 0.46], [0.38, 2.0], [0.6, 2.12], [0.4, 2.24], [0.56, 2.9], [0.3, 3.02], [0.1, 3.06], [0.1, 3.5], [0, 3.5]],
};

export const knightforge: ExhibitDef = {
  framing: { pos: [-11, 16.5, 47], look: [0.5, 9.4, 0], tall: 1.62 },
  poster: 5.6,
  key: [-0.75, 0.9, 0.7],
  accent: [9, 10, -2],
  warm: [-8, 5, 4],
  create(c) {
    const { mats, assets, power } = c;
    const group = new THREE.Group();

    // ----- the giant knight
    const knight = new THREE.Group();
    knight.position.set(1.5, 0, -12.4);
    knight.scale.setScalar(1.24);
    knight.rotation.y = -0.62;
    group.add(knight);
    const foot = solid(turned([[7.2, 0], [7.2, 1.0], [6.7, 1.3], [6.7, 1.7], [5.6, 2.3], [5.0, 3.2], [5.3, 3.7], [5.3, 4.1], [4.6, 4.5], [0, 4.5]], 96), mats.marble({ scale: 0.07, roughness: 0.3 }), knight);
    foot.name = 'foot';
    for (const [r, y] of [[6.75, 1.5], [5.32, 3.9]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 120).rotateX(Math.PI / 2).translate(0, y, 0), light(TEAL, 2, power));
      knight.add(ring);
    }
    const S = 19;
    const head = new THREE.Group();
    head.scale.setScalar(S);
    head.position.set(0, 4.5 - 0.335 * S, -0.09 * S);
    knight.add(head);
    const skin = mats.marble({ normalMap: assets.knightNormal, ao: true, scale: 1.4, roughness: 0.36 });
    const surfaces: Record<string, THREE.Material> = {
      skin,
      inner: mats.marble({ ao: true, scale: 2, roughness: 0.6, color: '#7f8c8d' }),
      cut: mats.marble({ ao: true, scale: 1.8, roughness: 0.18 }),
      ghost: beam({ color: TEAL, gain: 0.16, power, side: THREE.FrontSide, body: 'float f = clamp(1.0 - abs(dot(normalize(vN + 1e-5), normalize(vV))), 0.0, 1.0); a = 0.08 + pow(f, 2.5) * 1.6;' }),
    };
    const reveal = { value: 1 };
    const wire = beam({
      color: ICE, gain: 0.85, power, uniforms: { uReveal: reveal },
      pars: 'uniform float uReveal;',
      body: 'float s = 0.34 + (vP.y - 0.335) / 0.665; float sweep = exp(-pow((fract(uTime * 0.09) * 1.5 - 0.1 - (vP.y - 0.3)) * 16.0, 2.0)); a = 0.24 + sweep * 1.5; tint = mix(vec3(0.1, 0.6, 0.6), uColor, sweep);',
    });
    for (const p of assets.knight) {
      if (p.material === 'wire') {
        p.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.geometry.attributes.position!.count * 3).fill(0.577), 3));
        p.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.geometry.attributes.position!.count * 2), 2));
        head.add(new THREE.LineSegments(p.geometry, wire));
        continue;
      }
      if (!p.geometry.attributes.uv) p.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.geometry.attributes.position!.count * 2), 2));
      const m = new THREE.Mesh(p.geometry, surfaces[p.material]);
      m.castShadow = m.receiveShadow = p.material !== 'ghost';
      head.add(m);
    }
    // The mechanism: one gear train, every ratio true to its tooth count.
    const train: { m: THREE.Mesh; speed: number }[] = [];
    const module_ = 0.0058 * S;
    const place = (teeth: number, y: number, z: number, x: number, speed: number, mat: THREE.Material) => {
      const m = solid(gear(teeth, (teeth * module_) / 2, 0.34), mat, knight);
      m.position.set(x, y, z);
      train.push({ m, speed });
      return (teeth * module_) / 2;
    };
    const at = (y: number, z: number): [number, number] => [4.5 + (y - 0.335) * S, (z - 0.09) * S];
    const axle = new THREE.CylinderGeometry(0.16, 0.16, 1.3, 12).rotateZ(Math.PI / 2).translate(0.4, 0, 0);
    const steps: [number, number, number, THREE.Material][] = [
      [26, 0.44, 0.085, mats.bronze], [14, 0, 0, mats.steel], [22, 0, 0, mats.bronze], [12, 0, 0, mats.steel], [20, 0, 0, mats.bronze], [11, 0, 0, mats.steel], [15, 0, 0, mats.bronze],
    ];
    const angles = [0, 1.95, 1.5, 1.1, 0.5, -0.15, -0.55];
    let [gy, gz] = at(0.43, 0.06);
    let speed = 0.5;
    let prev = 0;
    steps.forEach(([teeth, , , mat], i) => {
      const r = (teeth * module_) / 2;
      if (i) {
        const d = prev + r * 0.96;
        gy += Math.sin(angles[i]!) * d;
        gz += Math.cos(angles[i]!) * d;
        speed *= -steps[i - 1]![0] / teeth;
      }
      place(teeth, gy, gz, i % 2 ? 0.75 : 0.62, speed, mat);
      solid(axle.clone(), mats.dark, knight).position.set(0, gy, gz);
      prev = r;
    });

    // ----- the board
    const plate = dais(c, 15.2, 1.2);
    plate.position.z = ZC - 6;
    group.add(plate);
    const pale: THREE.BufferGeometry[] = [];
    const deep: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
      ((f + r) % 2 ? pale : deep).push(box(T - 0.05, 0.3, T - 0.05, (f - 3.5) * T, TOP - 0.15, ZC - (r - 3.5) * T));
    }
    solid(pale, mats.marble({ scale: 0.08, roughness: 0.2 }), group);
    solid(deep, mats.marble({ dark: true, scale: 0.1, roughness: 0.14 }), group);
    const e = 4 * T + 0.25;
    solid([box(e * 2 + 0.5, 0.42, 0.5, 0, TOP - 0.2, ZC + e), box(e * 2 + 0.5, 0.42, 0.5, 0, TOP - 0.2, ZC - e), box(0.5, 0.42, e * 2, e, TOP - 0.2, ZC), box(0.5, 0.42, e * 2, -e, TOP - 0.2, ZC)], mats.bronze, group);

    // ----- pieces: one instanced mesh per kind, tinted by side
    const men = new Map<string, THREE.InstancedMesh>();
    const stone = mats.marble({ scale: 0.3, roughness: 0.3 });
    const mane = assets.horse.clone().translate(0, -0.335, -0.09).scale(3.1, 3.1, 3.1).translate(0, 0.5, 0);
    mane.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mane.attributes.position!.count * 2), 2));
    const horse = merge([mane, turned([[0.84, 0], [0.84, 0.28], [0.62, 0.5], [0, 0.5]], 20)]);
    for (const k of 'prbqkn') {
      const g = k === 'n' ? horse : turned(PIECES[k]!, 20);
      const m = new THREE.InstancedMesh(g, stone, 16);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      men.set(k, m);
      group.add(m);
    }

    // ----- the tree
    const uni = {
      uGrow: { value: 0 }, uDrop: { value: 0 }, uKeep: { value: new Array<number>(6).fill(1) }, uBest: { value: 0 },
    };
    const treeMat = beam({
      gain: 1, power, color: TEAL, uniforms: uni,
      vertexPars: 'attribute float aT, aLine; varying float vT, vL; uniform float uDrop; uniform float uKeep[6];',
      vertex: `vT = aT; vL = aLine; int li = int(aLine + 0.5); float keep = 1.0; for (int i = 0; i < 6; i++) if (i == li) keep = uKeep[i];
        float drop = li == 0 ? uDrop : (1.0 - keep) * 0.55; p.y = mix(p.y, ${(TOP + 0.12).toFixed(2)}, drop);`,
      pars: 'varying float vT, vL; uniform float uGrow, uBest; uniform float uKeep[6];',
      body: `int li = int(vL + 0.5); float keep = 1.0; for (int i = 0; i < 6; i++) if (i == li) keep = uKeep[i];
        if (vT > uGrow) discard;
        float head = exp(-(uGrow - vT) * 5.0); float run = pow(fract(vT * 0.5 - uTime * 0.6), 10.0);
        float best = vL < 0.5 ? uBest : 0.0;
        a = keep * (0.42 + head * 1.6 + run * 0.7) * mix(1.0, 2.6, best); tint = mix(uColor, vec3(1.0, 0.62, 0.28), best);`,
    });
    const tree = new THREE.Mesh(new THREE.BufferGeometry(), treeMat);
    tree.frustumCulled = false;
    group.add(tree);
    const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(T * 0.96, T * 0.96).rotateX(-Math.PI / 2), beam({ color: BRONZE, gain: 1, body: 'vec2 q = abs(vP.xz) / 1.2; float m = max(q.x, q.y); a = smoothstep(0.82, 0.98, m) * 0.9 + 0.12;' }), 4);
    marks.frustumCulled = false;
    group.add(marks);

    let index = 0;
    let offset = 0;
    interface Man { kind: string; white: boolean; from: string; at: THREE.Vector3; path: { t: number; to: THREE.Vector3 }[]; gone: number }
    let army: Man[] = [];
    let best: string[] = [];

    const setUp = () => {
      const pos = POSITIONS[index]!;
      best = pos.lines[0]!.uci;
      army = [];
      pos.fen.split(' ')[0]!.split('/').forEach((row, r) => {
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) f += Number(ch);
          else {
            const from = String.fromCharCode(97 + f++) + (8 - r);
            army.push({ kind: ch.toLowerCase(), white: ch !== ch.toLowerCase(), from, at: sq(from), path: [], gone: 1e6 });
          }
        }
      });
      const now = new Map(army.map((m) => [m.from, m]));
      best.forEach((mv, i) => {
        const from = mv.slice(0, 2);
        const to = mv.slice(2, 4);
        const m = now.get(from);
        if (!m) return;
        const taken = now.get(to);
        if (taken) taken.gone = i;
        now.delete(from);
        now.set(to, m);
        m.path.push({ t: i, to: sq(to) });
      });
      const parts: THREE.BufferGeometry[] = [];
      const root = V(0, TOP + 0.12, ZC - 4 * T);
      pos.lines.forEach((l, li) => {
        const first = sq(l.uci[0]!.slice(0, 2)).setY(TOP + 0.12);
        parts.push(strand([root, first], 0.022, li, 0, 0.6));
        let from = first;
        l.uci.forEach((mv, k) => {
          const to = sq(mv.slice(2, 4)).setY(TOP + 2.6 + (k + 1) * 1.05);
          to.x += (li - 2.5) * 0.16;
          const mid = from.clone().lerp(to, 0.5);
          mid.y = Math.max(from.y, to.y) + 0.5;
          parts.push(strand([from, mid, to], li === 0 ? 0.06 : 0.028, li, 0.6 + k, 1.6 + k, 18));
          parts.push(marker(new THREE.OctahedronGeometry(li === 0 ? 0.26 : 0.17).translate(to.x, to.y, to.z), li, 1.6 + k));
          from = to;
        });
      });
      tree.geometry.dispose();
      tree.geometry = joined(parts);
    };
    setUp();

    const dead = new THREE.Color(0.075, 0.085, 0.09);
    const alive = new THREE.Color(1, 1, 1);
    const drawMen = (play: number, back: number) => {
      const count: Record<string, number> = {};
      for (const m of army) {
        const inst = men.get(m.kind)!;
        const i = (count[m.kind] = (count[m.kind] ?? 0) + 1) - 1;
        const p = sq(m.from);
        let lift = 0;
        for (const s of m.path) {
          const u = smooth(play, s.t, s.t + 0.8);
          p.lerp(s.to, u);
          lift = Math.max(lift, Math.sin(u * Math.PI) * (m.kind === 'n' ? 2 : 0.5));
        }
        const gone = smooth(play, m.gone + 0.45, m.gone + 0.75) * (1 - back);
        if (back > 0) p.lerp(sq(m.from), back);
        put(inst, i, p.x, TOP + lift, p.z, 0, m.kind === 'n' ? (m.white ? Math.PI : 0) : 0, 0, Math.max(0.0001, (1 - gone) * 0.92));
        inst.setColorAt(i, m.white ? alive : dead);
      }
      men.forEach((inst, k) => {
        inst.count = count[k] ?? 0;
        inst.instanceMatrix.needsUpdate = true;
        inst.instanceColor!.needsUpdate = true;
      });
    };

    let played = 0;
    let last = 0;
    return {
      exhibit: {
        group,
        movers: train.map((g) => g.m),
        update(t, dt) {
          last = t;
          train.forEach(({ m, speed: v }) => (m.rotation.x += v * dt * 0.8));
          const q = (t + offset) % PERIOD;
          const turn = Math.floor((t + offset) / PERIOD);
          if (turn !== played) {
            played = turn;
            index = (index + 1) % POSITIONS.length;
            setUp();
          }
          uni.uGrow.value = q < 0.6 ? 0 : 0.01 + 5.7 * smooth(q, 0.6, 5.6);
          for (let i = 1; i < 6; i++) uni.uKeep.value[i] = 1 - smooth(q, 6.1 + (5 - i) * 0.28, 6.9 + (5 - i) * 0.28);
          uni.uKeep.value[0] = 1 - smooth(q, 15.2, 16);
          uni.uBest.value = smooth(q, 6.8, 7.8);
          uni.uDrop.value = easeOut((q - 8.2) / 1.3);
          drawMen((q - 9.6) / 1.05, smooth(q, 15.6, 16.8));
          best.slice(0, 1).forEach((mv, i) => {
            const show = smooth(q, 8.8, 9.4) * (1 - smooth(q, 15, 15.6));
            const a = sq(mv.slice(0, 2));
            const b = sq(mv.slice(2, 4));
            put(marks, i * 2, a.x, TOP + 0.03, a.z, 0, 0, 0, Math.max(show, 0.0001));
            put(marks, i * 2 + 1, b.x, TOP + 0.03, b.z, 0, 0, 0, Math.max(show, 0.0001));
          });
          marks.count = 2;
          marks.instanceMatrix.needsUpdate = true;
        },
        action() {
          // Jump to the start of the next position's search.
          offset += PERIOD - ((last + offset) % PERIOD) + 0.4;
        },
      },
    };
  },
};
