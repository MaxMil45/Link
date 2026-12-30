/**
 * SmartDoorBell: a doorway, the camera beside it, and what that camera sees. Its
 * field of view is drawn in light, the porch and door zones wake as someone enters
 * them, and a detection box closes on the visitor. The screen is a real render from
 * the camera's position.
 */
import * as THREE from 'three';
import { beam, light } from '../materials';
import { BRONZE, G, ICE, TEAL, clamp, easeOut, smooth } from '../shared';
import { V, box, cyl, dais, joined, rbox, solid, strand, turned, type ExhibitDef } from './kit';

const TURN = 0.98; // the doorway faces right, across the exhibit
const DOOR = V(-8.6, 1.2, -4.6);
const FACING = V(Math.sin(TURN), 0, Math.cos(TURN));
const ACROSS = V(Math.cos(TURN), 0, -Math.sin(TURN));
const EYE = DOOR.clone().addScaledVector(FACING, 1.75).addScaledVector(ACROSS, 3.55).setY(8.1);
const TALL = 8.2;
const FOV = 50;
const ASPECT = 16 / 9;
const REACH = 21;
const PERIOD = 15;

export const doorbell: ExhibitDef = {
  framing: { pos: [2, 11.5, 43], look: [0.4, 8, -1], tall: 1.98 },
  poster: 6.2,
  key: [0.55, 0.9, 0.75],
  accent: [6, 9, 4],
  warm: [-5, 9, 1],
  create(c) {
    const { mats, power, assets, quality } = c;
    const group = new THREE.Group();
    group.add(dais(c, 15.6, 1.2));
    const marble = mats.marble({ scale: 0.1, roughness: 0.34 });

    // ----- the doorway
    const porch = new THREE.Group();
    porch.position.copy(DOOR);
    porch.rotation.y = TURN;
    group.add(porch);
    const column = (x: number) => [
      turned([[0.72, 0.6], [0.72, 0.85], [0.6, 1.0], [0.52, 1.15], [0.45, 9.1], [0.56, 9.25], [0.66, 9.5], [0.74, 9.6], [0, 9.6]], 32).translate(x, 0, 1.2),
      box(1.7, 0.6, 1.7, x, 0.3, 1.2), box(1.6, 0.3, 1.6, x, 9.75, 1.2),
    ];
    const gable = new THREE.Shape([new THREE.Vector2(-5.4, 0), new THREE.Vector2(5.4, 0), new THREE.Vector2(0, 2.3)]);
    const tympanum = new THREE.ExtrudeGeometry(gable, { depth: 2.4, bevelEnabled: false }).translate(0, 11.5, -0.6);
    const arch = new THREE.Shape([new THREE.Vector2(-5, 0), new THREE.Vector2(5, 0), new THREE.Vector2(5, 10), new THREE.Vector2(-5, 10)]);
    const hole = new THREE.Path();
    hole.moveTo(-1.95, 0.35);
    hole.lineTo(1.95, 0.35);
    hole.lineTo(1.95, 6.9);
    hole.absarc(0, 6.9, 1.95, 0, Math.PI, false);
    hole.lineTo(-1.95, 0.35);
    arch.holes.push(hole);
    const wall = new THREE.ExtrudeGeometry(arch, { depth: 1.1, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -0.9);
    solid([wall, ...column(-4.05), ...column(4.05), box(10.4, 1.0, 2.7, 0, 10.4, 0.7), box(11, 0.5, 3.2, 0, 11.15, 0.75), tympanum, box(7.4, 0.35, 3.4, 0, 0.17, 1.4), box(8.6, 0.18, 4.6, 0, 0.09, 1.6)], marble, porch);
    const panels = [[-0.92, 1.25, 1.35, 1.5], [0.92, 1.25, 1.35, 1.5], [-0.92, 3.9, 1.35, 2.9], [0.92, 3.9, 1.35, 2.9], [-0.92, 6.0, 1.35, 0.7], [0.92, 6.0, 1.35, 0.7]] as const;
    solid([box(3.9, 6.5, 0.25, 0, 3.6, -0.55), ...panels.map(([x, y, w, h]) => rbox(w, h, 0.16, 0.05, x, y, -0.4))], mats.gloss, porch);
    solid([new THREE.SphereGeometry(0.17, 20, 14).translate(1.55, 3.5, -0.2), box(1.1, 0.22, 0.1, 0, 2.55, -0.32), new THREE.TorusGeometry(0.28, 0.06, 8, 24).translate(0, 4.6, -0.24), ...[0.5, 1.05, 1.57, 2.09, 2.64].map((a) => box(0.05, 1.8, 0.1, 0, 0.95, 0).rotateZ(a - Math.PI / 2).translate(0, 6.95, -0.45)), box(3.9, 0.14, 0.3, 0, 6.9, -0.45)], mats.bronze, porch);
    porch.add(new THREE.Mesh(new THREE.CircleGeometry(1.92, 40, 0, Math.PI).translate(0, 6.95, -0.6), light(BRONZE, 0.55, power)));

    // ----- the camera itself
    const unit = new THREE.Group();
    unit.position.copy(EYE);
    group.add(unit);
    const aimAt = DOOR.clone().addScaledVector(FACING, 14).setY(5.9);
    const eye = new THREE.PerspectiveCamera(FOV, ASPECT, 0.4, 260);
    eye.position.copy(EYE);
    group.add(eye);
    unit.lookAt(aimAt);
    eye.up.set(0, 1, 0);
    solid([cyl(0.5, 0.5, 1.5, 0, 0, 0, 32).rotateX(Math.PI / 2).translate(0, 0, -0.55), box(0.24, 0.24, 1.3, 0.0, -0.1, -1.5)], mats.steel, unit);
    solid(cyl(0.56, 0.56, 0.34, 0, 0, 0, 32).rotateX(Math.PI / 2).translate(0, 0, 0.12), mats.dark, unit);
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 40).translate(0, 0, 0.3), light(TEAL, 4, power));
    unit.add(lens, new THREE.Mesh(new THREE.CircleGeometry(0.28, 32).translate(0, 0, 0.3), mats.gloss));

    // ----- its field of view, cut off by the floor it stands above
    const hh = Math.tan((FOV * Math.PI) / 360);
    const hw = hh * ASPECT;
    unit.updateMatrixWorld();
    const corner = (x: number, y: number) => {
      const d = V(x * hw, y * hh, 1).applyQuaternion(unit.quaternion);
      const floor = 1.3;
      const s = d.y < 0 ? Math.min(REACH, (floor - EYE.y) / d.y) : REACH;
      return EYE.clone().addScaledVector(d, s);
    };
    const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const edges = joined([...cs.map((p, i) => strand([EYE, p], 0.028, i, 0, 1)), ...cs.map((p, i) => strand([p, cs[(i + 1) % 4]!], 0.022, 4, 0.95, 1))]);
    const overlay: THREE.Object3D[] = [];
    const wire = new THREE.Mesh(edges, beam({ gain: 1.1, power, vertexPars: 'attribute float aT; varying float vT;', vertex: 'vT = aT;', pars: 'varying float vT;', body: 'a = 0.35 + 1.1 * (1.0 - vT) + 0.8 * pow(fract(vT - uTime * 0.35), 16.0);' }));
    const faces = new THREE.BufferGeometry();
    const tri: number[] = [];
    const along: number[] = [];
    cs.forEach((p, i) => {
      const q = cs[(i + 1) % 4]!;
      tri.push(...EYE.toArray(), ...p.toArray(), ...q.toArray());
      along.push(0, 0, 1, 0, 1, 1);
    });
    faces.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    faces.setAttribute('uv', new THREE.Float32BufferAttribute(along, 2));
    faces.computeVertexNormals();
    const cone = new THREE.Mesh(faces, beam({ gain: 0.085, power, body: 'a = pow(1.0 - vUv.x, 1.3) + 0.12;' }));
    group.add(wire, cone);
    overlay.push(wire, cone);

    // ----- zones on the ground: the porch, and the door
    const zones = [{ from: 5.2, to: 14.5, half: 4.9 }, { from: 2.3, to: 5.0, half: 3.2 }].map((z) => {
      const on = { value: 0.15 };
      const g = new THREE.PlaneGeometry(z.half * 2, z.to - z.from).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, beam({
        color: TEAL, gain: 1, power: on, uniforms: { uHalf: { value: new THREE.Vector2(z.half, (z.to - z.from) / 2) } }, pars: 'uniform vec2 uHalf;',
        body: 'vec2 q = uHalf - abs(vP.xz); float d = min(q.x, q.y); a = smoothstep(0.09, 0.05, d) * 1.4 + 0.10 + smoothstep(0.42, 0.5, abs(fract((vP.x + vP.z) * 0.6) - 0.5)) * 0.10;',
      }));
      m.position.copy(DOOR).addScaledVector(FACING, (z.from + z.to) / 2).setY(1.42 + (z.from < 4 ? 0.02 : 0));
      m.rotation.y = TURN;
      group.add(m);
      overlay.push(m);
      return { ...z, on };
    });

    // ----- the visitor, on a rail
    const from = DOOR.clone().addScaledVector(FACING, 23.5).addScaledVector(ACROSS, 2.2);
    const to = DOOR.clone().addScaledVector(FACING, 8.6).addScaledVector(ACROSS, 0.3);
    const visitor = new THREE.Group();
    group.add(visitor);
    const piece = assets.visitor[0]!;
    piece.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(piece.geometry.attributes.position!.count * 2), 2));
    const statue = solid(piece.geometry, mats.marble({ ao: true, scale: 0.9, roughness: 0.4 }), visitor);
    statue.scale.setScalar(TALL);
    statue.position.y = 0.55;
    statue.rotation.y = TURN + Math.PI;
    solid(turned([[1.75, 0], [1.75, 0.35], [1.6, 0.55], [0, 0.55]], 48), mats.marble({ dark: true, scale: 0.2 }), visitor);
    const rail = [-0.5, 0.5].map((o) => {
      const a = from.clone().addScaledVector(ACROSS, o).setY(1.27);
      const b = to.clone().addScaledVector(ACROSS, o).setY(1.27);
      return new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.07, 6);
    });
    solid(rail, mats.bronze, group);

    // ----- the detection box: brackets that search, then close
    const brackets = new THREE.Group();
    group.add(brackets);
    overlay.push(brackets);
    const lock = { value: 0 };
    const bracketMat = beam({ color: ICE, gain: 1.6, power: lock, body: 'a = 1.0;', depthTest: false });
    const arms: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      arms.push(box(0.36, 0.035, 0.035, x * (1 - 0.18), y, z), box(0.035, 0.22, 0.035, x, y * (1 - 0.11), z), box(0.035, 0.035, 0.36, x, y, z * (1 - 0.18)));
    }
    const cage = new THREE.Mesh(joined(arms), bracketMat);
    brackets.add(cage);

    // ----- the screen: what the camera sees, with the box it found
    const res = quality.tier === 'high' ? [640, 360] : [384, 216];
    const feed = new THREE.WebGLRenderTarget(res[0]!, res[1]!, { type: THREE.HalfFloatType });
    const rect = { value: new THREE.Vector4(0, 0, 0, 0) };
    const clip = { value: 0 };
    const stand = new THREE.Group();
    stand.position.set(8.6, 1.2, -9);
    stand.rotation.y = -0.2;
    group.add(stand);
    solid([rbox(14.4, 0.9, 3.6, 0.12, 0, 0.45, 0), rbox(1.0, 4.4, 1.6, 0.1, -5, 3, 0), rbox(1.0, 4.4, 1.6, 0.1, 5, 3, 0)], marble, stand);
    solid(rbox(14.6, 8.9, 0.7, 0.16, 0, 9.2, 0.1), mats.dark, stand);
    solid([box(14.6, 0.1, 0.8, 0, 13.68, 0.1), box(14.6, 0.1, 0.8, 0, 4.72, 0.1)], mats.bronze, stand);
    solid(box(12.8, 7.2, 0.1, 0, 9.2, -0.28), mats.board({ scale: 0.06, gain: 1.6, power }), stand).castShadow = false;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(13.9, 8.2).translate(0, 9.2, 0.47), new THREE.ShaderMaterial({
      uniforms: { tFeed: { value: feed.texture }, uRect: rect, uLock: lock, uClip: clip, uPower: power, uTime: G.time },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D tFeed; uniform vec4 uRect; uniform float uLock, uClip, uPower, uTime;
        float edge(vec2 p, vec4 r, float w) { vec2 a = p - r.xy, b = r.zw - p; float d = min(min(a.x, b.x), min(a.y, b.y)); return step(-w, d) * step(d, 0.0); }
        void main() {
          vec2 px = vec2(13.9, 8.2); vec3 col = vec3(0.004, 0.012, 0.015);
          vec2 p = vUv * px; float bar = 0.74;
          if (p.y > bar) {
            vec2 u = vec2(vUv.x, (p.y - bar) / (px.y - bar)); vec3 f = texture2D(tFeed, u).rgb;
            float l = dot(f, vec3(0.3, 0.59, 0.11)); col = mix(vec3(l), f, 0.55) * vec3(0.95, 1.15, 1.2) * 0.8 + 0.006;
            vec4 r = vec4(uRect.xy, uRect.zw); vec2 q = u * vec2(px.x, px.y - bar); vec4 rr = r * vec4(px.x, px.y - bar, px.x, px.y - bar);
            vec2 c = min(abs(q - rr.xy), abs(q - rr.zw)); float corner = step(min(c.x, c.y), 0.12) * step(max(c.x, c.y), 1.1);
            float box = edge(q, rr, 0.09); col = mix(col, mix(vec3(0.6, 1.6, 1.6), vec3(1.9, 0.95, 0.32), step(0.95, uLock)), box * (corner + 0.35) * step(0.02, uLock));
          } else {
            // The rolling buffer: seconds kept from before the event, then the saved clip.
            float n = 40.0; float i = floor(vUv.x * n); float cell = step(0.12, fract(vUv.x * n)) * step(0.2, p.y) * step(p.y, 0.56);
            float head = n * 0.62; float kept = step(head - 8.0, i) * step(i, head - 8.0 + uClip * 22.0) * step(0.001, uClip);
            col += cell * mix(vec3(0.03, 0.22, 0.22), vec3(1.3, 0.62, 0.2), kept) * (0.6 + 0.4 * step(i, head));
          }
          gl_FragColor = vec4(col * (0.25 + 0.75 * uPower), 1.0);
        }`,
    }));
    stand.add(screen);
    overlay.push(stand);

    let offset = 0;
    let last = 0;
    let shot = -1;
    const p3 = V();
    const frame = () => {
      // Project the visitor's bounds into the camera's picture.
      let [x0, y0, x1, y1] = [1, 1, -1, -1];
      for (const x of [-1, 1]) for (const y of [0, 1]) for (const z of [-1, 1]) {
        p3.set(x * 1.6, 0.4 + y * (TALL + 0.3), z * 1.6).add(visitor.position);
        group.localToWorld(p3).project(eye);
        x0 = Math.min(x0, p3.x); x1 = Math.max(x1, p3.x); y0 = Math.min(y0, p3.y); y1 = Math.max(y1, p3.y);
      }
      return [clamp(x0 * 0.5 + 0.5, 0.02, 0.98), clamp(y0 * 0.5 + 0.5, 0.03, 0.97), clamp(x1 * 0.5 + 0.5, 0.02, 0.98), clamp(y1 * 0.5 + 0.5, 0.03, 0.97)] as const;
    };

    return {
      exhibit: {
        group,
        movers: [visitor, brackets, cage, stand, eye],
        update(t) {
          last = t;
          const q = (t + offset) % PERIOD;
          const walk = smooth(q, 0.2, 6.8);
          const leave = smooth(q, 11.6, 14.6);
          visitor.position.copy(from).lerp(to, walk * (1 - leave)).setY(1.25);
          const dist = DOOR.distanceTo(V(visitor.position.x, DOOR.y, visitor.position.z));
          const found = clamp((q - 1.9) / 0.9) * (1 - smooth(q, 13, 13.8));
          const tight = easeOut((q - 1.9) / 1.6);
          lock.value = found;
          const loose = 1 + (1 - tight) * 0.9;
          brackets.position.copy(visitor.position).add(V(0, 0.55 + TALL / 2, 0));
          brackets.rotation.y = TURN;
          cage.scale.set(1.75 * loose, (TALL / 2 + 0.25) * (1 + (1 - tight) * 0.25), 1.75 * loose);
          zones.forEach((z) => (z.on.value += ((dist > z.from - 1 && dist < z.to + 0.5 ? 1 : 0.22) * power.value - z.on.value) * 0.08));
          clip.value = clamp((q - 2.8) / 9);
          eye.lookAt(group.localToWorld(aimAt.clone()));
          eye.updateMatrixWorld(true);
          const [x0, y0, x1, y1] = frame();
          const g = (1 - tight) * 0.09;
          rect.value.set(x0 - g, y0 - g, x1 + g, y1 + g);
        },
        render(renderer, scene) {
          // Ten pictures a second, like a camera stream, and never while asleep.
          const n = Math.floor(G.time.value * 10);
          if (n === shot || power.value < 0.3) return;
          shot = n;
          const seen = overlay.map((o) => o.visible);
          overlay.forEach((o) => (o.visible = false));
          renderer.setRenderTarget(feed);
          renderer.clear();
          renderer.render(scene, eye);
          renderer.setRenderTarget(null);
          overlay.forEach((o, i) => (o.visible = seen[i]!));
        },
        action() {
          offset += PERIOD - ((last + offset) % PERIOD);
        },
      },
    };
  },
};
