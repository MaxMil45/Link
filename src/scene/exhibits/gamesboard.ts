/**
 * GamesBoard: a table that builds its own board, deals its own cards and takes
 * moves from the phones around it. The deal follows the project's word game:
 * 25 cards, nine for the starting team, eight for the other, seven neutral, one blackout.
 */
import * as THREE from 'three';
import { beam, light, soften } from '../materials';
import { BRONZE, ICE, SANS, TEAL, canvasTexture, easeOut, random, smooth } from '../shared';
import { V, box, dais, joined, put, rbox, solid, strand, turned, type ExhibitDef } from './kit';

const WORDS = ['Lantern', 'Compass', 'Velvet', 'Bridge', 'Falcon', 'Glacier', 'Marble', 'Orchard', 'Phoenix', 'Signal', 'Pillar', 'Rocket', 'Summit', 'Beacon', 'Dagger', 'Shadow', 'Voyage', 'Anchor', 'Castle', 'Harbour', 'Crown', 'Ferry', 'Coral', 'Mirror', 'Island'];
type Side = 'a' | 'b' | 'n' | 'x';
const HEX: Record<Side, string> = { a: '#e08a44', b: '#35b8ae', n: '#8d8a80', x: '#07090a' };
const TOP = 6.32;
const CW = 2.06;
const CH = 1.42;
const slot = (i: number) => V(((i % 5) - 2) * (CW + 0.24), TOP + 0.2, (Math.floor(i / 5) - 2) * (CH + 0.24) + 0.55);
const DECK = V(5.2, TOP + 0.3, -4.95);
const PERIOD = 24;
const TURN = 0.95;

const PHONES: { x: number; z: number; ry: number }[] = [
  { x: -10.6, z: 5.6, ry: 0.72 }, { x: 10.6, z: 5.6, ry: -0.72 }, { x: -11.4, z: -3.2, ry: 1.1 }, { x: 11.4, z: -3.2, ry: -1.1 },
];

export const gamesboard: ExhibitDef = {
  framing: { pos: [-5, 25, 36], look: [0, 8.2, -2], tall: 2.0 },
  poster: 13,
  key: [-0.45, 1, 0.55],
  accent: [0, 13, -3],
  warm: [9, 9, 8],
  create(c) {
    const { mats, power } = c;
    const group = new THREE.Group();
    group.add(dais(c, 15.6, 1.2));
    const marble = mats.marble({ scale: 0.1, roughness: 0.3 });

    // ----- the table
    solid(turned([[5.2, 1.2], [5.2, 1.7], [4.5, 1.95], [3.0, 2.5], [2.3, 3.6], [2.5, 4.6], [3.9, 5.2], [4.4, 5.5], [0, 5.5]], 72), marble, group);
    solid(rbox(15.2, 0.75, 13, 0.22, 0, 5.75, 0), marble, group);
    solid([box(14.6, 0.1, 0.12, 0, 6.14, 6.0), box(14.6, 0.1, 0.12, 0, 6.14, -6.0), box(0.12, 0.1, 12, 7.24, 6.14, 0), box(0.12, 0.1, 12, -7.24, 6.14, 0)], mats.bronze, group);
    const well = solid(box(14.2, 0.06, 11.7, 0, 6.13, 0), mats.board({ scale: 0.07, gain: 0.5, power }), group);
    well.castShadow = false;

    // ----- the board: four leaves that rise and close into one
    const leafMat = mats.marble({ dark: true, scale: 0.1, roughness: 0.2 });
    const leaves = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {
      const g = new THREE.Group();
      solid(box(6.7, 0.16, 5.35, (sx! * 6.7) / 2, 0, (sz! * 5.35) / 2), leafMat, g);
      solid([box(6.7, 0.24, 0.16, (sx! * 6.7) / 2, 0.02, sz! * 5.3), box(0.16, 0.24, 5.35, sx! * 6.65, 0.02, (sz! * 5.35) / 2)], mats.bronze, g);
      group.add(g);
      return { g, sx: sx!, sz: sz! };
    });

    // ----- cards
    const rnd = random(9);
    const deal = (): Side[] => {
      const d: Side[] = [...'a'.repeat(9), ...'b'.repeat(8), ...'n'.repeat(7), 'x'] as Side[];
      for (let i = d.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [d[i], d[j]] = [d[j]!, d[i]!];
      }
      return d;
    };
    let sides = deal();
    let order: number[] = [];
    const plan = () => {
      // Alternate teams; each guess finds one of that team's cards.
      const a = sides.flatMap((s, i) => (s === 'a' ? [i] : []));
      const b = sides.flatMap((s, i) => (s === 'b' ? [i] : []));
      const n = sides.flatMap((s, i) => (s === 'n' ? [i] : []));
      order = [a[0]!, a[1]!, b[0]!, n[0]!, a[2]!, b[1]!, b[2]!, a[3]!, a[4]!, b[3]!];
    };
    plan();
    const bodies = new THREE.InstancedMesh(rbox(CW, 0.09, CH, 0.04), new THREE.MeshStandardMaterial({ color: '#cfd3cf', roughness: 0.5 }), 25);
    const backs = new THREE.InstancedMesh(new THREE.PlaneGeometry(CW - 0.14, CH - 0.14).rotateX(Math.PI / 2).translate(0, -0.05, 0), new THREE.MeshBasicMaterial({ color: '#c4c4c4' }), 25);
    bodies.castShadow = bodies.receiveShadow = true;
    bodies.frustumCulled = backs.frustumCulled = false;
    group.add(bodies, backs);
    const atlas = canvasTexture(1280, 840, (x) => {
      WORDS.forEach((w, i) => {
        const cx = (i % 5) * 256;
        const cy = Math.floor(i / 5) * 168;
        x.fillStyle = '#e9e9e2';
        x.fillRect(cx, cy, 256, 168);
        x.strokeStyle = '#b87a43';
        x.lineWidth = 3;
        x.strokeRect(cx + 14, cy + 14, 228, 140);
        x.fillStyle = '#10272d';
        x.font = `700 42px ${SANS}`;
        x.textAlign = 'center';
        x.fillText(w.toUpperCase(), cx + 128, cy + 97);
      });
    });
    const faceMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.55 });
    const faces = WORDS.map((_, i) => {
      const g = new THREE.PlaneGeometry(CW - 0.1, CH - 0.1).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
      const uv = g.attributes.uv!;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 5) + uv.getX(k)) / 5, (4 - Math.floor(i / 5) + uv.getY(k)) / 5);
      const m = new THREE.Mesh(g, faceMat);
      m.matrixAutoUpdate = false;
      m.receiveShadow = true;
      group.add(m);
      return m;
    });
    const tint = () => {
      sides.forEach((s, i) => backs.setColorAt(i, new THREE.Color(HEX[s])));
      backs.instanceColor!.needsUpdate = true;
    };
    tint();

    // ----- pieces: a turned marker for each team, one per card found
    const pawnShape = turned([[0.42, 0], [0.42, 0.14], [0.3, 0.24], [0.17, 0.72], [0.27, 0.8], [0.12, 0.88], [0.27, 1.08], [0.2, 1.3], [0, 1.38]], 24);
    const pawnsA = new THREE.InstancedMesh(pawnShape, mats.bronze, 9);
    const pawnsB = new THREE.InstancedMesh(pawnShape, mats.steel, 8);
    for (const p of [pawnsA, pawnsB]) {
      p.castShadow = true;
      p.frustumCulled = false;
      group.add(p);
    }

    // ----- the TV mirrors the table, as the real app does
    const tv = new THREE.Group();
    tv.position.set(0, 13.6, -11.6);
    tv.scale.setScalar(0.88);
    tv.rotation.x = 0.05;
    group.add(tv);
    solid(rbox(20.6, 11.8, 0.7, 0.2), mats.dark, tv);
    solid([box(0.9, 7.6, 0.8, -4, -9.4, -0.2), box(0.9, 7.6, 0.8, 4, -9.4, -0.2)], mats.steel, tv);
    solid(rbox(13, 0.6, 4, 0.12, 0, -13.1, 0), marble, tv);
    // Its back is what the other exhibits see: the board that drives it.
    solid(box(18.4, 9.6, 0.1, 0, 0, -0.38), mats.board({ scale: 0.06, gain: 1.6, power }), tv).castShadow = false;
    const screen = document.createElement('canvas');
    screen.width = 800;
    screen.height = 450;
    const sx = screen.getContext('2d')!;
    const view = new THREE.CanvasTexture(screen);
    view.colorSpace = THREE.SRGBColorSpace;
    const showScreen = (dealt: number, open: Set<number>) => {
      sx.fillStyle = '#061417';
      sx.fillRect(0, 0, 800, 450);
      sx.strokeStyle = '#1f6a69';
      sx.lineWidth = 3;
      sx.strokeRect(26, 22, 748, 406);
      WORDS.forEach((w, i) => {
        if (i >= dealt) return;
        const x = 48 + (i % 5) * 143;
        const y = 44 + Math.floor(i / 5) * 75;
        const up = open.has(i);
        sx.fillStyle = up ? HEX[sides[i]!] : '#d9d2c4';
        sx.fillRect(x, y, 132, 64);
        sx.fillStyle = up ? '#04100f' : '#10272d';
        sx.font = `700 19px ${SANS}`;
        sx.textAlign = 'center';
        sx.fillText(w.toUpperCase(), x + 66, y + 39);
      });
      view.needsUpdate = true;
    };
    tv.add(new THREE.Mesh(new THREE.PlaneGeometry(19.8, 11).translate(0, 0, 0.36), soften(new THREE.MeshStandardMaterial({ color: '#030607', roughness: 0.15, emissive: '#ffffff', emissiveMap: view, emissiveIntensity: 0.62 }))));

    // ----- phones, each on its own stand
    const flashes = PHONES.map(() => ({ value: 0 }));
    const heads = PHONES.map((p, i) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.ry * 0.62;
      group.add(g);
      solid(turned([[1.3, 1.2], [1.3, 1.6], [0.85, 1.8], [0.5, 2.3], [0.5, 4.1], [0.9, 4.35], [0, 4.35]], 40), marble, g);
      const body = new THREE.Group();
      body.position.y = 7.0;
      body.rotation.x = -0.2;
      g.add(body);
      solid(rbox(2.9, 5.7, 0.32, 0.15, 0, 0, 0, 4), mats.steel, body);
      const giver = i % 2 === 0;
      const art = canvasTexture(256, 512, (x) => {
        x.fillStyle = '#061417';
        x.fillRect(0, 0, 256, 512);
        const team = i % 4 < 2 ? HEX.a : HEX.b;
        x.fillStyle = team;
        x.fillRect(0, 0, 256, 54);
        x.fillStyle = '#04100f';
        x.font = `700 25px ${SANS}`;
        x.fillText(giver ? 'Clue-giver' : 'Your guess', 18, 36);
        if (giver) {
          sides.forEach((s, k) => {
            x.fillStyle = HEX[s];
            x.fillRect(20 + (k % 5) * 44, 88 + Math.floor(k / 5) * 44, 38, 38);
          });
          x.strokeStyle = team;
          x.lineWidth = 3;
          x.strokeRect(20, 336, 214, 52);
          x.fillStyle = team;
          x.fillRect(20, 410, 214, 58);
        } else {
          for (let k = 0; k < 10; k++) {
            x.fillStyle = k === 3 ? team : '#d9d2c4';
            x.fillRect(20 + (k % 2) * 110, 84 + Math.floor(k / 2) * 72, 102, 58);
            x.fillStyle = '#10272d';
            x.font = `700 17px ${SANS}`;
            x.fillText(WORDS[k]!, 29 + (k % 2) * 110, 119 + Math.floor(k / 2) * 72);
          }
        }
      });
      const m = soften(new THREE.MeshStandardMaterial({ color: '#030607', roughness: 0.12, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.8 }));
      body.add(new THREE.Mesh(new THREE.PlaneGeometry(2.62, 5.36).translate(0, 0, 0.17), m));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.05, 6, 48).rotateX(Math.PI / 2).translate(0, 4.4, 0), light(i % 4 < 2 ? BRONZE : TEAL, 3, flashes[i]!));
      g.add(ring);
      return { body, m };
    });
    const runs = { value: PHONES.map(() => -1) };
    const arcs = new THREE.Mesh(joined(PHONES.map((p, i) => {
      const a = V(p.x, 10.2, p.z);
      const b = V(p.x * 0.3, TOP + 0.4, p.z * 0.25);
      return strand([a, V(p.x * 0.8, 12.4, p.z * 0.8), V(p.x * 0.5, 11, p.z * 0.5), b], 0.05, i, 0, 1, 36);
    })), beam({
      gain: 1.3, power, uniforms: { uRuns: runs }, vertexPars: 'attribute float aT, aLine; varying float vT, vL;', vertex: 'vT = aT; vL = aLine;', pars: 'varying float vT, vL; uniform float uRuns[4];',
      body: `float run = -1.0; for (int i = 0; i < 4; i++) if (i == int(vL + 0.5)) run = uRuns[i];
        float d = run - vT; a = 0.07 + (d > 0.0 && run < 2.0 ? exp(-d * 7.0) * 5.0 : 0.0); tint = vL < 1.5 ? vec3(1.0, 0.5, 0.18) : uColor;`,
    }));
    group.add(arcs);
    const target = new THREE.Mesh(new THREE.PlaneGeometry(CW + 1.4, CH + 1.4).rotateX(-Math.PI / 2), beam({
      color: ICE, gain: 1, body: `vec2 q = abs(vP.xz) - vec2(${CW / 2}, ${CH / 2}); a = exp(-abs(max(q.x, q.y)) * 9.0);`,
    }));
    group.add(target);

    const pos = V();
    const quat = new THREE.Quaternion();
    const eul = new THREE.Euler();
    const mat = new THREE.Matrix4();
    const one = V(1, 1, 1);
    const size = V();
    let offset = 0;
    let last = 0;
    let round = 0;
    let shown = '';
    return {
      exhibit: {
        group,
        update(t) {
          last = t;
          const q = (t + offset) % PERIOD;
          const n = Math.floor((t + offset) / PERIOD);
          if (n !== round) {
            round = n;
            sides = deal();
            plan();
            tint();
          }
          const fold = smooth(q, PERIOD - 2.2, PERIOD - 0.4);
          leaves.forEach(({ g, sx: a, sz: b }, i) => {
            const u = easeOut((q - 0.2 - i * 0.22) / 1.3) * (1 - fold);
            g.position.set(a * (1 - u) * 2.6, TOP - 0.55 + Math.min(1, u * 1.6) * 0.62, b * (1 - u) * 1.8);
            g.rotation.z = a * (1 - u) * 0.9;
          });
          const start = 8.2;
          const turnNo = Math.floor((q - start) / TURN);
          const open = new Set<number>();
          let dealt = 0;
          for (let i = 0; i < 25; i++) {
            const at = 2.0 + i * 0.15;
            const u = easeOut((q - at) / 0.8) * (1 - smooth(q, PERIOD - 3 + i * 0.03, PERIOD - 2.2 + i * 0.03));
            if (q > at + 0.5) dealt = i + 1;
            const k = order.indexOf(i);
            const flip = k < 0 ? 0 : smooth(q, start + k * TURN + 0.55, start + k * TURN + 0.95);
            if (flip > 0.5) open.add(i);
            pos.copy(DECK).lerp(slot(i), u);
            pos.y += Math.sin(u * Math.PI) * 2.2 + Math.sin(flip * Math.PI) * 1.1;
            quat.setFromEuler(eul.set(flip * Math.PI * (1 - (u < 1 && q > PERIOD - 4 ? 1 - u : 0)), (1 - u) * 1.4, 0));
            mat.compose(pos, quat, size.copy(one).multiplyScalar(q < 1.6 || q > PERIOD - 1.6 ? 0.0001 : 1));
            bodies.setMatrixAt(i, mat);
            backs.setMatrixAt(i, mat);
            faces[i]!.matrix.copy(mat);
            faces[i]!.matrixWorldNeedsUpdate = true;
          }
          bodies.instanceMatrix.needsUpdate = backs.instanceMatrix.needsUpdate = true;
          for (const [inst, sgn, count] of [[pawnsA, -1, 9], [pawnsB, 1, 8]] as const) {
            for (let i = 0; i < count; i++) {
              const u = easeOut((q - 6.1 - i * 0.1) / 0.6) * (1 - fold);
              const h = i % 5;
              put(inst, i, sgn * 6.2, TOP + 0.12 + (1 - u) * 3, 4.3 - (h + Math.floor(i / 5) * 5) * 0.82, 0, 0, 0, Math.max(0.0001, u));
            }
            inst.instanceMatrix.needsUpdate = true;
          }
          // One phone at a time sends its guess to the table.
          runs.value.fill(-1);
          flashes.forEach((f) => (f.value = 0.35));
          const live = turnNo >= 0 && turnNo < order.length && q < PERIOD - 3.2;
          target.visible = live;
          if (live) {
            const i = order[turnNo]!;
            const local = q - start - turnNo * TURN;
            const who = sides[i] === 'b' ? 2 + (turnNo % 2) : turnNo % 2;
            runs.value[who] = local / 0.5;
            flashes[who]!.value = 0.4 + Math.exp(-local * 4) * 2;
            target.position.copy(slot(i)).setY(TOP + 0.16);
            (target.material as THREE.ShaderMaterial).uniforms.uGain!.value = smooth(local, 0.35, 0.5) * (1 - smooth(local, 0.8, 0.95)) * 1.6;
          }
          heads.forEach(({ body, m }, i) => {
            const active = runs.value[i]! >= 0 && runs.value[i]! < 1.2;
            m.emissiveIntensity += ((active ? 1.25 : 0.7) - m.emissiveIntensity) * 0.15;
            body.position.y = 7.0 + Math.sin(t * 0.7 + i * 1.7) * 0.05;
          });
          const key = `${dealt}/${open.size}/${round}`;
          if (key !== shown) {
            shown = key;
            showScreen(q > PERIOD - 2.6 ? 0 : dealt, open);
          }
        },
        action() {
          offset += PERIOD - ((last + offset) % PERIOD);
        },
      },
    };
  },
};
