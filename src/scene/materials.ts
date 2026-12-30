/** Every surface in the scene: marble, black glass, metal, circuit boards and light. */
import * as THREE from 'three';
import { BRONZE, G, ICE, TEAL, random } from './shared';

/**
 * Haze. Replaces three's fog with height-based haze plus light scattered from the
 * figure's core, integrated along the view ray, so the air itself glows around it.
 * `fogNear` carries the core's strength and `fogFar` the haze density.
 */
export const HAZE_GLSL = /* glsl */ `
  const vec3 CORE_POS = vec3(4.0, 27.0, 2.0);
  vec2 hazeAt(vec3 cam, vec3 p, float density) {
    vec3 v = p - cam; float d = length(v); vec3 dir = v / max(d, 1e-3);
    float k = 0.045; float h = max(cam.y, -7.0);
    float dy = dir.y * k; float f = abs(dy) < 1e-4 ? d : (1.0 - exp(-d * dy)) / dy;
    float haze = 1.0 - exp(-density * (0.35 * d + exp(-h * k) * f));
    vec3 c = CORE_POS - cam; float b = dot(c, dir); float r = sqrt(max(dot(c, c) - b * b, 9.0));
    float glow = (atan((d - b) / r) + atan(b / r)) / r;
    return vec2(clamp(haze, 0.0, 1.0), glow);
  }
`;
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vHazeWorld;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vHazeWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor; varying vec3 vHazeWorld;
  uniform float fogNear; uniform float fogFar;
  ${HAZE_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  vec2 hz = hazeAt(cameraPosition, vHazeWorld, fogFar);
  #ifdef HAZE_ADDITIVE
    gl_FragColor.rgb *= 1.0 - hz.x;
  #else
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, hz.x) + vec3(0.05, 0.42, 0.46) * hz.y * fogNear;
  #endif
  // One invalid pixel would spread through the bloom; keep everything finite.
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 60.0);
#endif`;

// Three works out the full shine of every light at every pixel, even where the light does not reach.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,', 'if ( directLight.visible ) RE_Direct( directLight,');

/** Routes the engraved circuit pattern. R: trace, G: distance along it, B: pads. */
function circuitTexture(size = 1024) {
  const rnd = random(5);
  const N = 64;
  const cell = size / N;
  const used = new Uint8Array(N * N);
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = '#000';
    x.fillRect(0, 0, size, size);
    x.lineCap = x.lineJoin = 'round';
    return x;
  };
  const line = make();
  const phase = make();
  const pads = make();
  const at = (x: number, y: number) => ((y + N * 4) % N) * N + ((x + N * 4) % N);
  // Draw at every wrap position so the tile repeats without a seam.
  const wrap = (x: CanvasRenderingContext2D, fn: () => void) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      x.setTransform(1, 0, 0, 1, ox, oy);
      fn();
    }
  };
  const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
  for (let k = 0; k < 420; k++) {
    let x = Math.floor(rnd() * N);
    let y = Math.floor(rnd() * N);
    if (used[at(x, y)]) continue;
    let d = Math.floor(rnd() * 4) * 2;
    const pts: [number, number][] = [[x, y]];
    used[at(x, y)] = 1;
    const len = 8 + Math.floor(rnd() * 34);
    for (let s = 0; s < len; s++) {
      const turn = rnd() < 0.5 ? 1 : 7;
      const options = rnd() < 0.72 ? [d, (d + turn) % 8, (d + 8 - turn) % 8] : [(d + turn) % 8, d, (d + 8 - turn) % 8];
      const next = options.find((o) => !used[at(x + DIRS[o]![0], y + DIRS[o]![1])]);
      if (next === undefined) break;
      d = next;
      x += DIRS[d]![0];
      y += DIRS[d]![1];
      used[at(x, y)] = 1;
      pts.push([x, y]);
    }
    if (pts.length < 5) continue;
    const start = rnd() * 0.4;
    const px = (p: [number, number]) => [(p[0] + 0.5) * cell, (p[1] + 0.5) * cell] as const;
    wrap(line, () => {
      line.strokeStyle = '#fff';
      line.lineWidth = cell * (k % 7 === 0 ? 0.42 : 0.2);
      line.beginPath();
      pts.forEach((p, i) => (i ? line.lineTo(...px(p)) : line.moveTo(...px(p))));
      line.stroke();
    });
    wrap(phase, () => {
      phase.lineWidth = cell * 0.95;
      for (let i = 1; i < pts.length; i++) {
        const v = Math.round((start + (i / 42) * 0.6) * 255);
        phase.strokeStyle = `rgb(${v},${v},${v})`;
        phase.beginPath();
        phase.moveTo(...px(pts[i - 1]!));
        phase.lineTo(...px(pts[i]!));
        phase.stroke();
      }
    });
    wrap(pads, () => {
      pads.strokeStyle = '#fff';
      pads.lineWidth = cell * 0.16;
      for (const p of [pts[0]!, pts[pts.length - 1]!]) {
        const [cx, cy] = px(p);
        pads.beginPath();
        pads.arc(cx, cy, cell * 0.3, 0, 7);
        pads.stroke();
      }
    });
  }
  const a = line.getImageData(0, 0, size, size);
  const b = phase.getImageData(0, 0, size, size).data;
  const c = pads.getImageData(0, 0, size, size).data;
  for (let i = 0; i < a.data.length; i += 4) {
    a.data[i + 1] = b[i]!;
    a.data[i + 2] = c[i]!;
  }
  const t = new THREE.DataTexture(new Uint8Array(a.data.buffer), size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Keep point lights from showing as hot dots on flat, polished surfaces. */
export function soften<T extends THREE.Material>(m: T, amount = 0.05): T {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.directSpecular *= ${amount.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `${key}soft${amount}`;
  return m;
}

/** Let the parts of one joined shape slide on their own: corner `aPart` says which part it belongs to. */
export function sliding<T extends THREE.Material>(m: T, shifts: THREE.Vector3[]): T {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uShift = { value: shifts };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n attribute float aPart; uniform vec3 uShift[${shifts.length}];`)
      .replace('#include <project_vertex>', 'transformed += uShift[int(aPart + 0.5)];\n#include <project_vertex>');
  };
  m.customProgramCacheKey = () => `${key}slide${shifts.length}`;
  return m;
}

export interface MarbleOptions {
  /** Texture repeats per unit of the object's own space. */
  scale?: number;
  dark?: boolean;
  color?: THREE.ColorRepresentation;
  roughness?: number;
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  /** Geometry carries baked occlusion in the `_ao` attribute. */
  ao?: boolean;
  side?: THREE.Side;
  /** Light seeping into the stone from the hardware behind it. */
  seep?: number;
  /** A line of light climbs the stone and shows the circuits under its surface. */
  scan?: boolean;
  /** Many joined shapes: scale, roughness and the shape's own space come with the corners. */
  joined?: boolean;
  /** Extra vertex code that may change `transformed` and `objectNormal`. */
  vertex?: { pars: string; normal: string; body: string; uniforms: Record<string, THREE.IUniform> };
}

export class Materials {
  circuit = circuitTexture();
  steel = new THREE.MeshStandardMaterial({ color: '#8f9da3', roughness: 0.32, metalness: 1, envMapIntensity: 0.9 });
  dark = new THREE.MeshStandardMaterial({ color: '#0a1114', roughness: 0.3, metalness: 0.7, envMapIntensity: 0.8 });
  bronze = new THREE.MeshStandardMaterial({ color: '#e08a52', roughness: 0.36, metalness: 1, envMapIntensity: 1.1, emissive: new THREE.Color(0.03, 0.011, 0.003) });
  gloss = soften(new THREE.MeshStandardMaterial({ color: '#05090b', roughness: 0.1, metalness: 0.15, envMapIntensity: 0.6 }));

  /** Shadows of repeated shapes, apart from single ones for the same reason as `instanced`. */
  shade = new THREE.MeshDepthMaterial();

  /** Metals and glass need more to reflect than stone does, so they carry the map themselves. */
  reflect(env: THREE.Texture | null) {
    for (const m of [this.steel, this.dark, this.bronze, this.gloss]) {
      m.envMap = env;
      m.needsUpdate = true;
    }
  }

  constructor(public stone: THREE.Texture, sharpness = 8) {
    stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
    stone.anisotropy = this.circuit.anisotropy = sharpness;
  }

  /** Carrara or black marble, projected from three sides so any shape can wear it. */
  marble(o: MarbleOptions = {}) {
    const m = new THREE.MeshStandardMaterial({
      color: o.color ?? (o.dark ? '#5d6a70' : '#f2ede4'),
      roughness: o.roughness ?? (o.dark ? 0.22 : 0.42),
      map: o.map ?? null,
      normalMap: o.normalMap ?? null,
      side: o.side ?? THREE.FrontSide,
    });
    m.envMapIntensity = o.dark ? 1.3 : 1;
    const ch = o.dark ? 'g' : 'r';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uStone: { value: this.stone }, uScale: { value: o.scale ?? 0.09 }, uSeep: { value: o.seep ?? 0 }, uCore: G.core,
        ...(o.scan ? { uCircuit: { value: this.circuit }, uTime: G.time } : {}),
      }, o.vertex?.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 vObj; varying vec3 vObjN; varying float vAo;
          ${o.ao ? 'attribute float _ao;' : ''}
          ${o.joined ? 'attribute vec4 aStone; attribute vec3 aFlat; varying float vRough;' : ''}
          ${o.vertex?.pars ?? ''}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          vObjN = ${o.joined ? 'aFlat' : 'objectNormal'}; ${o.vertex?.normal ?? ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vObj = ${o.joined ? 'aStone.xyz; vRough = aStone.w' : 'position'}; vAo = ${o.ao ? '_ao' : '1.0'};
          #ifdef USE_INSTANCING
            vObj += vec3(float(gl_InstanceID) * 3.7, float(gl_InstanceID) * 1.3, 0.0);
          #endif
          ${o.vertex?.body ?? ''}`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vObj; varying vec3 vObjN; varying float vAo;
          uniform sampler2D uStone; uniform float uScale, uSeep, uCore;
          ${o.joined ? 'varying float vRough;' : ''}
          ${o.scan ? 'uniform sampler2D uCircuit; uniform float uTime;' : ''}
          float tri(vec3 p, vec3 n) {
            vec3 w = n * n; w *= w; w /= max(dot(w, vec3(1.0)), 1e-5);
            // Most faces look straight down one axis, so most pixels need one of the three samples.
            vec3 dx = dFdx(p), dy = dFdy(p); float s = 0.0;
            if (w.x > 0.02) s += w.x * textureGrad(uStone, p.zy, dx.zy, dy.zy).${ch};
            if (w.y > 0.02) s += w.y * textureGrad(uStone, p.xz, dx.xz, dy.xz).${ch};
            if (w.z > 0.02) s += w.z * textureGrad(uStone, p.xy, dx.xy, dy.xy).${ch};
            return s / dot(w, step(0.02, w));
          }`)
        .replace('#include <map_fragment>', o.map
          ? `float st = tri(vObj * uScale, vObjN);
             float sv = clamp((texture2D(map, vMapUv).g - 0.42) * 2.1, 0.0, 1.0);
             diffuseColor.rgb *= mix(0.62, 1.0, sv) * mix(0.72, 1.06, smoothstep(0.35, 0.72, st));`
          : `float st = tri(vObj * uScale, vObjN); float st2 = tri(vObj.zxy * uScale * 0.37 + 0.31, vObjN);
             ${o.dark
               ? 'diffuseColor.rgb *= 0.05 + smoothstep(0.08, 0.6, st) * 0.55;'
               : 'diffuseColor.rgb *= mix(vec3(0.42, 0.46, 0.5), vec3(1.0), smoothstep(0.3, 0.66, st)) * mix(0.86, 1.04, smoothstep(0.35, 0.7, st2));'}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${o.joined ? 'vRough' : 'roughness'} * mix(1.25, 0.85, st);`)
        .replace('#include <aomap_fragment>', `
          float occ = vAo * vAo; reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ;
          reflectedLight.directDiffuse *= mix(0.35, 1.0, vAo); reflectedLight.directSpecular *= mix(0.2, 1.0, vAo);`)
        .replace('#include <emissivemap_fragment>', `
          float rim = 1.0 - abs(dot(normalize(vViewPosition), normal));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.03, 0.09, 0.1) * rim * rim * vAo
            + vec3(0.03, 0.5, 0.5) * uSeep * uCore * (1.0 - vAo) * 0.5;
          ${o.scan ? `
          float behind = fract(uTime * 0.075) * 1.9 - 0.25 - vObj.y;
          float trail = step(0.0, behind) * exp(-behind * 7.0);
          vec3 sn = abs(vObjN); vec2 suv = sn.y > 0.7 ? vObj.xz : sn.x > sn.z ? vObj.zy : vObj.xy;
          vec3 sc = texture2D(uCircuit, suv * 1.9).rgb;
          totalEmissiveRadiance += vec3(0.06, 0.78, 0.74) * uCore
            * (trail * (sc.r * 1.5 + sc.b * 0.7 + 0.02) + exp(-behind * behind * 90000.0) * 1.6);` : ''}`);
    };
    m.customProgramCacheKey = () => `marble${o.dark}${!!o.map}${o.ao}${!!o.scan}${!!o.joined}${o.vertex?.body ?? ''}`;
    if (!o.map && !o.normalMap && !o.ao && !o.scan && !o.vertex && !o.color && !o.side && !o.joined) {
      this.looks.set(m, { kind: 'stone', dark: !!o.dark, scale: o.scale ?? 0.09, roughness: m.roughness });
    }
    return soften(m, o.dark ? 0.08 : 0.4);
  }

  private looks = new WeakMap<THREE.Material, { kind: 'stone'; dark: boolean; scale: number; roughness: number }>();
  private shared = new Map<unknown, THREE.Material>();
  private once(key: unknown, make: () => THREE.Material) {
    let m = this.shared.get(key);
    if (!m) this.shared.set(key, (m = make()));
    return m;
  }

  /** What sets `m` apart from others of its kind. */
  look(m: THREE.Material) {
    return this.looks.get(m) ?? LIGHTS.get(m);
  }

  /** The material that many shapes wearing `m`, or something close to it, can share once joined. */
  joinable(m: THREE.Material): { material: THREE.Material; kind: 'metal' | 'stone' | 'light' } | null {
    if (m === this.steel || m === this.dark || m === this.bronze || m === this.gloss) return { material: m, kind: 'metal' };
    const stone = this.looks.get(m);
    if (stone) return { material: this.once(`stone${stone.dark}`, () => this.marble({ dark: stone.dark, scale: 1, joined: true })), kind: 'stone' };
    const glow = LIGHTS.get(m);
    if (glow) return { material: this.once(glow.power, () => light(TEAL, 1, glow.power, true)), kind: 'light' };
    return null;
  }

  /** Three rebuilds its settings whenever one material moves between single and repeated shapes, so each gets its own. */
  instanced(m: THREE.Material) {
    return m === this.steel || m === this.dark || m === this.bronze ? this.once(m, () => m.clone()) : m;
  }

  /** Polished black glass with etched traces. Pulses travel along each trace. */
  board(o: { scale?: number; color?: THREE.Color; gain?: number; power?: THREE.IUniform; ao?: boolean } = {}) {
    const m = new THREE.MeshStandardMaterial({ color: '#04090b', roughness: 0.16, metalness: 0.1 });
    m.envMapIntensity = 1.5;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uCircuit: { value: this.circuit }, uScale: { value: o.scale ?? 0.12 }, uTint: { value: o.color ?? TEAL },
        uGain: { value: o.gain ?? 1 }, uPower: o.power ?? G.core, uTime: G.time,
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n varying vec3 vObj; varying vec3 vObjN; varying float vAo; ${o.ao ? 'attribute float _ao;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n vObj = position; vObjN = normal; vAo = ${o.ao ? '_ao' : '1.0'};`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vObj; varying vec3 vObjN; varying float vAo;
          uniform sampler2D uCircuit; uniform float uScale, uGain, uPower, uTime; uniform vec3 uTint;`)
        .replace('#include <emissivemap_fragment>', `
          vec3 an = abs(vObjN);
          vec2 cuv = an.y > 0.6 ? vObj.xz : an.x > an.z ? vObj.zy : vObj.xy;
          vec3 ci = texture2D(uCircuit, cuv * uScale).rgb;
          float run = fract(ci.g * 1.6 - uTime * 0.22 + floor(vObj.y * 3.0) * 0.37);
          float pulse = smoothstep(0.86, 1.0, run) * step(0.01, ci.g);
          float faceOn = smoothstep(0.02, 0.35, abs(dot(normalize(vViewPosition), normal)));
          totalEmissiveRadiance += uTint * uGain * uPower * faceOn * (ci.r * (0.16 + pulse * 3.2) + ci.b * 0.4);`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= mix(0.25, 1.0, vAo);');
    };
    m.customProgramCacheKey = () => `board${o.ao}`;
    return soften(m);
  }

}

/** Lights of a fixed colour, which can be joined with others on the same power. */
const LIGHTS = new WeakMap<THREE.Material, { color: THREE.Color; gain: number; power: THREE.IUniform }>();

/** A solid emissive surface whose brightness follows a uniform. */
export function light(color: THREE.Color = TEAL, gain = 2, power: THREE.IUniform = { value: 1 }, joined = false) {
  const m = new THREE.ShaderMaterial({
    defines: joined ? { JOINED: '' } : {},
    uniforms: { uColor: { value: color }, uGain: { value: gain }, uPower: power, ...THREE.UniformsLib.fog },
    fog: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      #ifdef JOINED
        attribute vec4 aGlow; varying vec4 vGlow;
      #endif
      void main() {
        #ifdef JOINED
          vGlow = aGlow;
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uGain, uPower;
      #include <fog_pars_fragment>
      #ifdef JOINED
        varying vec4 vGlow;
      #endif
      void main() {
        #ifdef JOINED
          gl_FragColor = vec4(vGlow.rgb * (vGlow.a * uPower + 0.02), 1.0);
        #else
          gl_FragColor = vec4(uColor * (uGain * uPower + 0.02), 1.0);
        #endif
        #include <fog_fragment>
      }`,
  });
  if (!joined && (color === TEAL || color === BRONZE || color === ICE)) LIGHTS.set(m, { color, gain, power });
  return m;
}

export interface BeamOptions {
  color?: THREE.Color;
  gain?: number;
  power?: THREE.IUniform;
  /** Fragment code. Sets `a` (strength) and may change `tint`. Has `vP`, `vUv`, `vN`, `vV`. */
  body?: string;
  pars?: string;
  vertexPars?: string;
  /** Vertex code. May change `p` and `nn`. */
  vertex?: string;
  uniforms?: Record<string, THREE.IUniform>;
  side?: THREE.Side;
  depthTest?: boolean;
}

/** Light that adds to whatever is behind it: lines, volumes, projected marks. */
export function beam(o: BeamOptions = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: o.color ?? TEAL }, uGain: { value: o.gain ?? 1 }, uPower: o.power ?? { value: 1 }, uTime: G.time,
      ...THREE.UniformsLib.fog, ...o.uniforms,
    },
    defines: { HAZE_ADDITIVE: '' },
    fog: true,
    transparent: true,
    depthWrite: false,
    depthTest: o.depthTest ?? true,
    side: o.side ?? THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime, uPower;
      ${o.vertexPars ?? ''}
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position; vP = position; vUv = uv; vec3 nn = normal;
        ${o.vertex ?? ''}
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0); nn = mat3(instanceMatrix) * nn;
        #else
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        #endif
        vN = normalMatrix * nn; vV = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      uniform vec3 uColor; uniform float uGain, uPower, uTime;
      ${o.pars ?? ''}
      #include <fog_pars_fragment>
      void main() {
        float a = 1.0; vec3 tint = uColor;
        ${o.body ?? ''}
        gl_FragColor = vec4(tint * uGain * uPower * a, 1.0);
        #include <fog_fragment>
      }`,
  });
}
