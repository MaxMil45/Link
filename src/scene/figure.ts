/** The colossal bust at the centre: marble sections that part to show the hardware inside. */
import * as THREE from 'three';
import type { Assets } from './assets';
import { solid, turned } from './exhibits/kit';
import { beam, light, type Materials } from './materials';
import { G, TEAL, easeOut } from './shared';

export const FIGURE_HEIGHT = 46;
const BASE_Y = 3.6;

export class Figure {
  group = new THREE.Group();
  private parts: { object: THREE.Object3D; offset: THREE.Vector3 }[] = [];
  private spine: THREE.Mesh;

  constructor(assets: Assets, mats: Materials) {
    const H = FIGURE_HEIGHT;
    const body = new THREE.Group();
    body.scale.setScalar(H);
    body.position.y = BASE_Y;
    this.group.add(body);

    const skin = mats.marble({ map: assets.bustColour, normalMap: assets.bustNormal, ao: true, scale: 2.1, roughness: 0.4 });
    skin.normalScale.set(1.1, 1.1);
    const surfaces: Record<string, THREE.Material> = {
      skin,
      inner: mats.marble({ ao: true, scale: 3, roughness: 0.7, seep: 1.5, color: '#b9bdbb' }),
      cut: mats.marble({ ao: true, scale: 2.6, roughness: 0.2, seep: 0.25 }),
      board: mats.board({ scale: 3.1, ao: true, gain: 4.2 }),
      frame: new THREE.MeshStandardMaterial({ color: '#a9b6ba', roughness: 0.28, metalness: 1, emissive: new THREE.Color(0.02, 0.16, 0.16) }),
    };
    for (const p of assets.bust) {
      const mesh = new THREE.Mesh(p.geometry, surfaces[p.material]);
      mesh.castShadow = p.material !== 'inner';
      mesh.receiveShadow = true;
      body.add(mesh);
      this.parts.push({ object: mesh, offset: p.offset });
    }

    // Bronze rods the sections ride on, and a glass spine of light behind the face.
    const rod = new THREE.CylinderGeometry(0.0035, 0.0035, 0.98, 10).translate(0, 0.6, 0);
    for (const [x, z] of [[0.045, 0.055], [0.05, -0.06], [-0.05, -0.02]] as const) {
      const m = new THREE.Mesh(rod, mats.bronze);
      m.position.set(x, 0, z);
      body.add(m);
    }
    this.spine = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.86, 16).translate(0, 0.6, 0), light(TEAL, 5, G.core));
    this.spine.position.set(0.055, 0, -0.005);
    body.add(this.spine);

    // Stepped plinth, with a lit bus ring where the channels begin.
    solid(turned([[23, 0], [23, 1.1], [21, 1.1], [21, 2.2], [19, 2.2], [19, 3.3], [18.4, 3.6], [0, 3.6]], 128), mats.marble({ scale: 0.05, roughness: 0.3 }), this.group);
    for (const [r, y, w] of [[21.02, 1.75, 0.07], [23.02, 0.6, 0.09]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, w, 6, 160).rotateX(Math.PI / 2), light(TEAL, 1.5, G.core));
      ring.position.y = y;
      this.group.add(ring);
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
  }

  /** `open` runs from 0 (whole) to 1 (sections apart). */
  update(open: number) {
    const t = G.time.value;
    this.parts.forEach(({ object, offset }, i) => {
      const o = easeOut(open * 1.5 - Math.min(0.5, offset.y * 3 + offset.x)) * (1 + Math.sin(t * 0.35 + i * 0.4) * 0.02);
      object.position.copy(offset).multiplyScalar(o);
    });
  }
}
