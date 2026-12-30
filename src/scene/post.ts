/** Screen-space light: soft shade where surfaces meet, and rays that leave the figure's core. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Effect, EffectAttribute } from 'postprocessing';
import { G, type Quality } from './shared';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }));
const buffer = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });

/** Occlusion from depth alone: red holds the light left, green the distance from the camera. */
const OCCLUSION = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uProjection, uUnproject; uniform vec2 uTexel;
  const float RADIUS = 2.6;
  vec3 at(vec2 uv) {
    vec4 p = uUnproject * vec4(vec3(uv, textureLod(tDepth, uv, 0.0).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  void main() {
    vec3 p = at(vUv);
    // Nothing to gain far off, where the haze hides it, or in the sky.
    if (p.z < -260.0) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
    vec3 l = p - at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0)) - p;
    vec3 b = p - at(vUv - vec2(0.0, uTexel.y)), t = at(vUv + vec2(0.0, uTexel.y)) - p;
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
    float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 reach = min(RADIUS * 0.5 * vec2(uProjection[0][0], uProjection[1][1]) / -p.z, vec2(0.16));
    float shade = 0.0;
    for (int i = 0; i < SAMPLES; i++) {
      float s = (float(i) + 0.5) / float(SAMPLES), a = turn + float(i) * 2.3999632;
      vec3 v = at(vUv + vec2(cos(a), sin(a)) * reach * s) - p;
      float d = dot(v, v);
      shade += max(dot(v, n) - 0.012 * -p.z * 0.1 - 0.02, 0.0) / (d + 0.05) * sqrt(d + 0.05) * smoothstep(RADIUS * RADIUS, 0.0, d);
    }
    shade = clamp(1.0 - shade / float(SAMPLES) * 2.6, 0.0, 1.0);
    gl_FragColor = vec4(mix(shade, 1.0, smoothstep(120.0, 260.0, -p.z)), -p.z, 0.0, 1.0);
  }`;

const SOFTEN = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uStep;
  void main() {
    vec2 c = textureLod(tIn, vUv, 0.0).rg; float sum = c.r, w = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec2 s = textureLod(tIn, vUv + uStep * float(i), 0.0).rg;
      float k = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(s.g - c.g) / (0.25 + c.g * 0.02));
      sum += s.r * k; w += k;
    }
    gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
  }`;

/** Keep only what shines, close to the core on screen. */
const BRIGHT = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uTexel, uCorePos; uniform float uAspect;
  vec3 pick(vec2 o) {
    vec3 c = min(textureLod(tIn, vUv + o * uTexel, 0.0).rgb, vec3(8.0));
    float l = max(c.r, max(c.g, c.b)); return c * smoothstep(0.7, 2.2, l) / (1.0 + l * 0.35);
  }
  void main() {
    vec2 d = (vUv - uCorePos) * vec2(uAspect, 1.0);
    vec3 c = 0.25 * (pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0)));
    gl_FragColor = vec4(c * exp(-dot(d, d) * 16.0), 1.0);
  }`;

/** Smear towards the core. Steps shrink by a fixed ratio, so a second, finer run fills every gap evenly. */
const SMEAR = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uCorePos; uniform float uRatio, uFall;
  void main() {
    vec2 v = vUv - uCorePos; vec3 sum = vec3(0.0); float w = 0.0;
    for (int i = 0; i < 12; i++) {
      float k = pow(uFall, float(i));
      sum += textureLod(tIn, uCorePos + v * pow(uRatio, float(i)), 0.0).rgb * k; w += k;
    }
    gl_FragColor = vec4(sum / w, 1.0);
  }`;

const COMPOSITE = /* glsl */ `
  uniform sampler2D tShade, tRays; uniform vec2 uShadeSize; uniform float uRays, uOn;
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    if (uOn < 0.5) { outputColor = inputColor; return; }
    // Take shade only from neighbours at the same distance, so edges stay clean.
    float z = -getViewZ(depth); vec2 g = uv * uShadeSize - 0.5; vec2 f = fract(g); g = (floor(g) + 0.5) / uShadeSize;
    float sum = 0.0, w = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1); vec2 s = textureLod(tShade, g + o / uShadeSize, 0.0).rg;
      vec2 b = mix(1.0 - f, f, o); float k = b.x * b.y / (0.02 + abs(s.g - z) / z) + 1e-5;
      sum += s.r * k; w += k;
    }
    // Light sources are not shaded by what stands near them.
    float glow = smoothstep(0.5, 1.6, max(inputColor.r, max(inputColor.g, inputColor.b)));
    vec3 c = inputColor.rgb * mix(sum / w, 1.0, glow);
    outputColor = vec4(c + texture2D(tRays, uv).rgb * uRays, inputColor.a);
  }`;

export class LightEffect extends Effect {
  private shade = [buffer(), buffer()] as const;
  readonly rays = [buffer(), buffer()] as const;
  private occlusion: FullScreenQuad;
  private soften = pass(SOFTEN, { tIn: { value: null }, uStep: { value: new THREE.Vector2() } });
  private bright: FullScreenQuad;
  private smear: FullScreenQuad;
  /** Cleared when frames run long; the picture then goes through unchanged. */
  enabled = true;
  private core = new THREE.Vector2();
  private point = new THREE.Vector3();

  constructor(private view: THREE.PerspectiveCamera, private quality: Quality) {
    super('LightEffect', COMPOSITE, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['tShade', new THREE.Uniform(null)], ['tRays', new THREE.Uniform(null)],
        ['uShadeSize', new THREE.Uniform(new THREE.Vector2(1, 1))], ['uRays', new THREE.Uniform(0)], ['uOn', new THREE.Uniform(1)],
      ]),
    });
    this.uniforms.get('tShade')!.value = this.shade[0].texture;
    this.uniforms.get('tRays')!.value = this.rays[0].texture;
    this.occlusion = pass(OCCLUSION, {
      tDepth: { value: null }, uTexel: { value: new THREE.Vector2() },
      uProjection: { value: view.projectionMatrix }, uUnproject: { value: view.projectionMatrixInverse },
    }, { SAMPLES: quality.tier === 'high' ? 16 : 7 });
    const uCorePos = { value: this.core };
    this.bright = pass(BRIGHT, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uCorePos, uAspect: { value: 1 } });
    this.smear = pass(SMEAR, { tIn: { value: null }, uCorePos, uRatio: { value: 1 }, uFall: { value: 1 } });
  }

  override setDepthTexture(depth: THREE.Texture) {
    this.set(this.occlusion, 'tDepth', depth);
  }

  override setSize(w: number, h: number) {
    const [sw, sh] = [w, h].map((v) => Math.max(2, Math.floor(v / this.quality.light))) as [number, number];
    const [rw, rh] = [Math.max(2, w >> 2), Math.max(2, h >> 2)];
    this.shade.forEach((t) => t.setSize(sw, sh));
    this.rays.forEach((t) => t.setSize(rw, rh));
    (this.uniforms.get('uShadeSize')!.value as THREE.Vector2).set(sw, sh);
    this.uniform(this.occlusion, 'uTexel').value.set(1 / w, 1 / h);
    this.uniform(this.bright, 'uTexel').value.set(1 / w, 1 / h);
    this.set(this.bright, 'uAspect', w / h);
  }

  override update(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    this.uniforms.get('uOn')!.value = this.enabled ? 1 : 0;
    if (!this.enabled) return;
    const draw = (quad: FullScreenQuad, target: THREE.WebGLRenderTarget) => {
      renderer.setRenderTarget(target);
      quad.render(renderer);
    };
    const [a, b] = this.shade;
    const step = this.uniform(this.soften, 'uStep').value as THREE.Vector2;
    draw(this.occlusion, a);
    this.set(this.soften, 'tIn', a.texture);
    step.set(1 / a.width, 0);
    draw(this.soften, b);
    this.set(this.soften, 'tIn', b.texture);
    step.set(0, 1 / a.height);
    draw(this.soften, a);

    // Rays fade as the core leaves the picture, and stop once it is behind the camera.
    const p = this.point.set(4, 29, 2).applyMatrix4(this.view.matrixWorldInverse);
    const ahead = p.z < -1;
    p.applyMatrix4(this.view.projectionMatrix);
    const off = Math.max(Math.abs(p.x), Math.abs(p.y));
    const strength = ahead ? G.core.value * THREE.MathUtils.smoothstep(1.35 - off, 0, 0.6) : 0;
    this.uniforms.get('uRays')!.value = strength * 0.9;
    if (!strength) return;
    this.core.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    const [c, d] = this.rays;
    this.set(this.bright, 'tIn', input.texture);
    draw(this.bright, c);
    this.set(this.smear, 'tIn', c.texture);
    this.set(this.smear, 'uRatio', 0.86);
    this.set(this.smear, 'uFall', 0.95);
    draw(this.smear, d);
    this.set(this.smear, 'tIn', d.texture);
    this.set(this.smear, 'uRatio', 0.86 ** (1 / 12));
    this.set(this.smear, 'uFall', 1);
    draw(this.smear, c);
  }

  private uniform(quad: FullScreenQuad, name: string) {
    return (quad.material as THREE.ShaderMaterial).uniforms[name]!;
  }

  private set(quad: FullScreenQuad, name: string, value: unknown) {
    this.uniform(quad, name).value = value;
  }

  override dispose() {
    [...this.shade, ...this.rays].forEach((t) => t.dispose());
    [this.occlusion, this.soften, this.bright, this.smear].forEach((q) => {
      (q.material as THREE.Material).dispose();
      q.dispose();
    });
    super.dispose();
  }
}
