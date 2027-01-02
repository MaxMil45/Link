/** Owns the renderer, the frame loop, and which exhibit is awake. */
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, NoiseEffect, BlendFunction, FXAAEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { loadAssets, type Assets } from './assets';
import { bake } from './bake';
import { Director } from './director';
import { Figure } from './figure';
import { Materials } from './materials';
import { G, RING, angleOf, clamp, lerp, setPowerCount, slim, smooth, type Exhibit, type Quality } from './shared';
import { LightEffect } from './post';
import { World } from './world';
import { resolveExhibits } from './exhibits';
import type { ExhibitDef } from './exhibits/kit';

export const QUALITY: Record<Quality['tier'], Quality> = {
  high: { tier: 'high', dpr: 1.5, shadow: 2048, reflection: 0.5, msaa: 4, light: 2 },
  medium: { tier: 'medium', dpr: 1, shadow: 1024, reflection: 0.25, msaa: 0, light: 3 },
  low: { tier: 'low', dpr: 1, shadow: 512, reflection: 0.2, msaa: 0, light: 0 },
};

export function pickQuality(gl: WebGL2RenderingContext): Quality {
  const forced = new URLSearchParams(location.search).get('quality');
  if (forced === 'high' || forced === 'medium' || forced === 'low') return QUALITY[forced];
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  const touch = matchMedia('(pointer: coarse)').matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (touch) return memory <= 4 ? QUALITY.low : { ...QUALITY.medium, dpr: 1.4, light: 0 };
  if (/swiftshader|llvmpipe|basic render/i.test(gpu) || memory <= 4) return QUALITY.low;
  return /nvidia|geforce|radeon (rx|pro)|apple m\d|arc/i.test(gpu) ? QUALITY.high : QUALITY.medium;
}

/** Seconds a flight to the next exhibit takes. */
const GLIDE = 4.8;
/** Fastest the camera follows a scroll, in stops a second. */
const PACE = 0.5;
/** Starts and ends at rest, with no jolt in between. */
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The same angle, turned by whole circles to lie closest to `to`. */
const nearest = (angle: number, to: number) => angle - Math.round((angle - to) / (Math.PI * 2)) * Math.PI * 2;

/** Scratch values, so that running frames leaves nothing behind to be cleaned up. */
const UP = new THREE.Vector3(0, 1, 0);
const [t1, t2, t3, t4] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
const view = new THREE.Matrix4();

export class Stage {
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(34, 1, 0.5, 2600);
  /** Position on the route, as shown and as asked for. */
  shown = 0;
  wanted = 0;
  pointer = new THREE.Vector2();
  stats = { frames: 0, dpr: 1, tier: '' };

  private quality: Quality;
  private composer!: EffectComposer;
  private bloom!: BloomEffect;
  private lighting: LightEffect | null = null;
  private world!: World;
  private figure!: Figure;
  private director!: Director;
  private defs: ExhibitDef[];
  private exhibits: Exhibit[] = [];
  private wokeAt: (number | null)[];
  private leap: { from: THREE.Vector3; look: THREE.Vector3; speed: THREE.Vector3; turn: THREE.Vector3; shift: [number, number]; sweep: number; origin: number; t: number; time: number } | null = null;
  private glide: { from: number; t: number } | null = null;
  /** The camera's path before sway is added, and how fast it and the look-at point are moving. */
  private path = new THREE.Vector3();
  private speed = new THREE.Vector3();
  private turn = new THREE.Vector3();
  private shift: [number, number] = [0, 0];
  private opened = 0;
  private started = 0;
  private raf = 0;
  private last = 0;
  /** Recent frame times, and what has been given up to keep them short. */
  private times: number[] = [];
  private savings: { drop(): void; restore(): void }[] = [];
  private saved = 0;
  private worst = 0;
  private calm = 0;
  /** Tries left at taking something back; only a try that has to be undone uses one up. */
  private climbs = 2;
  private climbed = false;
  private dpr = 1;
  private size = new THREE.Vector2(1, 1);
  private sway = new THREE.Vector2();
  private look = new THREE.Vector3();
  /** Set while capturing stills: freezes the pointer sway and quality changes. */
  still = false;

  /** Called after each picture, for page elements that follow the scene. */
  onDraw?: () => void;

  /** Start fetching 3D models and textures before WebGL context setup finishes. */
  static preload(onProgress: (done: number) => void) {
    return loadAssets(onProgress);
  }

  constructor(private canvas: HTMLCanvasElement, exhibitIds?: readonly string[]) {
    this.defs = resolveExhibits(exhibitIds);
    this.wokeAt = new Array<number | null>(this.defs.length).fill(null);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.quality = pickQuality(this.renderer.getContext() as WebGL2RenderingContext);
    this.stats.tier = this.quality.tier;
    this.renderer.shadowMap.enabled = this.quality.shadow > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    // Nearest first, so nothing is worked out that ends up hidden; then by surface.
    this.renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z || (a.material?.id ?? 0) - (b.material?.id ?? 0) || a.id - b.id);
    // Reading compile logs waits for the GPU; only worth it while developing.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
  }

  async load(onProgress: (done: number) => void, fontsReady: Promise<unknown> = Promise.resolve(), preloaded?: Promise<Assets>) {
    const assets = await (preloaded ?? loadAssets(onProgress));
    const { renderer, quality } = this;
    const mats = new Materials(assets.stone, quality.tier === 'high' ? 8 : 4);
    await new Promise((r) => setTimeout(r));
    setPowerCount(this.defs.length);
    this.world = new World(renderer, assets.stone, quality, this.defs.length);
    const { scene } = this.world;
    // The scene is drawn several times a frame but only moves once.
    scene.matrixWorldAutoUpdate = false;
    mats.reflect(scene.environment);
    this.figure = new Figure(assets, mats);
    scene.add(this.figure.group);

    // Exhibits draw text onto canvas textures; wait for webfonts only once they are needed.
    await fontsReady;

    // Building takes a moment; hand the page back between pieces so scrolling stays smooth.
    const breathe = () => new Promise((r) => setTimeout(r));
    for (const [i, make] of this.defs.entries()) {
      await breathe();
      const power = { value: 0 };
      const { exhibit } = make.create({ assets, mats, power, quality, world: this.world });
      await breathe();
      bake(exhibit.group, exhibit.movers, mats);
      const a = angleOf(i, this.defs.length);
      exhibit.group.position.set(Math.sin(a) * RING, 0, Math.cos(a) * RING);
      exhibit.group.rotation.y = a;
      scene.add(exhibit.group);
      this.exhibits.push(exhibit);
      this.powers.push(power);
      exhibit.update(make.poster, 0, 0.4);
    }
    await breathe();
    this.director = new Director(this.defs.map((e) => e.framing));

    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: quality.msaa });
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.5, intensity: 0.62, radius: 0.68, levels: quality.tier === 'high' ? 8 : 6 });
    // Picking out the bright parts at half size already averages every pixel.
    this.bloom.luminancePass.resolution.scale = 0.5;
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: true });
    grain.blendMode.opacity.value = 0.08;
    this.lighting = quality.light ? new LightEffect(this.camera, quality) : null;
    const effects = [...(this.lighting ? [this.lighting] : []), this.bloom, new VignetteEffect({ offset: 0.22, darkness: 0.62 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), grain];
    const finish = new EffectPass(this.camera, ...effects);
    // Dark gradients would otherwise show as bands.
    finish.dithering = true;
    this.composer.addPass(finish);
    if (!quality.msaa) this.composer.addPass(new EffectPass(this.camera, new FXAAEffect()));
    const { downsamplingMipmaps, upsamplingMipmaps } = this.bloom.mipmapBlurPass as unknown as Record<string, THREE.WebGLRenderTarget[]>;
    slim(renderer, this.composer.inputBuffer, ...downsamplingMipmaps!, ...upsamplingMipmaps!, ...(this.lighting?.rays ?? []));
    if (!quality.msaa) {
      // Past the finish the picture has its final colours; it needs no more depth than the screen.
      const { texture } = this.composer.outputBuffer;
      texture.type = THREE.UnsignedByteType;
      texture.colorSpace = THREE.SRGBColorSpace;
    }
    this.plan();

    this.resize();
    G.core.value = 1;
    this.place(0);
    // Compile against the kind of target the scene is drawn to; programs differ by output colour
    // space, and any built twice would block the page on the first frame.
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    renderer.setRenderTarget(target);
    const compiled = renderer.compileAsync(scene, this.camera);
    renderer.setRenderTarget(null);
    await compiled;
    target.dispose();
    await this.warm(breathe);
  }

  /** Draw every exhibit once, out of sight, so nothing has to be handed to the GPU mid-flight. */
  private async warm(breathe: () => Promise<unknown>) {
    const { shown, still } = this;
    this.still = true;
    const groups = this.exhibits.map((e) => e.group);
    groups.forEach((g) => (g.visible = false));
    for (let i = 0; i <= this.defs.length; i++) {
      const root = i ? groups[i - 1]! : this.figure.group;
      const was: [THREE.Object3D, boolean, boolean][] = [];
      root.traverse((o) => {
        was.push([o, o.visible || o === root, o.frustumCulled]);
        o.visible = true;
        o.frustumCulled = false;
      });
      this.shown = i;
      this.place(i);
      this.draw();
      for (const [o, visible, culled] of was) {
        o.visible = visible;
        o.frustumCulled = culled;
      }
      root.visible = i === 0;
      await breathe();
    }
    groups.forEach((g) => (g.visible = true));
    this.shown = shown;
    this.still = still;
    this.place(shown);
  }
  private powers: { value: number }[] = [];

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.dpr = Math.min(this.dpr === 1 && !this.stats.frames ? this.quality.dpr : this.dpr, window.devicePixelRatio || 1, this.quality.dpr);
    this.size.set(w, h);
    this.renderer.setPixelRatio(this.dpr);
    this.composer?.setSize(w, h, false);
    this.world?.mirror.resize(w * this.dpr, h * this.dpr);
    if (this.world) this.world.motes.uHeight.value = h * this.dpr * 0.5;
    this.camera.aspect = w / h;
    this.stats.dpr = this.dpr;
  }

  private get stops() {
    return this.defs.length + 2;
  }

  /**
   * Ask for a point on the route. Scrolling is followed; a jump becomes one slow flight, along
   * the outer channel to a neighbour or straight across to anything further.
   */
  go(s: number) {
    const target = clamp(s, 0, this.stops - 1);
    const jump = Math.abs(target - this.wanted) > 0.5;
    const far = Math.abs(target - this.shown) > 1.35;
    if (!this.still && (jump || (far && !this.leap))) {
      const moving = this.leap !== null || this.glide !== null || Math.abs(this.wanted - this.shown) > 0.05;
      if (far || moving) this.takeOff(target);
      else this.glide = { from: this.shown, t: 0 };
    }
    this.wanted = target;
  }

  /** Fly straight to a stop from wherever the camera is, keeping the speed it already has. */
  private takeOff(target: number) {
    const from = this.path.clone();
    this.director.at(target, this.camera.aspect);
    const to = this.director.position;
    const sweep = nearest(Math.atan2(to.x, to.z) - Math.atan2(from.x, from.z), 0);
    const length = Math.hypot(sweep * Math.hypot(to.x, to.z), to.y - from.y);
    this.leap = {
      from, look: this.look.clone(), speed: this.speed.clone(), turn: this.turn.clone(), shift: [...this.shift], sweep,
      origin: this.leap && this.leap.t > 0.45 ? this.shown : (this.leap?.origin ?? this.shown),
      t: 0, time: clamp(3.4 + length / 80, 4.6, 7.5),
    };
    this.glide = null;
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    this.started ||= this.last;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      this.last = now;
      this.adapt(dt);
      this.frame(Math.min(dt, 0.05));
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    // Nobody is watching the rest of a flight; be there on return.
    if (this.leap || this.glide) {
      this.leap = this.glide = null;
      this.shown = this.wanted;
    }
  }

  action(i: number) {
    return this.exhibits[i]?.action?.();
  }

  /** What can be given up when frames run long, least noticed first. */
  private plan() {
    const { lighting, quality } = this;
    if (lighting) this.savings.push({ drop: () => (lighting.enabled = false), restore: () => (lighting.enabled = true) });
    const least = matchMedia('(pointer: coarse)').matches ? 0.95 : 0.7;
    let from = Math.min(quality.dpr, window.devicePixelRatio || 1);
    while (from > least) {
      const [high, low] = [from, Math.max(least, from * 0.86)];
      this.savings.push({ drop: () => this.sharpness(low), restore: () => this.sharpness(high) });
      from = low;
    }
    const { mirror, sea } = this.world;
    if (!mirror.enabled) return;
    const reflect = (on: boolean) => {
      mirror.enabled = on;
      (sea.material as THREE.ShaderMaterial).uniforms.uHasMirror!.value = on ? 1 : 0;
      if (on) mirror.resize(this.size.x * this.dpr, this.size.y * this.dpr);
    };
    this.savings.push({ drop: () => reflect(false), restore: () => reflect(true) });
  }

  private sharpness(dpr: number) {
    this.dpr = dpr;
    this.resize();
  }

  /** Give something up as soon as frames run long, and take it back once there is time to spare. */
  private adapt(dt: number) {
    if (this.still || dt > 0.25) return;
    this.times.push(dt);
    const { times, savings } = this;
    if (times.length < 30 && (times.length < 12 || times.reduce((a, b) => a + b, 0) < 0.6)) return;
    // The odd hiccup is not a reason to look worse.
    times.sort((a, b) => a - b).length -= 2;
    const average = times.reduce((a, b) => a + b, 0) / times.length;
    times.length = 0;
    if (average > 0.0185) {
      this.calm = 0;
      if (this.climbed) this.climbs--;
      this.climbed = false;
      this.worst = this.saved ? Math.max(this.worst, average) : average;
      if (this.saved < savings.length) savings[this.saved++]!.drop();
      else if (savings.length && average > this.worst * 0.9) {
        // None of it helped, so the limit is elsewhere (a phone saving power, say). Look good instead.
        while (this.saved) savings[--this.saved]!.restore();
        savings.length = 0;
      }
    } else if (this.saved && this.climbs) {
      this.calm += average * 30;
      const resting = !this.leap && !this.glide && this.shown === this.wanted;
      if (this.calm < 10 || !resting) return;
      this.calm = 0;
      this.climbed = true;
      savings[--this.saved]!.restore();
    }
  }

  private place(s: number) {
    const { director, camera } = this;
    director.at(s, camera.aspect);
    let { shiftX, shiftY } = director;
    camera.position.copy(director.position);
    this.look.copy(director.look);
    if (this.leap) {
      const l = this.leap;
      const e = ease(clamp(l.t));
      // Momentum from before the flight fades over its first second or so.
      const coast = 0.6 * (1 - Math.exp((-l.t * l.time) / 0.6));
      const from = t1.copy(l.from).addScaledVector(l.speed, coast);
      // Orbit the figure rather than crossing it, rising on the way.
      const to = director.position;
      const a = Math.atan2(from.x, from.z);
      l.sweep = nearest(Math.atan2(to.x, to.z) - a, l.sweep);
      const angle = a + l.sweep * e;
      const out = lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), e);
      const lift = Math.sin(e * Math.PI) ** 2 * Math.min(34, 4 + Math.abs(l.sweep) * 14);
      camera.position.set(Math.sin(angle) * out, lerp(from.y, to.y, e) + lift, Math.cos(angle) * out);
      this.look.lerpVectors(t2.copy(l.look).addScaledVector(l.turn, coast), director.look, e);
      shiftX = lerp(l.shift[0], shiftX, e);
      shiftY = lerp(l.shift[1], shiftY, e);
    }
    this.path.copy(camera.position);
    this.shift[0] = shiftX;
    this.shift[1] = shiftY;
    if (!this.still) {
      const d = camera.position.distanceTo(this.look);
      const side = t1.subVectors(camera.position, this.look).cross(camera.up).normalize();
      const t = G.time.value;
      camera.position.addScaledVector(side, d * (this.sway.x * -0.035 + Math.sin(t * 0.21) * 0.006));
      camera.position.y += d * (this.sway.y * 0.02 + Math.sin(t * 0.27) * 0.004);
    }
    camera.lookAt(this.look);
    const { x: w, y: h } = this.size;
    camera.setViewOffset(w, h, -shiftX * w, shiftY * h, w, h);
    camera.updateMatrixWorld();
  }

  /** Advance the world by `dt` seconds and draw it. */
  frame(dt: number) {
    G.time.value += dt;
    this.stats.frames++;
    this.sway.lerp(this.pointer, 1 - Math.exp(-dt * 2.5));
    if (this.leap) {
      this.leap.t += dt / this.leap.time;
      this.shown = this.wanted;
      if (this.leap.t >= 1) this.leap = null;
    } else if (this.glide) {
      this.glide.t += dt / GLIDE;
      this.shown = lerp(this.glide.from, this.wanted, ease(clamp(this.glide.t)));
      if (this.glide.t >= 1) this.glide = null;
    } else {
      this.shown += clamp((this.wanted - this.shown) * (1 - Math.exp(-dt * 3.2)), -PACE * dt, PACE * dt);
      if (Math.abs(this.wanted - this.shown) < 0.0004) this.shown = this.wanted;
    }
    this.opened = Math.min(1, this.opened + dt / 3.6);
    const [path, look] = [t3.copy(this.path), t4.copy(this.look)];
    this.place(this.shown);
    if (dt > 0) {
      this.speed.subVectors(this.path, path).divideScalar(dt);
      this.turn.subVectors(this.look, look).divideScalar(dt);
    }
    this.light(dt);
    this.figure.update(this.opened);
    this.draw();
  }

  private focus = -2;
  private keyLevel = 0;

  private light(dt: number) {
    const { world } = this;
    // The exhibit being left keeps its light until the camera is well away.
    const leaving = this.leap !== null && this.leap.t < 0.4;
    const shown = leaving ? this.leap!.origin : this.shown;
    const near = Math.round(shown);
    const settled = this.leap && !leaving ? clamp((this.leap.t - 0.55) / 0.45) : 1;
    const travel = Math.abs(shown - near) * 2;
    const ends = 1 - Math.min(1, Math.min(Math.abs(shown), Math.abs(shown - (this.stops - 1))) / 0.5);
    G.core.value = 0.25 + 0.75 * smooth(this.opened, 0.05, 0.6);
    (world.scene.fog as THREE.Fog).near = 0.55 * G.core.value;
    // Step the figure back into the haze while an exhibit has the stage.
    const lead = 0.28 + 0.72 * ends;
    world.inner.intensity = 620 * G.core.value * lead;
    world.back.intensity = 900 * lead;

    this.exhibits.forEach((e, i) => {
      const d = Math.abs(shown - (i + 1));
      const target = Math.max(smooth(1 - (d - 0.12) / 0.5) * settled, 0.3 + ends * 0.35);
      const p = this.powers[i]!;
      p.value += (target - p.value) * (1 - Math.exp(-dt * 3.2));
      G.power.value[i] = p.value;
      if (d < 0.32 && settled > 0.4 && this.wokeAt[i] === null) this.wokeAt[i] = G.time.value;
      if (d > 0.9) this.wokeAt[i] = null;
      const awake = this.wokeAt[i];
      e.group.visible = d < 1.6 || near === 0 || near >= this.stops - 1 || this.leap !== null || this.inView(e.group);
      if (awake !== null && awake !== undefined) e.update(G.time.value - awake, dt, p.value);
    });

    // The key light belongs to one subject at a time and changes hands in mid-flight.
    if (near !== this.focus) {
      this.keyLevel -= dt * 4;
      if (this.keyLevel <= 0.05 || this.focus === -2) this.focus = near;
    } else {
      this.keyLevel += (1 - travel * 0.75 - this.keyLevel) * (1 - Math.exp(-dt * 4));
    }
    const lit = clamp(this.keyLevel);
    const at = this.focus - 1;
    if (at >= 0 && at < this.defs.length) {
      const a = angleOf(at, this.defs.length);
      const f = this.defs[at]!;
      const base = t1.set(0, 0, RING).applyAxisAngle(UP, a);
      const turn = (at: readonly [number, number, number]) => t2.set(...at).applyAxisAngle(UP, a);
      world.aim(t3.copy(base).setY(6), turn(f.key).normalize(), 21);
      world.key.intensity = 1.9 * lit;
      world.accent.position.copy(base).add(turn(f.accent));
      world.accent.intensity = 70 * lit;
      world.warm.position.copy(base).add(turn(f.warm));
      world.warm.intensity = 90 * lit;
    } else {
      world.aim(t1.set(0, 24, 0), t2.set(-0.62, 0.62, 0.72).normalize(), 44);
      world.key.intensity = 2.7 * lit;
      world.accent.intensity = 0;
      world.warm.position.set(-20, 10, 30);
      world.warm.intensity = 200 * lit;
    }
  }

  private frustum = new THREE.Frustum();
  private sphere = new THREE.Sphere();
  private inView(o: THREE.Object3D) {
    this.frustum.setFromProjectionMatrix(view.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    this.sphere.center.copy(o.position).setY(8);
    this.sphere.radius = 18;
    return this.frustum.intersectsSphere(this.sphere);
  }

  /** What the mirror leaves out: itself, and on lesser hardware exhibits too far off to make a difference. */
  private unreflected() {
    const { world, hidden } = this;
    hidden.length = 0;
    hidden.push(world.floor, world.sea, world.motes.points);
    if (this.quality.tier !== 'high') {
      for (const { group } of this.exhibits) if (group.position.distanceTo(this.camera.position) > 110) hidden.push(group);
    }
    return hidden;
  }
  private hidden: THREE.Object3D[] = [];

  /** True for the part of a flight before its destination comes into view. */
  get flying() {
    return (this.leap?.t ?? this.glide?.t ?? 1) < 0.62;
  }

  /** How close the camera is to a stop, 0 to 1, including while flying straight to it. */
  visibleAt(stop: number) {
    const near = clamp(1 - Math.abs(this.shown - stop));
    return this.leap ? near * clamp(this.leap.t) : near;
  }

  /** Where the space above exhibit `i` falls on the page, in CSS pixels. */
  above(i: number) {
    const v = this.exhibits[i]!.group.position.clone().setY(17).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.size.x, y: (0.5 - v.y * 0.5) * this.size.y };
  }

  private draw() {
    const { renderer, world, camera } = this;
    renderer.info.reset();
    world.scene.updateMatrixWorld();
    const i = Math.round(this.shown) - 1;
    this.exhibits[i]?.render?.(renderer, world.scene);
    // Below the top tier, shadows and reflections take turns: each is one frame old at most.
    const every = this.still || this.quality.tier === 'high';
    const odd = this.stats.frames % 2 === 1;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = every || odd;
    // The sky moves too slowly to need every frame.
    if (this.still || this.stats.frames % 4 === 1) world.sky.render(renderer);
    if (every || !odd) world.mirror.render(renderer, world.scene, camera, this.unreflected());
    this.composer.render();
    this.onDraw?.();
  }

  /** For stills and tests: settle at a stop, `seconds` after it woke, and draw. */
  settle(s: number, seconds: number) {
    this.still = true;
    this.leap = this.glide = null;
    this.wanted = this.shown = s;
    this.wokeAt.fill(null);
    this.opened = 1;
    for (let t = 0; t < seconds; t += 1 / 30) {
      G.time.value += 1 / 30;
      this.place(s);
      this.light(1 / 30);
    }
    this.figure.update(1);
    this.draw();
  }

  dispose() {
    this.stop();
    this.onDraw = undefined;
    this.composer?.dispose();
    this.world?.dispose();
    this.renderer.dispose();
  }
}
