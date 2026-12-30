/**
 * ContextFlow: a marble desktop with its windows adrift. One key press sends a
 * signal up from the keys and every window flies back to exactly where it was.
 */
import * as THREE from 'three';
import { beam, light, soften } from '../materials';
import { G, ICE, MONO, SANS, TEAL, canvasTexture, easeOut, random, smooth } from '../shared';
import { V, box, dais, joined, rbox, solid, strand, type ExhibitDef } from './kit';

type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;

const ink = { base: '#0a1a20', panel: '#0f262d', line: '#1f4650', dim: '#4d7f87', text: '#cfeef0', teal: '#5fe3d6', warm: '#e9a45e' };

/** Lines of code as shapes: indentation and token lengths, without pretending to be readable. */
const code: Draw = (x, w, h) => {
  const r = random(3);
  x.fillStyle = '#081418';
  x.fillRect(0, 0, w * 0.2, h);
  for (let i = 0; i < 9; i++) {
    x.fillStyle = i === 3 ? ink.teal : ink.line;
    x.fillRect(w * 0.03 + (i % 3 ? 16 : 0), 66 + i * 34, w * (0.07 + r() * 0.06), 9);
  }
  let indent = 0;
  for (let i = 0; i < 17; i++) {
    const y = 64 + i * 26;
    x.fillStyle = ink.line;
    x.fillRect(w * 0.225, y, 12, 8);
    if (i % 6 === 5) { indent = 0; continue; }
    let px = w * 0.27 + indent * 30;
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const l = 26 + r() * 92;
      x.fillStyle = [ink.text, ink.teal, ink.dim, ink.warm, ink.dim][Math.floor(r() * 5)]!;
      x.fillRect(px, y, l, 9);
      px += l + 12;
      if (px > w * 0.92) break;
    }
    indent = Math.max(0, Math.min(3, indent + (r() < 0.5 ? 1 : -1)));
  }
};
const terminal: Draw = (x, w, h) => {
  x.font = `500 ${Math.round(h * 0.056)}px ${MONO}`;
  const row = (i: number, a: string, b = '', c = ink.text) => {
    x.fillStyle = ink.teal;
    x.fillText(a, w * 0.05, h * (0.24 + i * 0.105));
    x.fillStyle = c;
    x.fillText(b, w * 0.05 + x.measureText(a).width, h * (0.24 + i * 0.105));
  };
  row(0, '> ', 'contextflow capture cli');
  row(1, '> ', 'contextflow workspace create uni');
  row(3, '> ', 'contextflow restore cli');
  x.fillStyle = ink.teal;
  x.fillRect(w * 0.05, h * 0.82, w * 0.018, h * 0.06);
};
const browser: Draw = (x, w, h) => {
  for (let i = 0; i < 4; i++) {
    x.fillStyle = i === 1 ? '#17363e' : '#0d2027';
    x.fillRect(w * (0.03 + i * 0.17), 44, w * 0.16, 28);
    x.fillStyle = i === 1 ? ink.text : ink.dim;
    x.fillRect(w * (0.045 + i * 0.17), 55, w * 0.09, 7);
  }
  x.fillStyle = '#17363e';
  x.fillRect(w * 0.03, 72, w * 0.94, 30);
  x.fillStyle = ink.dim;
  x.fillRect(w * 0.12, 84, w * 0.4, 7);
  x.fillStyle = ink.text;
  x.fillRect(w * 0.1, h * 0.32, w * 0.46, 20);
  x.fillStyle = ink.dim;
  for (let i = 0; i < 6; i++) x.fillRect(w * 0.1, h * 0.42 + i * 24, w * (0.42 - (i % 3) * 0.05), 8);
  x.fillStyle = '#17474d';
  x.fillRect(w * 0.62, h * 0.32, w * 0.28, h * 0.42);
};
const explorer: Draw = (x, w, h) => {
  for (let i = 0; i < 8; i++) {
    const y = h * 0.2 + i * h * 0.095;
    if (i === 2) { x.fillStyle = '#17363e'; x.fillRect(w * 0.04, y - 12, w * 0.92, h * 0.085); }
    x.fillStyle = i < 4 ? ink.warm : ink.dim;
    x.fillRect(w * 0.08, y - 3, 24, 16);
    x.fillStyle = i === 2 ? ink.text : ink.dim;
    x.fillRect(w * 0.08 + 38, y, w * (0.26 + ((i * 37) % 23) / 100), 9);
  }
};
const notes: Draw = (x, w, h) => {
  x.fillStyle = ink.text;
  x.fillRect(w * 0.1, h * 0.2, w * 0.5, 16);
  for (let i = 0; i < 5; i++) {
    const y = h * 0.34 + i * h * 0.11;
    x.strokeStyle = ink.teal;
    x.lineWidth = 3;
    x.strokeRect(w * 0.1, y - 5, 18, 18);
    if (i < 3) { x.fillStyle = ink.teal; x.fillRect(w * 0.1 + 5, y, 8, 8); }
    x.fillStyle = ink.dim;
    x.fillRect(w * 0.1 + 34, y, w * (0.4 + (i % 2) * 0.15), 8);
  }
};
const issues: Draw = (x, w, h) => {
  x.strokeStyle = ink.teal;
  x.lineWidth = 4;
  const cols = [0.16, 0.3, 0.44];
  cols.forEach((c, k) => { x.globalAlpha = k ? 0.6 : 1; x.beginPath(); x.moveTo(w * c, h * (0.18 + k * 0.1)); x.lineTo(w * c, h * (0.94 - k * 0.14)); x.stroke(); });
  x.globalAlpha = 1;
  for (let i = 0; i < 7; i++) {
    const c = cols[[0, 1, 0, 2, 1, 0, 0][i]!]!;
    x.fillStyle = i === 0 ? ink.warm : ink.teal;
    x.beginPath(); x.arc(w * c, h * (0.2 + i * 0.115), 9, 0, 7); x.fill();
    x.fillStyle = ink.dim;
    x.fillRect(w * 0.54, h * (0.2 + i * 0.115) - 4, w * (0.24 + (i % 3) * 0.07), 8);
  }
};

interface Pane { title: string; draw: Draw; x: number; y: number; w: number; h: number }
const PANES: Pane[] = [
  { title: 'Editor', draw: code, x: -4.9, y: 2.35, w: 12.6, h: 7.7 },
  { title: 'Terminal', draw: terminal, x: -4.9, y: -4.2, w: 12.6, h: 5.0 },
  { title: 'Browser', draw: browser, x: 6.5, y: 2.95, w: 9.8, h: 6.5 },
  { title: 'File Explorer', draw: explorer, x: 3.95, y: -3.6, w: 4.7, h: 6.2 },
  { title: 'Notes', draw: notes, x: 9.05, y: -2.2, w: 4.7, h: 3.4 },
  { title: 'Git graph', draw: issues, x: 9.05, y: -5.35, w: 4.7, h: 2.7 },
];

const CY = 11.4;
const RESTORE = 0.95;
const HOLD = 8.5;

export const contextflow: ExhibitDef = {
  framing: { pos: [8, 9.5, 42], look: [0, 9.2, 0], tall: 2.0 },
  poster: 0,
  key: [0.7, 0.8, 0.8],
  accent: [0, 12, 9],
  warm: [-12, 4, 10],
  create(c) {
    const { mats, power } = c;
    const group = new THREE.Group();
    const plate = dais(c, 15.4, 1.2);
    plate.position.z = 2;
    group.add(plate);

    // ----- the desktop: a carved frame with a socket for every window
    const frame = new THREE.Group();
    frame.position.set(0, CY, -4);
    group.add(frame);
    const W = 12.6;
    const H = 7.6;
    const marble = mats.marble({ scale: 0.06, roughness: 0.32 });
    solid([
      rbox(2.2, H * 2 + 3.6, 3, 0.12, -W - 1.1, -0.2, 0), rbox(2.2, H * 2 + 3.6, 3, 0.12, W + 1.1, -0.2, 0),
      rbox(W * 2 + 5.6, 1.7, 3.6, 0.12, 0, H + 1.0, 0), rbox(W * 2 + 4.6, 0.6, 4.2, 0.08, 0, H + 2.1, 0),
      rbox(W * 2 + 6.2, 1.9, 4.4, 0.14, 0, -H - 1.2, 0),
      ...[-1, 1].flatMap((s) => [rbox(2.9, 0.7, 3.5, 0.1, s * (W + 1.1), H - 0.2, 0), rbox(2.9, 0.7, 3.5, 0.1, s * (W + 1.1), -H + 0.1, 0)]),
      ...[-1, 1].flatMap((s) => [-0.55, 0, 0.55].map((k) => box(0.22, H * 2 - 1.6, 0.24, s * (W + 1.1) + k, 0, 1.52))),
    ], marble, frame);
    const back = solid(box(W * 2, H * 2, 0.5, 0, 0, -0.9), mats.board({ scale: 0.05, gain: 0.55, power }), frame);
    back.castShadow = false;
    solid(PANES.flatMap((p) => {
      const t = 0.09;
      return [box(p.w + 0.3, t, 0.5, p.x, p.y + p.h / 2 + 0.12, -0.5), box(p.w + 0.3, t, 0.5, p.x, p.y - p.h / 2 - 0.12, -0.5), box(t, p.h + 0.3, 0.5, p.x + p.w / 2 + 0.12, p.y, -0.5), box(t, p.h + 0.3, 0.5, p.x - p.w / 2 - 0.12, p.y, -0.5)];
    }), mats.bronze, frame);

    // ----- the windows
    const r = random(21);
    const panes = PANES.map((p, i) => {
      const g = new THREE.Group();
      frame.add(g);
      const px = 1024;
      const py = Math.round((px * p.h) / p.w);
      const k = p.w / 12.6;
      const art = canvasTexture(px, py, (x) => {
        x.fillStyle = ink.base;
        x.fillRect(0, 0, px, py);
        const s = 1 / Math.max(k, 0.42);
        x.save();
        x.scale(s, s);
        const w = px / s;
        const h = py / s;
        x.fillStyle = ink.panel;
        x.fillRect(0, 0, w, 38);
        p.draw(x, w, h);
        x.fillStyle = ink.text;
        x.font = `600 17px ${SANS}`;
        x.fillText(p.title, 16, 25);
        x.strokeStyle = ink.dim;
        x.lineWidth = 2;
        x.strokeRect(w - 62, 13, 12, 12);
        x.beginPath(); x.moveTo(w - 30, 13); x.lineTo(w - 18, 25); x.moveTo(w - 18, 13); x.lineTo(w - 30, 25); x.moveTo(w - 96, 20); x.lineTo(w - 82, 20); x.stroke();
        x.restore();
      });
      const mat = soften(new THREE.MeshStandardMaterial({ color: '#04090b', roughness: 0.12, metalness: 0.1, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.9 }));
      const face = solid(new THREE.PlaneGeometry(p.w, p.h).translate(0, 0, 0.13), mat, g);
      face.receiveShadow = false;
      solid(rbox(p.w + 0.12, p.h + 0.12, 0.22, 0.08), mats.steel, g);
      const flash = { value: 0 };
      const rim = new THREE.Mesh(new THREE.PlaneGeometry(p.w + 1.6, p.h + 1.6).translate(0, 0, 0.16), beam({
        color: ICE, gain: 1, power: flash, uniforms: { uHalf: { value: new THREE.Vector2(p.w / 2, p.h / 2) } }, pars: 'uniform vec2 uHalf;',
        body: 'vec2 q = abs(vP.xy) - uHalf; float d = max(q.x, q.y); a = exp(-abs(d) * 7.0) * 1.6;',
      }));
      g.add(rim);
      // Where it drifts: a place of its own in front of the frame.
      const angle = (i / PANES.length) * Math.PI * 2 + 0.5;
      const away = {
        p: V(Math.cos(angle) * (11 + r() * 3), Math.sin(angle) * 6.2 + 0.5, 5 + r() * 6.5),
        e: new THREE.Euler((r() - 0.5) * 0.9, (r() - 0.5) * 1.5, (r() - 0.5) * 0.7),
        s: r() * 6,
      };
      return { g, p, mat, flash, away, delay: i * 0.075 };
    });

    // ----- three marble keys: the real shortcut
    const keys = new THREE.Group();
    keys.position.set(0, 1.2, 9.6);
    keys.rotation.x = 0.16;
    group.add(keys);
    solid(rbox(15.6, 0.7, 5.6, 0.2, 0, 0.35, 0), mats.dark, keys);
    const caps = ['Ctrl', 'Alt', 'W'].map((label, i) => {
      const w = i === 2 ? 4.2 : 4.9;
      const g = new THREE.Group();
      g.position.set([-4.95, 0.35, 5.3][i]!, 0, 0);
      const cap = new THREE.CylinderGeometry(1, 1.13, 1.5, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
      cap.scale((w / 2) * Math.SQRT2 * 0.86, 1, 2.15 * Math.SQRT2 * 0.86);
      cap.computeVertexNormals();
      solid(cap.translate(0, 1.45, 0), marble, g);
      const art = canvasTexture(256, 256, (x) => {
        x.clearRect(0, 0, 256, 256);
        x.fillStyle = '#fff';
        x.font = `600 ${i === 2 ? 150 : 92}px ${SANS}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(label, 128, 134);
      });
      const glow = { value: 0.4 };
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.3).rotateX(-Math.PI / 2).translate(0, 2.225, 0), new THREE.MeshStandardMaterial({ color: '#0c2a30', map: art, transparent: true, roughness: 0.4, emissive: new THREE.Color(TEAL), emissiveMap: art, emissiveIntensity: 0.6 }));
      g.add(mark);
      const under = new THREE.Mesh(box(w + 0.1, 0.1, 4.3, 0, 0.74, 0), light(TEAL, 3, glow));
      g.add(under);
      keys.add(g);
      return { g, glow, mat: mark.material as THREE.MeshStandardMaterial };
    });

    // ----- the signal from the keys to each socket
    const run = { value: -1 };
    const wires = new THREE.Mesh(joined(PANES.map((p, i) => {
      const x0 = (i - 2.5) * 1.2;
      const ex = p.x * 0.96;
      return strand([V(x0, 1.3, 6.8), V(x0, 1.28, 1), V(ex, 1.28, -0.6), V(ex, 3.0, -1.55), V(ex, CY + p.y - p.h / 2, -3.5)], 0.06, i, 0, 1, 40, 5);
    })), beam({
      gain: 1.4, power, uniforms: { uRun: run }, vertexPars: 'attribute float aT; varying float vT;', vertex: 'vT = aT;', pars: 'varying float vT; uniform float uRun;',
      body: 'float d = uRun - vT; a = 0.22 + (d > 0.0 ? exp(-d * 5.0) * 5.0 : 0.0);',
    }));
    group.add(wires);

    let pressed = -100;
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion();
    const pos = V();
    return {
      exhibit: {
        group,
        movers: [...caps, ...panes].map((m) => m.g),
        update(t, dt) {
          const now = G.time.value;
          if (t < 0.05 && dt > 0) pressed = now + 1.9; // first press comes by itself, once the scatter has been seen
          const since = now - pressed;
          if (since > HOLD + 7) pressed = now + 0.6;
          const down = since > -0.12 && since < 0.22 ? 1 : 0;
          caps.forEach((k, i) => {
            k.g.position.y += ((down ? -0.42 : 0) - k.g.position.y) * Math.min(1, dt * 26);
            k.glow.value += ((down ? 3 : 0.45 + 0.2 * Math.sin(now * 2 + i)) - k.glow.value) * Math.min(1, dt * 12);
            k.mat.emissiveIntensity = 0.5 + k.glow.value * 0.5;
          });
          run.value = since < 0 ? -1 : since / 0.42;
          panes.forEach(({ g, p, mat, flash, away, delay }, i) => {
            const back = easeOut((since - 0.3 - delay) / RESTORE);
            const drift = smooth(since, HOLD + delay * 3, HOLD + 3.4 + delay * 3);
            const home = since < 0 ? 0 : back * (1 - drift);
            const bob = Math.sin(now * 0.5 + away.s);
            pos.set(away.p.x, away.p.y + bob * 0.35, away.p.z + Math.sin(now * 0.33 + away.s * 2) * 0.4);
            g.position.set(p.x, p.y, -0.25).lerp(pos, 1 - home);
            q0.setFromEuler(away.e);
            g.quaternion.slerpQuaternions(q0, q1.identity(), home);
            const hit = since - 0.3 - delay - RESTORE * 0.55;
            flash.value = hit > 0 && hit < 2 ? Math.exp(-hit * 3.4) * 1.5 : 0;
            mat.emissiveIntensity = 0.42 + home * 0.62 + (i === 0 ? 0.05 : 0);
          });
        },
        action() {
          pressed = G.time.value;
        },
      },
    };
  },
};
