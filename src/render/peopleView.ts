import * as THREE from 'three';
import type { Passenger } from '../sim/entities';
import type { Simulation } from '../sim/sim';
import { flightEnds } from './transportView';
import { toon } from './toon';
import { CAR_W, DEPTH, floorY } from './world';

const MAX = 2400;
const SHIRTS = [0xf6a5c0, 0x8fd3ff, 0xffd37a, 0xa8e6cf, 0xc7a0e8, 0xff9f80, 0x9fc4e8, 0xf4c7a1, 0x7fc8a9];
const HAIR = [0x5a3a2e, 0x2b2433, 0xd9a05b, 0x8a5a3c, 0xe0524f, 0x4a5a9a, 0xf2e2c4];
const SKIN = [0xffe0cc, 0xf6cfae, 0xd9a988, 0xb07d5b];
/** Mood dot colours by Frustration band. */
export const MOOD_COLORS = [0x7cd67c, 0xffd84a, 0xff9a4a, 0xe0524f];
export const WHEEL_COLOR = 0x7b6cf0;

/** Every visible Passenger as a few instanced meshes, so hundreds stay smooth. */
export class PeopleView {
  readonly group = new THREE.Group();
  private body: THREE.InstancedMesh;
  private head: THREE.InstancedMesh;
  private hair: THREE.InstancedMesh;
  private mood: THREE.InstancedMesh;
  private wheel: THREE.InstancedMesh;
  private cart: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private time = 0;

  constructor() {
    const mk = (geo: THREE.BufferGeometry, color = 0xffffff) => {
      const mesh = new THREE.InstancedMesh(geo, toon(color), MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    this.body = mk(new THREE.CapsuleGeometry(0.14, 0.26, 4, 10));
    this.head = mk(new THREE.SphereGeometry(0.17, 14, 10));
    this.hair = mk(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    this.mood = mk(new THREE.SphereGeometry(0.075, 10, 8));
    this.wheel = mk(new THREE.TorusGeometry(0.2, 0.045, 8, 18), WHEEL_COLOR);
    this.cart = mk(new THREE.BoxGeometry(0.3, 0.26, 0.32), WHEEL_COLOR);
  }

  update(sim: Simulation, dt: number): void {
    this.time += dt;
    let n = 0;
    let nw = 0;
    let nc = 0;
    const liftQueues = new Map<string, number>();
    const flightQueues = new Map<string, number>();
    for (const p of sim.passengers.values()) {
      if (n >= MAX) break;
      const at = this.place(sim, p, liftQueues, flightQueues);
      if (!at) continue;
      const { x, y, z, facing } = at;
      const seed = p.look;
      const wheel = p.wheelbound ? (seed % 3 === 0 ? 'chair' : 'cart') : null;
      const seat = wheel === 'chair' ? -0.12 : 0;
      this.set(this.body, n, x, y + 0.34 + seat, z, 1, SHIRTS[seed % SHIRTS.length]);
      this.set(this.head, n, x, y + 0.78 + seat, z, 1, SKIN[(seed >> 4) % SKIN.length]);
      this.set(this.hair, n, x, y + 0.8 + seat, z - 0.01, 1, HAIR[(seed >> 8) % HAIR.length]);
      const f = sim.frustration(p);
      const band = f < 20 ? 0 : f < 50 ? 1 : f < 80 ? 2 : 3;
      this.set(this.mood, n, x, y + 1.08 + seat, z, band === 0 ? 0.8 : 1 + band * 0.15, MOOD_COLORS[band]);
      if (wheel === 'chair') {
        this.set(this.wheel, nw++, x - 0.04 * facing, y + 0.2, z + 0.16, 1, WHEEL_COLOR);
      } else if (wheel === 'cart') {
        this.set(this.cart, nc++, x + 0.3 * facing, y + 0.2, z, 1, (seed >> 12) % 2 === 0 ? WHEEL_COLOR : 0x9a8cf5);
      }
      n++;
    }
    for (const mesh of [this.body, this.head, this.hair, this.mood]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.wheel.count = nw;
    this.cart.count = nc;
    for (const mesh of [this.wheel, this.cart]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private set(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, s: number, color: number): void {
    this.m.makeScale(s, s, s).setPosition(x, y, z);
    mesh.setMatrixAt(i, this.m);
    mesh.setColorAt(i, this.c.setHex(color));
  }

  /** Where to draw a Passenger, or null if they're somewhere unseen (inside a Tenant). */
  private place(
    sim: Simulation,
    p: Passenger,
    liftQueues: Map<string, number>,
    flightQueues: Map<string, number>,
  ): { x: number; y: number; z: number; facing: number } | null {
    const leg = p.leg;
    switch (p.state) {
      case 'riding': {
        const lift = p.liftId === null ? undefined : sim.lift(p.liftId);
        if (!lift) return null;
        const i = lift.passengerIds.indexOf(p.id);
        const col = i % 3;
        const row = Math.floor(i / 3);
        return {
          x: lift.x + 0.06 + CAR_W / 2 + (col - 1) * 0.2,
          y: floorY(lift.pos) + 0.08,
          z: 0.35 - row * 0.28,
          facing: 1,
        };
      }
      case 'waiting': {
        if (leg?.kind !== 'lift') return null;
        const lift = sim.lift(leg.liftIds[0]);
        if (!lift) return null;
        const key = `${lift.x}:${p.floor}`;
        const i = liftQueues.get(key) ?? 0;
        liftQueues.set(key, i + 1);
        const side = lift.x >= 1 && (sim.isFree(p.floor, lift.x - 1) || !sim.isFree(p.floor, lift.x + 1)) ? -1 : 1;
        const col = i % 7;
        const row = Math.floor(i / 7);
        return {
          x: lift.x + 0.42 + side * (0.62 + col * 0.3),
          y: floorY(p.floor),
          z: DEPTH / 2 - 0.35 - row * 0.32,
          facing: -side,
        };
      }
      case 'queued': {
        if (leg?.kind !== 'flight') return null;
        const fl = sim.flight(leg.flightId);
        if (!fl) return null;
        const up = leg.to > leg.from;
        const ends = flightEnds(fl);
        const start = up ? ends.bottom : ends.top;
        const away = (up ? Math.sign(ends.bottom.x - ends.top.x) : Math.sign(ends.top.x - ends.bottom.x)) || 1;
        const key = `${fl.id}:${up}`;
        const i = flightQueues.get(key) ?? 0;
        flightQueues.set(key, i + 1);
        return { x: start.x + away * (0.3 + (i % 8) * 0.28), y: start.y, z: 0.55 - Math.floor(i / 8) * 0.3, facing: -away };
      }
      case 'climbing': {
        if (leg?.kind !== 'flight') return null;
        const fl = sim.flight(leg.flightId);
        if (!fl) return null;
        const up = leg.to > leg.from;
        const ends = flightEnds(fl);
        const a = up ? ends.bottom : ends.top;
        const b = up ? ends.top : ends.bottom;
        const t = Math.min(1, p.progress);
        const bob = fl.kind === 'escalator' ? 0 : Math.abs(Math.sin((this.time + p.id) * 9)) * 0.05;
        const lane = ((p.id % 3) - 1) * 0.25;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + bob, z: lane, facing: Math.sign(b.x - a.x) || 1 };
      }
      default:
        return null;
    }
  }
}
