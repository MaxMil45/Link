/**
 * Whydunit: forty packages in a sealed case, one of which sends a secret away. The
 * search is the project's own recording: each step switches on the packages that
 * experiment used, and the collector lights only if that run sent something to it.
 */
import * as THREE from 'three';
import recording from '../../assets/scene/whydunit-recording.json';
import { beam, light } from '../materials';
import { BRONZE, ICE, MONO, SANS, TEAL, canvasTexture, clamp, easeOut, lerp, smooth } from '../shared';
import { V, box, cyl, dais, joined, put, rbox, solid, strand, turned, type ExhibitDef } from './kit';

const NAMES = recording.packages.map((p) => p.replace('@demo/', ''));
const N = NAMES.length;
const COLS = 8;
const ROWS = N / COLS;

// ----- the search. It ran both as a build server and as a normal computer; runs of one stage
// that used the same packages are told as one step.
interface Step { stage: string; on: Set<number>; seen: number; runs: number }
const STEPS: Step[] = [];
for (const s of recording.steps) {
  const same = STEPS.find((p) => p.stage === s.stage && p.on.size === s.on.length && s.on.every((n) => p.on.has(n)));
  if (same) {
    same.seen += s.seen;
    same.runs += s.runs;
  } else STEPS.push({ stage: s.stage, on: new Set(s.on), seen: s.seen, runs: s.runs });
}
/** The one package that was enough on its own. */
const CULPRIT = [...STEPS.find((s) => s.on.size === 1 && s.seen > 0)!.on][0]!;

const FIRST = 2.2;
const EACH = 1.45;
const SOLVED = FIRST + (STEPS.length - 1) * EACH;
const PERIOD = SOLVED + 7;

// ----- where things stand
const SIZE = 1.8;
const BODY = 1.3;
const LID = 0.36;
const SUNK = 1.32;
const X = (n: number) => ((n % COLS) - (COLS - 1) / 2) * 2.6;
const row = (n: number) => ROWS - 1 - Math.floor(n / COLS);
const Y = (n: number) => 2.6 + row(n) * 1.6;
const Z = (n: number) => 4.3 - row(n) * 2.3;
const EAR = V(0, 14.1, -0.6);
const CASE = { w: 23, d: 12.6, y: 1.5, top: 16.6 };

export const whydunit: ExhibitDef = {
  framing: { pos: [10, 10.5, 43], look: [0, 8.2, 0], tall: 2.1 },
  poster: 1.6,
  key: [-0.55, 0.9, 0.85],
  accent: [-8, 12, 9],
  warm: [9, 5, 10],
  create(c) {
    const { mats, power } = c;
    const group = new THREE.Group();
    group.add(dais(c, 15.6, 1.2));

    // ----- the case: stepped black marble under bronze-framed glass
    solid(Array.from({ length: ROWS }, (_, r) => {
      const h = 2.6 + r * 1.6 - 1.2;
      return box(21.6, h, 2.3, 0, 1.2 + h / 2, 4.3 - r * 2.3);
    }), mats.marble({ dark: true, scale: 0.08, roughness: 0.3 }), group);
    solid(Array.from({ length: ROWS }, (_, r) => box(21.7, 0.07, 0.07, 0, 2.6 + r * 1.6, 5.46 - r * 2.3)), mats.bronze, group);
    const { w, d, y, top } = CASE;
    const h = top - y;
    solid(rbox(w + 0.7, 0.34, d + 0.7, 0.08, 0, 1.34, -0.3), mats.marble({ scale: 0.1 }), group);
    const frame: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) frame.push(box(0.16, h, 0.16, (s * w) / 2, y + h / 2, (e * d) / 2 - 0.3));
      frame.push(box(w + 0.16, 0.16, 0.16, 0, top, (s * d) / 2 - 0.3), box(0.16, 0.16, d, (s * w) / 2, top, -0.3));
    }
    frame.push(box(0.12, 0.12, d, 0, top, -0.3));
    solid(frame, mats.bronze, group);
    const glass = beam({ color: ICE, gain: 0.05, power, body: 'float s = fract((vP.x + vP.y * 0.7 - vP.z) * 0.045 + 0.2); a = 0.25 + smoothstep(0.42, 0.5, s) * smoothstep(0.62, 0.54, s) * 0.8;' });
    const panes = new THREE.Mesh(box(w, h, d, 0, y + h / 2, -0.3), glass);
    panes.renderOrder = 3;
    group.add(panes);

    // ----- crates: a body, a lid that opens while its install script runs, and the light inside
    const instanced = (g: THREE.BufferGeometry, m: THREE.Material, shadow = false) => {
      const mesh = new THREE.InstancedMesh(g, m, N);
      mesh.castShadow = mesh.receiveShadow = shadow;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    const stone = mats.marble({ scale: 0.16, roughness: 0.38 });
    const bodies = instanced(rbox(SIZE, BODY, SIZE, 0.07, 0, BODY / 2, 0), stone, true);
    const lids = instanced(rbox(SIZE + 0.1, LID, SIZE + 0.1, 0.07, 0, LID / 2, 0), stone, true);
    const bands = instanced(box(SIZE + 0.05, 0.1, SIZE + 0.05, 0, 0.2, 0), mats.bronze);
    const state = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
    const inside = box(SIZE - 0.16, 0.9, SIZE - 0.16, 0, BODY + 0.32, 0);
    inside.setAttribute('aState', state);
    const glow = instanced(inside, beam({
      gain: 1, power, side: THREE.FrontSide, vertexPars: 'attribute vec2 aState; varying vec2 vState;', vertex: 'vState = aState;', pars: 'varying vec2 vState;',
      body: `tint = mix(vec3(0.1, 0.78, 0.74), vec3(1.0, 0.42, 0.12), vState.y); float up = clamp((vP.y - ${(BODY - 0.13).toFixed(2)}) / 0.9, 0.0, 1.0);
        a = vState.x * (pow(1.0 - up, 2.0) * 2.4);`,
    }));

    const names = canvasTexture(1280, 1024, (x) => {
      x.fillStyle = '#fff';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `640 58px ${SANS}`;
      NAMES.forEach((name, n) => x.fillText(name, (n % 5) * 256 + 128, Math.floor(n / 5) * 128 + 64, 240));
    });
    const face = new THREE.PlaneGeometry(1.66, 0.83).translate(0, 0.77, SIZE / 2 + 0.012);
    face.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(NAMES.flatMap((_, n) => [(n % 5) / 5, 1 - (Math.floor(n / 5) + 1) / 8])), 2));
    const ink = new THREE.MeshStandardMaterial({ map: names, color: '#12191b', transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 });
    ink.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 aCell;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vMapUv * vec2(0.2, 0.125) + aCell;');
    };
    ink.customProgramCacheKey = () => 'crate-name';
    const labels = instanced(face, ink);
    const movers = [bodies, lids, bands, glow, labels];

    // ----- a line from every crate to the one address a package could send to
    const on = { value: new Float32Array(N) };
    const front = { value: 0 };
    const caught = { value: 0 };
    const lines = new THREE.Mesh(joined(NAMES.map((_, n) => {
      const [x, z] = [X(n), Z(n)];
      const from = Y(n) + BODY;
      return strand([V(x, from, z), V(x, from + 1.3, z), V(x * 0.72, lerp(from, EAR.y, 0.68), lerp(z, EAR.z, 0.42)), V(x * 0.16, EAR.y - 1.25, EAR.z + 0.25), V(EAR.x, EAR.y - 0.5, EAR.z)], 0.026, n, 0, 1, 28);
    })), beam({
      gain: 1, power, uniforms: { uOn: on, uFront: front, uCaught: caught },
      vertexPars: `attribute float aT, aLine; varying float vT, vOn; uniform float uOn[${N}];`, vertex: 'vT = aT; vOn = uOn[int(aLine + 0.5)];',
      pars: 'varying float vT, vOn; uniform float uFront, uCaught;',
      body: `if (vOn < 0.01) discard;
        float d = uFront - vT; float back = smoothstep(0.0, 0.12, uCaught * 1.2 - (1.0 - vT));
        tint = mix(tint, vec3(1.0, 0.42, 0.12), back);
        a = vOn * (0.1 + (d > 0.0 ? 0.3 + exp(-d * 9.0) * 3.0 * step(uFront, 1.4) : 0.0) + back * 1.1);`,
    }));
    lines.frustumCulled = false;
    group.add(lines);

    // ----- the collector, hung from the roof of the case
    const ear = new THREE.Group();
    ear.position.copy(EAR);
    group.add(ear);
    solid([cyl(0.07, 0.07, top - EAR.y - 1.2, 0, (top - EAR.y + 1.2) / 2, 0, 10), new THREE.TorusGeometry(1.25, 0.11, 12, 64), new THREE.TorusGeometry(0.86, 0.05, 8, 48)], mats.bronze, ear);
    solid(turned([[0, -0.1], [0.5, -0.1], [0.6, 0], [0.5, 0.1], [0, 0.1]], 40).rotateX(Math.PI / 2), mats.dark, ear);
    const alarm = { value: 0 };
    const eyeColour = TEAL.clone();
    ear.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 18), light(eyeColour, 1, alarm)));
    const halo = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48).translate(0, 0, -0.1), beam({ color: eyeColour, gain: 0.16, power: alarm, body: 'float r = length(vP.xy) / 3.4; a = pow(max(0.0, 1.0 - r), 2.2) + exp(-pow((r - 0.68) * 26.0, 2.0)) * 0.35;' }));
    ear.add(halo);

    // The stolen secret, carried up the line again and again once the culprit is known.
    const path = new THREE.CatmullRomCurve3([V(X(CULPRIT), Y(CULPRIT) + 2.6, Z(CULPRIT)), V(X(CULPRIT) * 0.72, lerp(Y(CULPRIT) + BODY, EAR.y, 0.68), lerp(Z(CULPRIT), EAR.z, 0.42)), V(X(CULPRIT) * 0.16, EAR.y - 1.25, EAR.z + 0.25), EAR]);
    const secret = new THREE.Mesh(joined([new THREE.TorusGeometry(0.2, 0.06, 8, 24).toNonIndexed(), box(0.08, 0.5, 0.08, 0, -0.44, 0).toNonIndexed(), box(0.2, 0.08, 0.08, 0.1, -0.62, 0).toNonIndexed(), box(0.15, 0.08, 0.08, 0.08, -0.46, 0).toNonIndexed()]), light(BRONZE, 4, power));
    group.add(secret);

    // ----- the readout: what is switched on, and what came of it
    const sign = canvasTexture(2048, 192, () => {});
    const pen = (sign.image as HTMLCanvasElement).getContext('2d')!;
    let written = -1;
    const write = (k: number, known: boolean) => {
      const page = k * 2 + Number(known);
      if (page === written) return;
      written = page;
      const done = k >= STEPS.length;
      const s = STEPS[Math.min(k, STEPS.length - 1)]!;
      const [cold, hot] = ['#6fe3dc', '#ffa04d'];
      pen.clearRect(0, 0, 2048, 192);
      pen.textBaseline = 'middle';
      pen.font = `600 82px ${MONO}`;
      pen.textAlign = 'left';
      pen.fillStyle = done ? hot : cold;
      pen.fillText(done ? `@demo/${NAMES[CULPRIT]}` : `${s.on.size} of ${N} on`, 56, 84);
      pen.textAlign = 'right';
      pen.fillStyle = done || s.seen ? hot : cold;
      if (known) pen.fillText(done ? 'PROVEN' : s.seen ? 'Secret sent' : 'Nothing sent', 1992, 84);
      STEPS.forEach((q, i) => {
        const told = i < k || (i === k && known);
        pen.globalAlpha = told ? 1 : 0.18;
        pen.fillStyle = q.seen && told ? hot : cold;
        pen.fillRect(56 + (i * 1936) / STEPS.length, 160, 1936 / STEPS.length - 16, 10);
      });
      pen.globalAlpha = 1;
      sign.needsUpdate = true;
    };
    const desk = new THREE.Group();
    desk.position.set(0, 1.95, 9);
    desk.rotation.x = -0.42;
    group.add(desk);
    solid(rbox(17.4, 1.85, 0.3, 0.07), mats.gloss, desk);
    solid([box(17.5, 0.08, 0.36, 0, -0.95, 0), box(17.5, 0.08, 0.36, 0, 0.95, 0)], mats.bronze, desk);
    solid([-6, 6].map((x) => box(1.4, 0.8, 0.9, x, 1.5, 8.05)), mats.marble({ scale: 0.14 }), group);
    desk.add(new THREE.Mesh(new THREE.PlaneGeometry(16.8, 1.575).translate(0, 0, 0.17), beam({ gain: 1.5, power, uniforms: { uArt: { value: sign } }, pars: 'uniform sampler2D uArt;', body: 'vec4 s = texture2D(uArt, vUv); tint = s.rgb; a = s.a;' })));

    let offset = 0;
    let last = 0;
    return {
      exhibit: {
        group,
        update(t) {
          last = t;
          const q = (t + offset) % PERIOD;
          const solved = q >= SOLVED;
          const k = solved ? STEPS.length : q < FIRST ? 0 : 1 + Math.floor((q - FIRST) / EACH);
          const u = solved ? q - SOLVED : k === 0 ? q - (FIRST - EACH) : (q - FIRST) % EACH;
          const step = STEPS[k];
          const before = STEPS[k - 1];
          const leave = solved ? 1 - smooth(u, 6.3, 6.9) : 1;

          front.value = solved ? 2 : clamp((u - 0.4) / 0.4, 0, 2);
          caught.value = solved ? smooth(u, 0.3, 1) * leave : step!.seen ? smooth(u, 0.78, 1.12) : 0;
          // The result is written only once the run has finished.
          write(k, solved || u > 0.8);

          for (let n = 0; n < N; n++) {
            const was = before?.on.has(n) ? 1 : 0;
            const is = solved ? (n === CULPRIT ? 1 : 0) : step!.on.has(n) ? 1 : 0;
            const late = (n % COLS) * 0.02;
            const up = lerp(was, is, k === 0 ? easeOut((q - late * 3) / 0.9) : smooth(u, late, 0.34 + late)) * leave;
            const star = solved && n === CULPRIT ? smooth(u, 0.35, 1.5) * leave : 0;
            const open = up * (0.1 + 0.12 * smooth(front.value, 0, 0.2)) + star * 0.75;
            on.value[n] = up;
            state.setXY(n, up * (0.35 + 0.65 * Math.min(1, front.value)) + star * 0.8, up * caught.value);
            const [x, z] = [X(n), Z(n) + star * 0.5];
            const y = Y(n) - SUNK * (1 - up) + star * 1.2;
            const turn = Math.sin(u * 0.9) * 0.22 * star;
            for (const m of [bodies, bands, glow, labels]) put(m, n, x, y, z, 0, turn, 0);
            put(lids, n, x, y + BODY + open, z, star * -0.16, turn, 0);
          }
          for (const m of movers) m.instanceMatrix.needsUpdate = true;
          state.needsUpdate = true;

          eyeColour.copy(TEAL).lerp(BRONZE, caught.value);
          alarm.value = power.value * (0.5 + caught.value * (solved ? 3 + Math.sin(u * 5) * 0.6 : 3.4));
          const trip = solved ? (u - 1.2) / 1.5 : -1;
          secret.visible = trip > 0 && u < 6.2;
          if (secret.visible) {
            const e = smooth(trip % 1);
            path.getPoint(e, secret.position);
            secret.rotation.y = Math.sin(u * 2.4) * 0.7;
            secret.scale.setScalar(1.5 * smooth(trip % 1, 0, 0.12) * (1 - smooth(trip % 1, 0.9, 1)) + 0.001);
          }
        },
        action() {
          offset += PERIOD - ((last + offset) % PERIOD);
        },
      },
    };
  },
};
