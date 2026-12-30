/** The night above the sea: aurora and cloud, kept in a small panorama, plus stars and drifting dust. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, random, type Quality } from './shared';

/** Looks the panorama up by direction. Height is squared to give the horizon more detail. */
export const SKY_GLSL = /* glsl */ `
  uniform sampler2D tSky;
  vec3 skyAt(vec3 d) { return textureLod(tSky, vec2(atan(d.x, d.z) / 6.2831853 + 0.5, sqrt(clamp(d.y, 0.0, 1.0))), 0.0).rgb; }`;

const PANORAMA = /* glsl */ `
  varying vec2 vUv; uniform float uTime;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  // One hanging curtain. Working on a circle keeps the panorama free of a seam.
  float curtain(vec2 c, float y, float seed, float base, float tall, out float up) {
    float t = uTime * 0.018;
    float fold = n2(c * 2.2 + seed + t) + 0.5 * n2(c * 5.0 - seed - t * 1.7);
    float foot = base + (fold - 0.75) * 0.16;
    up = (y - foot) / tall;
    vec2 w = c + (fold - 0.75) * 0.22;
    float streak = 0.35 + 0.65 * n2(w * 26.0 + seed + t * 2.0) * (0.5 + n2(w * 71.0 - t * 3.0));
    float here = smoothstep(0.38, 0.78, n2(c * 1.5 + seed * 2.3 - t * 0.6));
    return smoothstep(-0.10, 0.05, up) * exp(-max(up, 0.0) * 2.6) * streak * here;
  }
  void main() {
    float a = (vUv.x - 0.5) * 6.2831853, y = vUv.y * vUv.y; vec2 c = vec2(sin(a), cos(a));
    vec3 col = mix(vec3(0.011, 0.033, 0.042), vec3(0.0014, 0.0045, 0.009), smoothstep(0.0, 0.5, y));
    // The last of the light, low on the horizon behind the figure.
    col += vec3(0.085, 0.036, 0.013) * exp(-y * 22.0) * pow(0.5 - 0.5 * cos(a - 0.6), 5.0);
    float u;
    float k = curtain(c, y, 3.1, 0.15, 0.30, u);
    col += mix(vec3(0.03, 0.40, 0.33), vec3(0.03, 0.10, 0.34), smoothstep(0.0, 0.8, u)) * k * 0.62;
    k = curtain(c, y, 11.7, 0.24, 0.36, u);
    col += mix(vec3(0.02, 0.30, 0.34), vec3(0.09, 0.05, 0.26), smoothstep(0.1, 0.9, u)) * k * 0.5;
    // Cloud drifts in front and takes a little of the glow with it.
    vec2 q = c * sqrt(max(1.0 - y * y, 0.0)) / (y + 0.12) * 1.1 + uTime * 0.004;
    float m = n2(q) * 0.5 + n2(q * 2.1 + 3.0) * 0.28 + n2(q * 4.3 + 7.0) * 0.15 + n2(q * 9.0) * 0.07;
    float deck = smoothstep(0.42, 0.8, m) * smoothstep(0.02, 0.22, y);
    col = col * (1.0 - deck * 0.6) + vec3(0.006, 0.019, 0.023) * deck;
    gl_FragColor = vec4(col, 1.0);
  }`;

export class Sky {
  target: THREE.WebGLRenderTarget;
  private quad: FullScreenQuad;

  constructor(quality: Quality) {
    const w = { high: 2048, medium: 1024, low: 512 }[quality.tier];
    this.target = new THREE.WebGLRenderTarget(w, w / 4, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { uTime: G.time }, fragmentShader: PANORAMA, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    }));
  }

  render(renderer: THREE.WebGLRenderer) {
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
  }

  dispose() {
    this.target.dispose();
    (this.quad.material as THREE.Material).dispose();
    this.quad.dispose();
  }
}

/** Motes hanging over the disc. They catch the core's light as they pass it. */
export function dust(count: number) {
  const rnd = random(77);
  const at = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 12 + Math.sqrt(rnd()) * 112;
    const a = rnd() * Math.PI * 2;
    at.set([Math.sin(a) * r, rnd() * 64, Math.cos(a) * r], i * 3);
    seed[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uHeight = { value: 800 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: G.time, uCore: G.core, uHeight },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uCore, uHeight; varying vec3 vC;
      void main() {
        vec3 p = position; float s = aSeed * 6.2831853;
        p.y = mod(p.y + uTime * (0.25 + aSeed * 0.5), 64.0);
        p.xz += vec2(sin(uTime * 0.13 + s * 7.0), cos(uTime * 0.11 + s * 5.0)) * 2.4;
        vec4 v = viewMatrix * vec4(p, 1.0); float d = -v.z;
        gl_Position = projectionMatrix * v;
        float want = (0.05 + 0.09 * aSeed * aSeed) * projectionMatrix[1][1] * uHeight / max(d, 0.1);
        gl_PointSize = clamp(want, 1.5, 9.0);
        vec3 c = p - vec3(4.0, 27.0, 2.0);
        float lit = 0.05 + 900.0 / (700.0 + dot(c, c) * 2.2) * uCore;
        float ends = smoothstep(0.0, 5.0, p.y) * smoothstep(64.0, 50.0, p.y);
        float glint = 0.55 + 0.45 * sin(uTime * (0.5 + aSeed) + s * 11.0);
        vec3 tint = aSeed > 0.86 ? vec3(1.0, 0.55, 0.24) : vec3(0.35, 0.95, 0.92);
        // Points held at their smallest size dim instead of shrinking.
        vC = tint * lit * ends * glint * min(1.0, want * want / 2.25) * smoothstep(6.0, 20.0, d) * 2.2;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * pow(max(1.0 - r, 0.0), 1.6), 1.0); }`,
  }));
  points.frustumCulled = false;
  return {
    points,
    uHeight,
    dispose() {
      g.dispose();
      (points.material as THREE.Material).dispose();
    },
  };
}
