/** The place itself: sky, sea, the disc with its channels, reflections and light. */
import * as THREE from 'three';
import { HAZE_GLSL } from './materials';
import { COUNT, DISC, G, OUTER, SEA, slim, type Quality } from './shared';
import { Sky, SKY_GLSL, dust } from './sky';

/** Renders the world mirrored in y = 0, for the polished floor and the sea. */
export class Mirror {
  target: THREE.WebGLRenderTarget;
  matrix = new THREE.Matrix4();
  enabled: boolean;
  private camera = new THREE.PerspectiveCamera();
  private flip = new THREE.Matrix4().makeScale(1, -1, 1);
  private plane = new THREE.Plane();
  private v = new THREE.Vector4();
  private q = new THREE.Vector4();
  private seen: boolean[] = [];

  constructor(public scale: number) {
    this.enabled = scale > 0;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  resize(w: number, h: number) {
    if (this.enabled) this.target.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.PerspectiveCamera, hidden: THREE.Object3D[]) {
    if (!this.enabled) return;
    const c = this.camera;
    // Mirror the camera through the floor. Flipping its own y as well keeps it a proper rotation.
    c.matrixWorld.multiplyMatrices(this.flip, main.matrixWorld).multiply(this.flip);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.copy(main.projectionMatrix);
    const p = c.projectionMatrix.elements;
    p[9] = -p[9]!;
    // Clip everything below the floor with an oblique near plane.
    const { plane, seen } = this;
    plane.normal.set(0, 1, 0);
    plane.constant = 0.02;
    plane.applyMatrix4(c.matrixWorldInverse);
    const v = this.v.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const q = this.q.set((Math.sign(v.x) + p[8]!) / p[0]!, (Math.sign(v.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    v.multiplyScalar(2 / v.dot(q));
    p[2] = v.x;
    p[6] = v.y;
    p[10] = v.z + 1;
    p[14] = v.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);

    hidden.forEach((o, i) => {
      seen[i] = o.visible;
      o.visible = false;
    });
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = shadows;
    hidden.forEach((o, i) => (o.visible = seen[i]!));
  }

  dispose() {
    this.target.dispose();
  }
}

function skyMaterial(sky: Sky) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uCore: G.core, uTime: G.time, tSky: { value: sky.target.texture } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; uniform float uCore, uTime;
      ${HAZE_GLSL}
      ${SKY_GLSL}
      float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vP - cameraPosition);
        vec3 col = skyAt(d);
        // One star at most to a cell, never thinner than a pixel so none of them crawl.
        vec3 q = d * 90.0, id = floor(q); float s = h3(id);
        if (s > 0.955) {
          vec3 o = 0.3 + 0.4 * vec3(h3(id + 3.1), h3(id + 7.7), h3(id + 5.3));
          float r = length(cross(id + o, d)), px = max(length(fwidth(q)), 1e-4), size = max(px * 0.8, 0.035);
          float mag = pow(h3(id + 1.7), 4.0);
          col += mix(vec3(0.6, 0.9, 1.0), vec3(1.0, 0.8, 0.6), h3(id + 9.1)) * (0.10 + 1.5 * mag) * smoothstep(size, 0.0, r)
            * smoothstep(0.03, 0.3, d.y) * (0.75 + 0.25 * sin(uTime * (0.6 + s * 20.0) + s * 900.0));
        }
        col += vec3(0.05, 0.42, 0.46) * hazeAt(cameraPosition, cameraPosition + d * 900.0, 0.0).y * uCore * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

const floorPars = (count: number) => /* glsl */ `
  varying vec3 vW; uniform sampler2D uStone, tMirror; uniform mat4 uMirror;
  uniform float uHasMirror, uTime, uCore; uniform float uPowerAll[${Math.max(1, count)}];
  float band(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w - a, w + a, abs(d)); }`;

const floorAlbedo = (count: number) => /* glsl */ `
  float r = length(vW.xz); float ang = atan(vW.x, vW.z); if (ang < 0.0) ang += 6.2831853;
  float stepA = 6.2831853 / ${count + 1}.0;
  float k = floor(ang / stepA + 0.5); float side = (ang - k * stepA) * r;
  int id = int(k) - 1; bool front = id < 0 || id >= ${count};
  float pw = 0.0; for (int i = 0; i < ${count}; i++) if (i == id) pw = uPowerAll[i];
  vec4 s1 = texture2D(uStone, vW.xz * 0.021); vec4 s2 = texture2D(uStone, vW.zx * 0.047 + 0.4);
  // Black marble slabs with pale inlaid bands.
  vec3 black = vec3(0.010, 0.015, 0.017) + vec3(0.11, 0.15, 0.16) * smoothstep(0.12, 0.65, s1.g * 0.65 + s2.g * 0.35);
  vec3 white = vec3(0.62, 0.61, 0.58) * mix(0.55, 1.0, smoothstep(0.35, 0.7, s1.r * 0.6 + s2.r * 0.4));
  float onSpoke = (front ? 0.0 : 1.0) * step(24.0, r) * step(r, ${OUTER}.0);
  float pale = band(r - 30.0, 2.2) + band(r - ${OUTER}.0, 3.2) + band(r - ${DISC}.0 + 1.6, 1.6);
  pale = clamp(max(pale, onSpoke * step(30.0, r) * band(abs(side) - 2.6, 0.5)), 0.0, 1.0);
  float course = floor(r / 6.0 + 1.0); float around = floor(course * 1.2732 * 6.0) ;
  float seam = band(mod(r, 6.0) - 3.0, 0.025) + band((fract(ang / 6.2831853 * around) - 0.5) * r * 6.2831853 / around, 0.022);
  diffuseColor.rgb = mix(black, white, pale) * (1.0 - 0.6 * clamp(seam, 0.0, 1.0));
  // Channels: one to each exhibit, and an outer ring that links them.
  float ring = band(r - ${OUTER}.0, 0.55);
  float chan = max(onSpoke * band(side, 0.62), ring);
  float lip = max(onSpoke * band(abs(side) - 0.86, 0.09), band(abs(r - ${OUTER}.0) - 0.82, 0.09));
  float thin = onSpoke * (band(abs(side) - 1.35, 0.03) + band(abs(side) - 1.6, 0.03));
  float bus = band(r - 26.5, 0.18) + band(r - 25.4, 0.08);
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.01), chan), vec3(0.5, 0.28, 0.13), lip);
  // Pulses leave the figure and run out to whichever exhibit is awake.
  float flow = r * 0.045 - uTime * 0.42 + k * 0.37;
  float pulse = pow(fract(flow), 9.0) + 0.6 * pow(fract(flow + 0.45), 14.0);
  float ringPulse = pow(fract(ang * 1.2732 - uTime * 0.12), 12.0);
  float gleam = onSpoke * band(side, 0.62) * (0.10 + 0.32 * pw + pulse * (0.7 + 3.4 * pw))
    + onSpoke * band(side, 0.2) * (0.25 + 1.2 * pw + pulse * 2.0)
    + ring * (0.12 + ringPulse * 2.4) + band(r - ${OUTER}.0, 0.16) * 0.35 + thin * (0.12 + pw * 0.8) + bus * 0.9;`;

const FLOOR_LIGHT = /* glsl */ `
  totalEmissiveRadiance += vec3(0.10, 0.78, 0.74) * gleam * uCore;
  if (uHasMirror > 0.5) {
    vec4 mp = uMirror * vec4(vW, 1.0); vec2 muv = mp.xy / mp.w;
    float lod = mix(1.1, 2.6, pale) + s2.g * 1.4;
    vec2 px = 1.6 * exp2(lod) / vec2(textureSize(tMirror, 0)); muv += (vec2(s2.g, s1.g) - 0.3) * 0.006;
    vec3 rf = 0.25 * (textureLod(tMirror, muv + px * vec2(0.4, 0.15), lod).rgb + textureLod(tMirror, muv + px * vec2(-0.15, 0.4), lod).rgb
      + textureLod(tMirror, muv + px * vec2(-0.4, -0.15), lod).rgb + textureLod(tMirror, muv + px * vec2(0.15, -0.4), lod).rgb);
    float fr = 0.05 + 0.95 * pow(1.0 - clamp(normalize(cameraPosition - vW).y, 0.0, 1.0), 4.0);
    totalEmissiveRadiance += min(rf, vec3(4.0)) * mix(fr * 1.1 + 0.10, fr * 0.6 + 0.02, pale) * (1.0 - chan);
  }`;

const SEA_FRAGMENT = /* glsl */ `
  varying vec3 vW; uniform sampler2D tMirror; uniform mat4 uMirror; uniform float uHasMirror, uTime, uCore, uHaze;
  ${HAZE_GLSL}
  ${SKY_GLSL}
  float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 grad(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
    float a = h1(i), b = h1(i + vec2(1, 0)), c = h1(i + vec2(0, 1)), d = h1(i + vec2(1, 1));
    return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
  }
  void main() {
    vec3 v = vW - cameraPosition; float d = length(v); v /= d;
    vec2 p = vW.xz; float calm = 1.0 / (1.0 + d * 0.006);
    vec2 g = grad(p * 0.045 + uTime * vec2(0.05, 0.03)) * 0.5 + grad(p * 0.13 - uTime * vec2(0.09, 0.05)) * 0.34
      + grad(p * 0.37 + uTime * vec2(0.12, -0.16)) * 0.2 * calm + grad(p * 0.9 + uTime * 0.3) * 0.1 * calm;
    vec3 n = normalize(vec3(-g.x * 0.42 * calm, 1.0, -g.y * 0.42 * calm));
    float fr = 0.03 + 0.97 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 5.0);
    vec3 r = reflect(v, n); r.y = abs(r.y);
    vec3 col = skyAt(r);
    col += vec3(0.05, 0.42, 0.46) * hazeAt(vW, vW + r * 500.0, 0.0).y * uCore * 1.1;
    if (uHasMirror > 0.5) {
      vec4 mp = uMirror * vec4(vW, 1.0); vec2 muv = mp.xy / mp.w + n.xz * vec2(0.10, 0.16);
      vec2 e = smoothstep(vec2(0.0), vec2(0.06), muv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - muv);
      vec3 rf = min(textureLod(tMirror, muv, 1.0).rgb, vec3(3.0));
      col = mix(col, max(col, rf), e.x * e.y * step(0.0, mp.w));
    }
    col = vec3(0.0015, 0.006, 0.008) + col * fr;
    // The disc's lit rim spills onto the swell around it.
    float shore = max(length(p) - 118.0, 0.0);
    vec2 away = p / max(length(p), 1.0);
    float facing = clamp(0.35 - dot(n.xz, away) * 2.4, 0.0, 1.5);
    // Slow rings of light run out from it, broken up by the water.
    float ripple = pow(0.5 + 0.5 * sin(shore * 0.16 - uTime * 0.55 + (g.x + g.y) * 2.2), 7.0) * exp(-shore * 0.013) * smoothstep(0.0, 12.0, shore);
    col += vec3(0.02, 0.30, 0.30) * uCore * (facing * (exp(-shore * 0.14) * 0.36 + exp(-shore * 0.03) * 0.07) + ripple * 0.26 * (0.4 + facing));
    vec2 hz = hazeAt(cameraPosition, vW, uHaze);
    // Far off, water and sky meet in the same colour.
    vec3 rest = mix(vec3(0.008, 0.026, 0.033), skyAt(vec3(v.x, 0.004, v.z)) * 0.8, smoothstep(250.0, 900.0, d));
    col = mix(col, rest, max(hz.x, smoothstep(300.0, 1200.0, d))) + vec3(0.05, 0.42, 0.46) * hz.y * uCore * 0.55;
    gl_FragColor = vec4(col, 1.0);
  }`;

export const HAZE = 0.0042;

export class World {
  scene = new THREE.Scene();
  mirror: Mirror;
  /** Shadowed key light; it follows whatever the camera is looking at. */
  key = new THREE.DirectionalLight('#d3e9f0', 2.4);
  accent = new THREE.PointLight('#8fe3dc', 0, 60, 1.6);
  warm = new THREE.PointLight('#ffb070', 0, 46, 1.7);
  /** Light escaping from inside the figure. */
  inner = new THREE.PointLight('#3fe6dc', 0, 90, 1.7);
  back = new THREE.PointLight('#2aa7c4', 0, 120, 1.7);
  floor: THREE.Mesh;
  sky: Sky;
  motes: ReturnType<typeof dust>;
  sea: THREE.Mesh;
  private dome: THREE.Mesh;

  constructor(renderer: THREE.WebGLRenderer, stone: THREE.Texture, quality: Quality, count: number = COUNT) {
    const { scene, key } = this;
    scene.fog = new THREE.Fog(new THREE.Color(0.008, 0.026, 0.033), 0, HAZE);
    this.sky = new Sky(quality);
    this.motes = dust({ high: 2600, medium: 1400, low: 600 }[quality.tier]);
    scene.add(this.motes.points);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), skyMaterial(this.sky));
    // Nearest first, so nothing is worked out that ends up hidden.
    this.dome.renderOrder = 3;
    scene.add(this.dome);
    scene.environment = this.environment(renderer);
    scene.environmentIntensity = 0.55;

    key.castShadow = quality.shadow > 0;
    key.shadow.mapSize.setScalar(quality.shadow || 512);
    key.shadow.radius = 5;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.05;
    this.inner.position.set(16, 27, 14);
    this.back.position.set(-22, 34, -26);
    scene.add(key, key.target, this.accent, this.warm, this.inner, this.back);

    this.mirror = new Mirror(quality.reflection);
    slim(renderer, this.mirror.target);
    const shared = {
      tMirror: { value: this.mirror.target.texture }, uMirror: { value: this.mirror.matrix },
      uHasMirror: { value: this.mirror.enabled ? 1 : 0 }, uTime: G.time, uCore: G.core,
    };

    const fm = new THREE.MeshStandardMaterial();
    fm.customProgramCacheKey = () => `floor-${count}`;
    fm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uStone: { value: stone }, uPowerAll: G.power });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\n varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${floorPars(count)}`)
        .replace('#include <map_fragment>', floorAlbedo(count))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.16, 0.34, pale), 0.35, lip);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = lip;')
        .replace('#include <emissivemap_fragment>', FLOOR_LIGHT)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.04;')
        // The live mirror replaces the environment's softboxes, which read as coloured sheets here.
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= uHasMirror > 0.5 ? 0.0 : 0.22;');
    };
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(DISC, 160).rotateX(-Math.PI / 2), fm);
    this.floor.receiveShadow = true;

    this.sea = new THREE.Mesh(
      new THREE.CircleGeometry(1300, 96).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uHaze: { value: HAZE }, tSky: { value: this.sky.target.texture } },
        vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
        fragmentShader: SEA_FRAGMENT,
      }),
    );
    this.sea.position.y = SEA;
    this.floor.renderOrder = 1;
    this.sea.renderOrder = 2;
    scene.add(this.floor, this.sea);
  }

  /** What polished surfaces reflect: a dark room with the machine's glow and two softboxes. */
  private environment(renderer: THREE.WebGLRenderer) {
    const s = new THREE.Scene();
    const add = (color: string, gain: number, w: number, h: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    s.background = new THREE.Color(0.018, 0.03, 0.035);
    add('#bfe4ee', 7, 9, 3, -6, 9, 5);
    add('#a8c8cd', 3.4, 2, 12, 10, 2, 3);
    add('#86a9b2', 1.8, 14, 4, 0, 3, -11);
    add('#ffc89c', 3.4, 1.2, 5, -9, 1, -5);
    add('#d9f2f5', 3, 0.6, 14, 4, 5, 10);
    const pm = new THREE.PMREMGenerator(renderer);
    const t = pm.fromScene(s, 0.03, 0.1, 100).texture;
    pm.dispose();
    return t;
  }

  aim(target: THREE.Vector3, dir: THREE.Vector3, radius: number) {
    const { key } = this;
    key.target.position.copy(target);
    key.position.copy(target).addScaledVector(dir, radius * 2.4);
    const c = key.shadow.camera;
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.near = 1;
    c.far = radius * 5;
    c.updateProjectionMatrix();
  }

  dispose() {
    this.sky.dispose();
    this.mirror.dispose();
    this.motes.dispose();
    this.scene.environment?.dispose();
    for (const m of [this.dome, this.floor, this.sea]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
