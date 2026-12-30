/** The colossal bust at the centre: marble sections that part to show the hardware inside. */
import * as THREE from 'three';
import type { Assets } from './assets';
import { bake, fuse } from './bake';
import { solid, turned } from './exhibits/kit';
import { beam, light, sliding, type Materials } from './materials';
import { BRONZE, G, TEAL, easeOut } from './shared';

export const FIGURE_HEIGHT = 46;
const BASE_Y = 3.6;

export class Figure {
  group = new THREE.Group();
  private offsets: THREE.Vector3[] = [];
  /** Where each section is now, read by every surface of the bust. */
  private shifts: THREE.Vector3[] = [];
  private rings: THREE.Group[] = [];

  constructor(assets: Assets, mats: Materials) {
    const H = FIGURE_HEIGHT;
    const body = new THREE.Group();
    body.scale.setScalar(H);
    body.position.y = BASE_Y;
    this.group.add(body);

    const skin = mats.marble({ map: assets.bustColour, normalMap: assets.bustNormal, ao: true, scale: 2.1, roughness: 0.34, scan: true });
    skin.normalScale.set(1.1, 1.1);
    const surfaces: Record<string, THREE.Material> = {
      skin,
      inner: mats.marble({ ao: true, scale: 3, roughness: 0.7, seep: 1.5, color: '#b9bdbb' }),
      cut: mats.marble({ ao: true, scale: 2.6, roughness: 0.2, seep: 0.25 }),
      board: mats.board({ scale: 3.1, ao: true, gain: 4.2 }),
      frame: new THREE.MeshStandardMaterial({ color: '#a9b6ba', roughness: 0.28, metalness: 1, emissive: new THREE.Color(0.02, 0.16, 0.16) }),
    };
    this.offsets = assets.bust.map((p) => p.offset);
    this.shifts = this.offsets.map(() => new THREE.Vector3());
    const shade = sliding(new THREE.MeshDepthMaterial(), this.shifts);
    for (const [name, material] of Object.entries(surfaces)) {
      const parts = assets.bust.filter((p) => p.material === name);
      const wanted = { skin: ['position', 'normal', 'uv', '_ao'], frame: ['position', 'normal'] }[name] ?? ['position', 'normal', '_ao'];
      const geometry = fuse(parts.map((p) => p.geometry), wanted, { name: 'aPart', size: 1, value: (n) => [assets.bust.indexOf(parts[n]!)] });
      geometry.computeBoundingSphere();
      // Room for the sections to part.
      geometry.boundingSphere!.radius += 0.25;
      const mesh = new THREE.Mesh(geometry, sliding(material, this.shifts));
      mesh.customDepthMaterial = shade;
      mesh.castShadow = name !== 'inner';
      mesh.receiveShadow = true;
      body.add(mesh);
    }

    // Bronze rods the sections ride on, and a glass spine of light behind the face.
    const rod = new THREE.CylinderGeometry(0.0035, 0.0035, 0.98, 10).translate(0, 0.6, 0);
    for (const [x, z] of [[0.045, 0.055], [0.05, -0.06], [-0.05, -0.02]] as const) {
      const m = new THREE.Mesh(rod, mats.bronze);
      m.position.set(x, 0, z);
      body.add(m);
    }
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.86, 16).translate(0, 0.6, 0), light(TEAL, 5, G.core));
    spine.position.set(0.055, 0, -0.005);
    body.add(spine);

    // Stepped plinth, with a lit bus ring where the channels begin.
    solid(turned([[23, 0], [23, 1.1], [21, 1.1], [21, 2.2], [19, 2.2], [19, 3.3], [18.4, 3.6], [0, 3.6]], 128), mats.marble({ scale: 0.05, roughness: 0.3 }), this.group);
    for (const [r, y, w] of [[21.02, 1.75, 0.07], [23.02, 0.6, 0.09]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, w, 6, 160).rotateX(Math.PI / 2), light(TEAL, 1.5, G.core));
      ring.position.y = y;
      this.group.add(ring);
    }

    // An astronomer's rings: bronze hoops with lit graduations, tipped to clear the face.
    for (const [r, tiltX, tiltZ, marks] of [[31, 0.46, 0.2, 120], [34.5, 0.36, -0.26, 72]] as const) {
      const tilt = new THREE.Group();
      tilt.position.y = 30;
      tilt.rotation.set(tiltX, 0, tiltZ);
      const ring = new THREE.Group();
      tilt.add(ring);
      solid(new THREE.TorusGeometry(r, 0.13, 8, 200).rotateX(Math.PI / 2), mats.bronze, ring, false);
      const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 1).translate(0, 0, 0.5), light(TEAL, 1.6, G.core), marks);
      for (let i = 0; i < marks; i++) {
        const a = (i / marks) * Math.PI * 2;
        const long = i % 6 === 0 ? 1.5 : 0.6;
        ticks.setMatrixAt(i, new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, 0, r + 0.25)).scale(new THREE.Vector3(1, 1, long)));
      }
      ring.add(ticks);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), light(BRONZE, 2.6, G.core));
      bead.position.x = r;
      ring.add(bead);
      this.group.add(tilt);
      this.rings.push(ring);
    }

    // The light that leaves the opened side.
    const shaft = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 44).translate(15, 0, 0),
      beam({
        color: TEAL, gain: 0.09, power: G.core,
        body: 'float x = vP.x / 30.0; a = exp(-x * 3.2) * smoothstep(22.0, 6.0, abs(vP.y)) * smoothstep(0.0, 0.08, x);',
      }),
    );
    shaft.position.set(6, BASE_Y + H * 0.66, 0);
    this.group.add(shaft);
    bake(this.group, this.rings, mats);
  }

  /** `open` runs from 0 (whole) to 1 (sections apart). */
  update(open: number) {
    const t = G.time.value;
    this.rings.forEach((r, i) => (r.rotation.y = t * (i ? -0.045 : 0.06) + i * 2));
    this.offsets.forEach((offset, i) => {
      const o = easeOut(open * 1.5 - Math.min(0.5, offset.y * 3 + offset.x)) * (1 + Math.sin(t * 0.35 + i * 0.4) * 0.02);
      this.shifts[i]!.copy(offset).multiplyScalar(o);
    });
  }
}
