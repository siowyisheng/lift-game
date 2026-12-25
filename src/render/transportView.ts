import * as THREE from 'three';
import type { Flight, Lift } from '../sim/entities';
import { FLIGHT_MODELS, LIFT_MODELS } from '../sim/models';
import type { Simulation } from '../sim/sim';
import { disposeTree, textPlane } from './labels';
import { darken, lighten, outlinedBox, toon, LINE } from './toon';
import { CAR_W, DEPTH, FLOOR_H, RAIL_X, SLAB, carY, floorY } from './world';

export const LAMP_ON = 0xffd84a;
const LAMP_OFF = 0x8d8496;
const CAR_H = FLOOR_H - SLAB - 0.32;
const CAR_D = 1.35;

/** End points of a Flight: where people step on at the bottom and step off at the top. */
export function flightEnds(f: Flight): { bottom: THREE.Vector2; top: THREE.Vector2 } {
  const y0 = floorY(f.floor);
  const y1 = floorY(f.floor + 1);
  const left = f.x;
  const right = f.x + f.width;
  return f.flip
    ? { bottom: new THREE.Vector2(right, y0), top: new THREE.Vector2(left, y1) }
    : { bottom: new THREE.Vector2(left, y0), top: new THREE.Vector2(right, y1) };
}

interface LiftView {
  group: THREE.Group;
  car: THREE.Group;
  doorL: THREE.Mesh;
  doorR: THREE.Mesh;
  lamps: Map<number, THREE.Mesh>;
  key: string;
  badge: THREE.Mesh;
  frame: THREE.LineSegments;
}

interface FlightView {
  group: THREE.Group;
  key: string;
  belt?: THREE.Texture;
}

/** Draws every Lift and Flight and keeps them in step with the Simulation. */
export class TransportView {
  readonly group = new THREE.Group();
  private lifts = new Map<number, LiftView>();
  private flights = new Map<number, FlightView>();
  private handles = new THREE.Group();
  private time = 0;

  constructor() {
    this.group.add(this.handles);
  }

  clear(): void {
    for (const v of this.lifts.values()) disposeTree(v.group);
    for (const v of this.flights.values()) disposeTree(v.group);
    this.group.clear();
    this.group.add(this.handles);
    this.lifts.clear();
    this.flights.clear();
  }

  update(sim: Simulation, selectedId: number | null, hoverLamp: { liftId: number; floor: number } | null, dt: number): void {
    this.time += dt;
    const live = new Set<number>();
    for (const lift of sim.lifts) {
      live.add(lift.id);
      let v = this.lifts.get(lift.id);
      const key = `${lift.bottom}:${lift.top}:${lift.modelId}`;
      if (v && v.key !== key) {
        this.group.remove(v.group);
        disposeTree(v.group);
        v = undefined;
      }
      if (!v) {
        v = this.makeLift(lift);
        this.lifts.set(lift.id, v);
        this.group.add(v.group);
      }
      this.syncLift(sim, lift, v, selectedId === lift.id, hoverLamp);
    }
    for (const [id, v] of this.lifts) {
      if (live.has(id)) continue;
      this.group.remove(v.group);
      disposeTree(v.group);
      this.lifts.delete(id);
    }

    const liveF = new Set<number>();
    for (const f of sim.flights) {
      liveF.add(f.id);
      let v = this.flights.get(f.id);
      const key = `${f.dir}:${f.flip}`;
      if (v && v.key !== key) {
        this.group.remove(v.group);
        disposeTree(v.group);
        v = undefined;
      }
      if (!v) {
        v = this.makeFlight(f);
        this.flights.set(f.id, v);
        this.group.add(v.group);
      }
      if (v.belt) v.belt.offset.x = (this.time * 0.6 * (f.dir || 1)) % 1;
      const selected = selectedId === f.id;
      v.group.traverse((o) => {
        if (o instanceof THREE.LineSegments) (o.material as THREE.LineBasicMaterial) = selected ? SELECTED_LINE : LINE;
      });
      v.group.position.y = floorY(f.floor) + (f.selling ? -0.05 : 0);
    }
    for (const [id, v] of this.flights) {
      if (liveF.has(id)) continue;
      this.group.remove(v.group);
      disposeTree(v.group);
      this.flights.delete(id);
    }

    this.updateHandles(sim, selectedId);
  }

  // ─────────────────────────────── lifts ────────────────────────────────

  private makeLift(lift: Lift): LiftView {
    const model = LIFT_MODELS[lift.modelId];
    const group = new THREE.Group();
    const y0 = floorY(lift.bottom);
    const y1 = floorY(lift.top + 1) - SLAB;
    const h = y1 - y0;
    const cx = lift.x + CAR_W / 2 + 0.06;

    const glass = new THREE.Mesh(new THREE.BoxGeometry(CAR_W + 0.1, h, DEPTH * 0.62), toon(0xcfeeff, { opacity: 0.22 }));
    glass.position.set(cx, y0 + h / 2, -0.15);
    group.add(glass);
    const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CAR_W + 0.1, h, DEPTH * 0.62));
    const frame = new THREE.LineSegments(frameGeo, LINE);
    frame.position.copy(glass.position);
    group.add(frame);
    for (const dx of [-CAR_W / 2 - 0.05, CAR_W / 2 + 0.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.05), toon(0x9aa3b5));
      rail.position.set(cx + dx, y0 + h / 2, -0.7);
      group.add(rail);
    }

    // The car: floor, roof, back and sides, with see-through sliding doors at the front.
    const car = new THREE.Group();
    const body = toon(model.color);
    const dark = toon(darken(model.color, 0.25));
    const add = (w: number, hh: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m);
      mesh.position.set(x, y, z);
      car.add(mesh);
      return mesh;
    };
    add(CAR_W, 0.08, CAR_D, 0, 0.04, 0, dark);
    add(CAR_W, 0.1, CAR_D, 0, CAR_H - 0.05, 0, body);
    add(CAR_W, CAR_H, 0.06, 0, CAR_H / 2, -CAR_D / 2, toon(lighten(model.color, 0.3)));
    add(0.05, CAR_H, CAR_D, -CAR_W / 2, CAR_H / 2, 0, body);
    add(0.05, CAR_H, CAR_D, CAR_W / 2, CAR_H / 2, 0, body);
    const doorMat = toon(lighten(model.color, 0.5), { opacity: 0.45 });
    const doorL = add(CAR_W / 2, CAR_H - 0.12, 0.04, -CAR_W / 4, CAR_H / 2, CAR_D / 2, doorMat);
    const doorR = add(CAR_W / 2, CAR_H - 0.12, 0.04, CAR_W / 4, CAR_H / 2, CAR_D / 2, doorMat);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CAR_W, CAR_H, CAR_D)), LINE);
    edges.position.y = CAR_H / 2;
    car.add(edges);
    const badge = textPlane('♿', { width: 0.42, height: 0.42, bg: '#5b7bd6', fg: '#ffffff' });
    badge.position.set(0, CAR_H + 0.26, CAR_D / 2);
    car.add(badge);
    car.position.x = cx;
    group.add(car);

    // Stop Rail: one lamp per Floor of the Shaft.
    const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.04), toon(0xb8aec4));
    railBar.position.set(lift.x + RAIL_X, y0 + h / 2, DEPTH / 2 - 0.15);
    group.add(railBar);
    const lamps = new Map<number, THREE.Mesh>();
    const lampGeo = new THREE.SphereGeometry(0.1, 14, 10);
    for (let f = lift.bottom; f <= lift.top; f++) {
      const lamp = new THREE.Mesh(lampGeo, toon(LAMP_OFF));
      lamp.position.set(lift.x + RAIL_X, floorY(f) + 0.62, DEPTH / 2 - 0.1);
      group.add(lamp);
      lamps.set(f, lamp);
    }
    return { group, car, doorL, doorR, lamps, key: `${lift.bottom}:${lift.top}:${lift.modelId}`, badge, frame };
  }

  private syncLift(sim: Simulation, lift: Lift, v: LiftView, selected: boolean, hover: { liftId: number; floor: number } | null): void {
    v.car.position.y = carY(lift.pos);
    const open = lift.doorOpen;
    v.doorL.position.x = -CAR_W / 4 - open * (CAR_W / 2 - 0.04);
    v.doorR.position.x = CAR_W / 4 + open * (CAR_W / 2 - 0.04);
    v.badge.visible = lift.wheelboundOnly;
    v.frame.material = selected ? SELECTED_LINE : LINE;
    for (const [f, lamp] of v.lamps) {
      const on = lift.serviceZone.includes(f);
      const hot = hover?.liftId === lift.id && hover.floor === f;
      lamp.material = toon(on ? LAMP_ON : LAMP_OFF, { emissive: on ? 0x6a4a00 : hot ? 0x303040 : 0 });
      const s = hot ? 1.45 : on ? 1.1 : 0.85;
      lamp.scale.setScalar(s);
    }
    v.group.visible = true;
    void sim;
  }

  private updateHandles(sim: Simulation, selectedId: number | null): void {
    disposeTree(this.handles);
    this.handles.clear();
    const lift = selectedId === null ? undefined : sim.lift(selectedId);
    if (!lift) return;
    const cx = lift.x + CAR_W / 2 + 0.06;
    for (const [y, up] of [[floorY(lift.top + 1) + 0.25, true], [floorY(lift.bottom) - 0.4, false]] as const) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 4), toon(0xffd84a, { emissive: 0x403000 }));
      cone.position.set(cx, y, DEPTH / 2);
      if (!up) cone.rotation.z = Math.PI;
      this.handles.add(cone);
    }
  }

  // ────────────────────────────── flights ───────────────────────────────

  private makeFlight(f: Flight): FlightView {
    const model = FLIGHT_MODELS[f.kind];
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const w = f.width;
    const rise = FLOOR_H;
    const y0 = floorY(f.floor);
    const len = Math.hypot(w, rise);
    const angle = Math.atan2(rise, w);
    const d = 1.4;
    let belt: THREE.Texture | undefined;

    if (f.kind === 'stairs') {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const sh = ((i + 1) * rise) / n;
        const step = outlinedBox(w / n + 0.01, sh, d, toon(i % 2 === 0 ? model.color : lighten(model.color, 0.15)), i === n - 1);
        step.position.set((i + 0.5) * (w / n), sh / 2 - SLAB * 0.5, 0);
        inner.add(step);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), toon(darken(model.color, 0.4)));
      rail.position.set(w / 2, rise / 2 + 0.75, d / 2);
      rail.rotation.z = angle;
      inner.add(rail);
    } else {
      const thick = f.kind === 'escalator' ? 0.32 : 0.18;
      const deck = outlinedBox(len, thick, d, toon(f.kind === 'ramp' ? model.color : 0x8a8f9e));
      deck.position.set(w / 2, rise / 2 - thick / 2, 0);
      deck.rotation.z = angle;
      inner.add(deck);
      if (f.kind === 'escalator') {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 16;
        const g = canvas.getContext('2d')!;
        g.fillStyle = '#c9ced8';
        g.fillRect(0, 0, 64, 16);
        g.fillStyle = '#7d8494';
        for (let i = 0; i < 64; i += 8) g.fillRect(i, 0, 3, 16);
        belt = new THREE.CanvasTexture(canvas);
        belt.wrapS = THREE.RepeatWrapping;
        belt.repeat.set(len * 2, 1);
        const top = new THREE.Mesh(new THREE.PlaneGeometry(len, d * 0.8), new THREE.MeshBasicMaterial({ map: belt }));
        top.rotation.x = -Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(top);
        holder.position.set(w / 2, rise / 2 + 0.005, 0);
        holder.rotation.z = angle;
        inner.add(holder);
      }
      // Balustrades / handrails on both sides.
      const sideColor = f.kind === 'escalator' ? (f.dir === 1 ? 0x9fe0c6 : 0xffc29f) : lighten(model.color, 0.2);
      for (const z of [-d / 2, d / 2]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 0.7, 0.05), toon(sideColor, { opacity: f.kind === 'escalator' ? 0.6 : 0.85 }));
        panel.position.set(w / 2, rise / 2 + 0.35, z);
        panel.rotation.z = angle;
        inner.add(panel);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.09), toon(f.kind === 'escalator' ? 0x2b2433 : darken(model.color, 0.4)));
        rail.position.set(w / 2, rise / 2 + 0.72, z);
        rail.rotation.z = angle;
        inner.add(rail);
      }
    }
    // A sign: arrows for Escalators, the wheel symbol for Ramps.
    const label = f.kind === 'escalator' ? (f.dir === 1 ? '▲ UP' : '▼ DOWN') : f.kind === 'ramp' ? '♿ RAMP' : '';
    if (label) {
      const sign = textPlane(label, {
        width: 1.1,
        height: 0.34,
        bg: f.kind === 'escalator' ? (f.dir === 1 ? '#3fa77f' : '#e0784f') : '#5b7bd6',
        fg: '#ffffff',
      });
      sign.position.set(w / 2, rise / 2 + 0.2, d / 2 + 0.06);
      inner.add(sign);
      if (f.flip) sign.scale.x = -1;
    }
    if (f.flip) {
      inner.scale.x = -1;
      inner.position.x = w;
    }
    group.position.set(f.x, y0, -0.1);
    return { group, key: `${f.dir}:${f.flip}`, belt };
  }
}

const SELECTED_LINE = new THREE.LineBasicMaterial({ color: 0xffb000 });
