/** The camera's route: arrival, exhibit stops linked by the outer channel, and a last look back. */
import * as THREE from 'three';
import { COUNT, OUTER, RING, angleOf, clamp, lerp, smooth } from './shared';

/** A camera pose in coordinates that turn with the disc: angle, distance out, height. */
interface Pose {
  a: number;
  r: number;
  h: number;
  /** Look-at point in the same coordinates. */
  la: number;
  lr: number;
  lh: number;
  /** Where the subject sits on a wide screen: share of the width it moves right. */
  x: number;
  /** Extra distance on tall, narrow screens. */
  tall: number;
  /** Share of the height it moves up on those screens. */
  up?: number;
}

/** Framing of each exhibit in its own space: +z faces out to sea, x runs along the ring. */
export interface Framing {
  pos: [number, number, number];
  look: [number, number, number];
  tall?: number;
}

const local = (i: number, count: number, [x, y, z]: [number, number, number]) => {
  const a = angleOf(i, count);
  const r = RING + z;
  return { a: a + Math.atan2(x, r), r: Math.hypot(x, r), h: y };
};

export class Director {
  readonly poses: Pose[];
  readonly position = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  shiftX = 0;
  shiftY = 0;

  constructor(framings: Framing[]) {
    const stops = framings.map((f, i): Pose => {
      const p = local(i, framings.length, f.pos);
      const l = local(i, framings.length, f.look);
      return { a: p.a, r: p.r, h: p.h, la: l.a, lr: l.r, lh: l.h, x: 0.15, tall: f.tall ?? 1.5 };
    });
    const arrive: Pose = { a: 0.17, r: 112, h: 7.5, la: 0, lr: 0, lh: 25.5, x: 0.15, tall: 1.5 };
    const leave: Pose = { a: Math.PI * 2 - 0.12, r: 236, h: 212, la: Math.PI * 2, lr: 4, lh: 6, x: 0.2, tall: 1.95, up: 0.28 };
    this.poses = [arrive, ...stops, leave];
  }

  /** Evaluate the route at `s`: whole numbers are stops, fractions are the flight between. */
  at(s: number, aspect: number) {
    const last = this.poses.length - 1;
    const i = Math.min(last - 1, Math.max(0, Math.floor(s)));
    const u = clamp(s - i);
    const p = this.poses[i]!;
    const q = this.poses[i + 1]!;
    const bow = Math.sin(u * Math.PI);
    const mid = bow * bow;
    let a = lerp(p.a, q.a, u);
    let r = lerp(p.r, q.r, u);
    let h = lerp(p.h, q.h, u);
    let look = cyl(lerp(p.la, q.la, u), lerp(p.lr, q.lr, u), lerp(p.lh, q.lh, u));
    if (i === 0) {
      // Pass close to the open side of the figure before following the first channel out.
      r = lerp(r, 66, mid * 0.75);
      h = lerp(h, 15, mid);
      look = look.lerp(cyl(0.35, 14, 20), smooth(u, 0, 0.35) * (1 - smooth(u, 0.45, 0.85)));
    } else if (i < last - 1) {
      // Skim the outer ring, looking down the channel.
      r = lerp(r, OUTER + 3, mid);
      h = lerp(h, 5.5, mid * 0.9);
      look.lerp(cyl(a + 0.55, OUTER - 10, 5), mid * 0.62);
    }
    const tall = aspect < 1.25 ? 1 + (lerp(p.tall, q.tall, u) - 1) * smooth((1.25 - aspect) / 0.75) : 1;
    this.look.copy(look);
    this.position.copy(cyl(a, r, h)).sub(look).multiplyScalar(tall).add(look);
    this.position.y = Math.max(this.position.y, 2.4);
    const wide = smooth(aspect, 0.95, 1.4);
    this.shiftX = lerp(p.x, q.x, u) * wide * (1 - mid * 0.6);
    this.shiftY = (1 - wide) * lerp(lerp(p.up ?? 0.17, q.up ?? 0.17, u), 0.1, mid);
  }
}

const cyl = (a: number, r: number, h: number) => new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r);

export const STOPS = COUNT + 2;
