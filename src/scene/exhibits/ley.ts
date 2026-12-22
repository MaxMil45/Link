/**
 * Project Ley: a London terrace that fails along its stress lines and then rewinds.
 * The collapse is a recorded rigid-body simulation (tools/assets/collapse.mjs), so
 * the rewind is the same physics played backwards.
 */
import * as THREE from 'three';
import { beam, light } from '../materials';
import { BRONZE, G, TEAL, clamp, smooth } from '../shared';
import { box, cyl, dais, rbox, solid, turned, type ExhibitDef } from './kit';

const STRESS = 3.4;
const HOLD = 1.6;
const REWIND = 3.8;
const WHOLE = 3.2;

export const ley: ExhibitDef = {
  framing: { pos: [9, 9.5, 43], look: [0, 8.2, 0], tall: 1.7 },
  poster: 0,
  key: [0.75, 0.75, 0.75],
  accent: [-8, 11, 10],
  warm: [6, 4, 9],
  create(c) {
    const { mats, power, assets } = c;
    const group = new THREE.Group();
    group.add(dais(c, 15.6, 1.2));
    const { collapse } = assets;
    const FALL = (collapse.frames - 1) / collapse.fps;

    // The recording as a texture: per chunk, its rest centre, then offset and rotation per frame.
    const { frames, chunks, range, centres, data } = collapse;
    const tex = new Float32Array((frames + 1) * chunks * 2 * 4);
    centres.forEach((p, i) => tex.set([p[0]!, p[1]!, p[2]!, 1], i * 8));
    for (let f = 0; f < frames; f++) for (let i = 0; i < chunks; i++) {
      const s = (f * chunks + i) * 7;
      const d = ((f + 1) * chunks + i) * 8;
      for (let k = 0; k < 3; k++) tex[d + k] = (data[s + k]! / 32767) * range;
      for (let k = 0; k < 4; k++) tex[d + 4 + k] = data[s + 3 + k]! / 32767;
    }
    const path = new THREE.DataTexture(tex, chunks * 2, frames + 1, THREE.RGBAFormat, THREE.FloatType);
    path.needsUpdate = true;
    const frame = { value: 0 };
    const reach = { value: 0 };
    const back = { value: 0 };
    const uniforms = { uPath: { value: path }, uFrame: frame };
    const pars = /* glsl */ `
      attribute float _chunk; uniform sampler2D uPath; uniform float uFrame;
      vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      vec4 chunkAt(int k) {
        int f = int(uFrame); int c = int(_chunk + 0.5) * 2 + k; int top = ${frames};
        vec4 a = texelFetch(uPath, ivec2(c, min(f + 1, top)), 0), b = texelFetch(uPath, ivec2(c, min(f + 2, top)), 0);
        if (k == 1 && dot(a, b) < 0.0) b = -b;
        vec4 m = mix(a, b, fract(uFrame)); return k == 1 ? normalize(m) : m;
      }
      vec3 chunkMove(vec3 p) { vec3 c = texelFetch(uPath, ivec2(int(_chunk + 0.5) * 2, 0), 0).xyz; return qrot(chunkAt(1), p - c) + c + chunkAt(0).xyz; }`;
    const vertex = { pars, uniforms, normal: 'objectNormal = qrot(chunkAt(1), objectNormal);', body: 'transformed = chunkMove(transformed);' };

    const terrace = new THREE.Group();
    terrace.position.set(0, 1.45, 1.4);
    terrace.scale.setScalar(1.22);
    group.add(terrace);

    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = chunkMove(transformed);');
    };
    const move = (m: THREE.MeshStandardMaterial) => {
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uniforms);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`)
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = qrot(chunkAt(1), objectNormal);')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = chunkMove(transformed);');
      };
      m.customProgramCacheKey = () => 'chunk';
      return m;
    };
    const window_ = move(new THREE.MeshStandardMaterial({ color: '#0a1114', roughness: 0.08, metalness: 0.2, emissive: new THREE.Color(1, 0.52, 0.2), emissiveIntensity: 1, envMapIntensity: 2 }));
    const surfaces: Record<string, THREE.Material> = {
      stone: mats.marble({ ao: true, scale: 0.11, roughness: 0.45, vertex }),
      break: mats.marble({ ao: true, scale: 0.2, roughness: 0.7, color: '#c9c2b6', vertex }),
      metal: move(new THREE.MeshStandardMaterial({ color: '#10191c', roughness: 0.4, metalness: 0.6 })),
      glass: window_,
    };
    for (const p of assets.terrace) {
      if (p.material === 'stress') {
        const n = p.geometry.attributes.position!.count;
        p.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        p.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        const [ox, oy, oz] = [-2.81, 1.6, 0];
        const lines = new THREE.LineSegments(p.geometry, beam({
          power, gain: 1, color: BRONZE, uniforms: { ...uniforms, uReach: reach, uBack: back },
          vertexPars: pars, vertex: 'p = chunkMove(p); p.z += 0.012;',
          pars: 'uniform float uReach, uBack;',
          body: `float d = distance(vP, vec3(${ox.toFixed(2)}, ${oy.toFixed(2)}, ${oz.toFixed(2)})); float e = uReach - d; if (e < 0.0) discard;
            float load = exp(-d * 0.16); a = (0.35 + load * 1.5 + exp(-e * 1.6) * 3.5) * (0.85 + 0.15 * sin(uTime * 9.0 + d * 3.0));
            tint = mix(mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.7, 0.36), load), vec3(0.16, 0.95, 0.9), uBack);`,
        }));
        lines.frustumCulled = false;
        terrace.add(lines);
        continue;
      }
      const m = new THREE.Mesh(p.geometry, surfaces[p.material]);
      m.castShadow = p.material !== 'glass';
      m.receiveShadow = true;
      m.customDepthMaterial = depth;
      m.frustumCulled = false;
      terrace.add(m);
    }

    // The back of the terrace is only ever seen whole, from across the disc: turn a copy of the
    // front's windows round and set them into it.
    const rear = new THREE.Group();
    terrace.add(rear);
    const part = (name: string) => assets.terrace.find((p) => p.material === name)!.geometry;
    const wall = new THREE.Box3().setFromBufferAttribute(part('stone').attributes.position as THREE.BufferAttribute);
    const pane = new THREE.Box3().setFromBufferAttribute(part('glass').attributes.position as THREE.BufferAttribute);
    for (const [name, m] of [['glass', light(new THREE.Color(1, 0.55, 0.24), 0.75, power)], ['metal', mats.dark]] as const) {
      const g = part(name).clone().rotateY(Math.PI).translate(0, 0, wall.min.z + pane.max.z - 0.04);
      rear.add(new THREE.Mesh(g, m));
    }

    // The path each stone took, shown while it travels back along it.
    const seg: number[] = [];
    const time: number[] = [];
    centres.forEach((p, i) => {
      for (let f = 0; f < frames; f += 2) {
        const a = (f * chunks + i) * 7;
        const b = (Math.min(f + 2, frames - 1) * chunks + i) * 7;
        const v = (at: number, k: number) => p[k]! + (data[at + k]! / 32767) * range;
        const step = Math.hypot(v(a, 0) - v(b, 0), v(a, 1) - v(b, 1), v(a, 2) - v(b, 2));
        if (step < 0.05) continue;
        seg.push(v(a, 0), v(a, 1), v(a, 2), v(b, 0), v(b, 1), v(b, 2));
        time.push(f, f + 2);
      }
    });
    const trail = new THREE.BufferGeometry();
    trail.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    trail.setAttribute('aT', new THREE.Float32BufferAttribute(time, 1));
    const trails = new THREE.LineSegments(trail, beam({
      color: TEAL, gain: 1, power, uniforms: { uFrame: frame, uBack: back }, vertexPars: 'attribute float aT; varying float vT;', vertex: 'vT = aT;', pars: 'varying float vT; uniform float uFrame, uBack;',
      body: 'float d = uFrame - vT; a = uBack * (d > 0.0 ? 0.16 + exp(-d * 0.35) * 1.2 : 0.0);',
    }));
    trails.frustumCulled = false;
    terrace.add(trails);

    // ----- the street: kerb, pavement and two lamps that stay standing
    solid([rbox(23.5, 0.28, 11.6, 0.06, 0, 1.32, 0.4)], mats.marble({ dark: true, scale: 0.09, roughness: 0.35 }), group);
    solid(Array.from({ length: 11 }, (_, i) => box(2.08, 0.16, 0.7, -10.7 + i * 2.14, 1.52, 5.6)), mats.marble({ scale: 0.14 }), group);
    for (const x of [-10.9, 10.9]) {
      const post = turned([[0.5, 1.4], [0.5, 1.8], [0.3, 2.1], [0.16, 2.6], [0.12, 6.4], [0.3, 6.55], [0.1, 6.7], [0, 6.7]], 20).translate(x, 0, 7.4);
      solid([post, cyl(0.44, 0.3, 0.1, x, 6.8, 7.4, 6), cyl(0.08, 0.5, 0.42, x, 8.1, 7.4, 6), cyl(0.05, 0.05, 0.3, x, 8.4, 7.4, 6)], mats.dark, group);
      group.add(new THREE.Mesh(cyl(0.4, 0.27, 1.05, x, 7.36, 7.4, 6), light(BRONZE, 2.4, power)));
    }

    // ----- time
    let since = 0; // seconds into the cycle
    const PERIOD = STRESS + FALL + HOLD + REWIND + WHOLE;
    return {
      exhibit: {
        group,
        update(t, dt) {
          if (t < 0.05) since = 0;
          since = (since + dt) % PERIOD;
          const a = since - STRESS;
          let f = 0;
          back.value = 0;
          if (a < 0) reach.value = smooth(since, 0.4, STRESS) * 19;
          else if (a < FALL + HOLD) {
            f = clamp(a, 0, FALL);
            reach.value = 30;
          } else {
            const r = clamp((a - FALL - HOLD) / REWIND);
            f = FALL * (1 - r * r * (3 - 2 * r));
            back.value = smooth(r, 0, 0.12) * (1 - smooth(a, FALL + HOLD + REWIND, FALL + HOLD + REWIND + 1.4));
            reach.value = r < 1 ? 30 : 30 * (1 - smooth(a, FALL + HOLD + REWIND + 0.4, FALL + HOLD + REWIND + 1.6)) ;
          }
          rear.visible = f === 0;
          frame.value = Math.min(f * collapse.fps, frames - 1.001);
          const broken = smooth(f, 0.2, 1.4);
          window_.emissiveIntensity = (0.9 - broken * 0.78) * (a < 0 && reach.value > 4 ? 0.8 + 0.2 * Math.sin(G.time.value * 31) : 1);
        },
        action() {
          const a = since - STRESS;
          if (a > 0.6 && a < FALL + HOLD) {
            // Rewind from exactly where the stones are now.
            const f = clamp(a, 0, FALL) / FALL;
            let r = 0;
            while (r < 1 && 1 - r * r * (3 - 2 * r) > f) r += 0.005;
            since = STRESS + FALL + HOLD + r * REWIND;
          } else since = STRESS - 1.1;
        },
      },
    };
  },
};
