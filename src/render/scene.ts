import { Application, Container, Graphics, Text } from 'pixi.js';
import type { Lift, Passenger } from '../sim/entities';
import { LIFT_MODELS } from '../sim/models';
import type { Simulation } from '../sim/sim';
import { BuildingView } from './building';
import { FLOOR_H, Layout, ROOF_H, ROOM_RIGHT_W, SLOT_W, STAIR_W, STREET_H } from './layout';
import { hash01 } from './palette';
import { drawChibi, type Mood } from './people';
import { Sky, nightness } from './sky';

const FONT = '"M PLUS Rounded 1c", "Nunito", system-ui, sans-serif';
const WALK_SPEED = 70; // px per Game Second

export interface Ghost {
  slot: number;
  bottom: number;
  top: number;
  valid: boolean;
}

export interface SceneState {
  selectedLiftId: number | null;
  ghost: Ghost | null;
  hoverSlot: { slot: number; floor: number } | null;
}

interface Visual {
  x: number;
  walking: boolean;
  phase: number;
  facing: 1 | -1;
}

/** Renders a Simulation side-on. Reads sim state only; never mutates it. */
export class Scene {
  readonly app = new Application();
  private sky = new Sky();
  private world = new Container();
  private building!: BuildingView;
  private dynamic = new Graphics();
  private overlay = new Graphics();
  private liftLabels = new Container();
  private labels = new Map<number, Text>();
  private layout!: Layout;
  private visuals = new Map<number, Visual>();
  private scale = 1;
  private camY = 0;
  private camX = 0;
  private lastSimTime = 0;
  private realTime = 0;
  private drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
  onClick: (worldX: number, worldY: number) => void = () => {};
  onHover: (worldX: number, worldY: number) => void = () => {};

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host,
      antialias: true,
      background: 0x7ec8f5,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.sky.view, this.world);
    this.bindInput(this.app.canvas);
  }

  load(sim: Simulation): void {
    this.world.removeChildren();
    this.visuals.clear();
    this.layout = new Layout(sim.floors, sim.scenario.slots);
    this.building = new BuildingView(this.layout, sim.scenario.tenants, 'Going Up!');
    this.liftLabels = new Container();
    this.labels.clear();
    this.world.addChild(this.building.view, this.dynamic, this.overlay, this.liftLabels);
    this.lastSimTime = sim.time;
    this.fit();
  }

  get geometry(): Layout {
    return this.layout;
  }

  /** Frame the building: as large as fits, showing the Lobby. */
  fit(): void {
    const { width, height } = this.app.screen;
    const totalH = this.layout.height + ROOF_H + STREET_H + 40;
    this.scale = Math.max(0.45, Math.min(1.3, height / totalH, (width - 40) / (this.layout.width + 60)));
    this.camX = this.layout.width / 2;
    this.camY = Math.min(-this.layout.height / 2, -(height / this.scale) / 2 + STREET_H);
    this.clampCamera();
  }

  private clampCamera(): void {
    const { height } = this.app.screen;
    const viewH = height / this.scale;
    const top = -this.layout.height - ROOF_H - 60;
    const bottom = STREET_H + 20;
    if (bottom - top <= viewH) this.camY = (top + bottom) / 2;
    else this.camY = Math.min(bottom - viewH / 2, Math.max(top + viewH / 2, this.camY));
    const halfW = this.app.screen.width / this.scale / 2;
    const minX = Math.min(this.layout.width / 2, halfW - 60);
    const maxX = Math.max(this.layout.width / 2, this.layout.width - halfW + 60);
    this.camX = Math.min(maxX, Math.max(minX, this.camX));
  }

  private applyCamera(): void {
    const { width, height } = this.app.screen;
    this.world.scale.set(this.scale);
    this.world.position.set(width / 2 - this.camX * this.scale, height / 2 - this.camY * this.scale);
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: wx * this.scale + this.world.position.x, y: wy * this.scale + this.world.position.y };
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.world.position.x) / this.scale, y: (sy - this.world.position.y) / this.scale };
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const before = this.screenToWorld(e.offsetX, e.offsetY);
        this.scale = Math.max(0.35, Math.min(2, this.scale * Math.exp(-e.deltaY * 0.002)));
        this.applyCamera();
        const after = this.screenToWorld(e.offsetX, e.offsetY);
        this.camX += before.x - after.x;
        this.camY += before.y - after.y;
      } else {
        this.camY += e.deltaY / this.scale;
        this.camX += e.deltaX / this.scale;
      }
      this.clampCamera();
    }, { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, camX: this.camX, camY: this.camY, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (Math.hypot(dx, dy) > 5) this.drag.moved = true;
        if (this.drag.moved) {
          this.camX = this.drag.camX - dx / this.scale;
          this.camY = this.drag.camY - dy / this.scale;
          this.clampCamera();
        }
      } else {
        const w = this.screenToWorld(e.offsetX, e.offsetY);
        this.onHover(w.x, w.y);
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (this.drag && !this.drag.moved) {
        const w = this.screenToWorld(e.offsetX, e.offsetY);
        this.onClick(w.x, w.y);
      }
      this.drag = null;
    });
  }

  render(sim: Simulation, state: SceneState, realDt: number): void {
    this.realTime += realDt;
    this.clampCamera();
    this.applyCamera();
    const { width, height } = this.app.screen;
    const minute = sim.clockMinute;
    this.sky.draw(width, height, minute, this.realTime, this.world.position.y);
    this.building.setNight(nightness(minute));

    const simDt = Math.max(0, sim.time - this.lastSimTime);
    this.lastSimTime = sim.time;

    const g = this.dynamic.clear();
    const viewTop = this.screenToWorld(0, 0).y - FLOOR_H;
    const viewBottom = this.screenToWorld(0, height).y + FLOOR_H;
    const visibleFloor = (f: number) => {
      const y = this.layout.floorY(f);
      return y >= viewTop && y - FLOOR_H <= viewBottom;
    };

    this.drawShafts(g, sim, state, visibleFloor);
    this.drawLanterns(g, sim, visibleFloor);
    this.drawPassengers(g, sim, simDt, visibleFloor);
    this.drawCars(g, sim, state);
    this.drawOverlay(sim, state);
  }

  // ─────────────────────────────── lifts ────────────────────────────────

  private drawShafts(g: Graphics, sim: Simulation, state: SceneState, visible: (f: number) => boolean): void {
    const L = this.layout;
    for (const lift of sim.lifts) {
      const x = L.slotX(lift.slot);
      const top = L.floorY(lift.top + 1);
      const bottom = L.floorY(lift.bottom);
      const model = LIFT_MODELS[lift.modelId];
      g.rect(x + 3, top, SLOT_W - 6, bottom - top).fill(0x6f6585);
      g.rect(x + 8, top, 2, bottom - top).fill(0x8d84a2);
      g.rect(x + SLOT_W - 10, top, 2, bottom - top).fill(0x8d84a2);
      for (let f = lift.bottom; f <= lift.top; f++) {
        if (!visible(f)) continue;
        const fy = L.floorY(f + 1);
        const serves = lift.serviceZone.includes(f);
        if (serves) {
          // Landing doors with a model-coloured frame
          g.roundRect(x + 6, fy + 8, SLOT_W - 12, FLOOR_H - 14, 3).fill(model.color);
          g.rect(x + 9, fy + 11, SLOT_W - 18, FLOOR_H - 17).fill(0xd7cfe2);
          g.rect(x + SLOT_W / 2 - 0.5, fy + 11, 1, FLOOR_H - 17).fill(0xa79cba);
        } else {
          g.rect(x + 12, fy + FLOOR_H / 2, SLOT_W - 24, 2).fill({ color: 0xffffff, alpha: 0.25 });
        }
      }
      if (state.selectedLiftId === lift.id) {
        g.rect(x + 1, top - 2, SLOT_W - 2, bottom - top + 4).stroke({ width: 3, color: 0xffe066 });
      }
      if (lift.selling) g.rect(x + 3, top, SLOT_W - 6, bottom - top).fill({ color: 0xe0524f, alpha: 0.15 });
    }
  }

  private carY(lift: Lift): number {
    return this.layout.floorY(lift.pos);
  }

  private drawCars(g: Graphics, sim: Simulation, state: SceneState): void {
    const L = this.layout;
    for (const lift of sim.lifts) {
      const model = LIFT_MODELS[lift.modelId];
      const x = L.slotX(lift.slot) + 6;
      const w = SLOT_W - 12;
      const base = this.carY(lift);
      const h = FLOOR_H - 8;
      const y = base - h - 2;
      // Cables
      g.rect(x + w / 2 - 1, L.floorY(lift.top + 1), 2, y - L.floorY(lift.top + 1)).fill(0x463f57);
      // Car body
      g.roundRect(x - 1, y - 1, w + 2, h + 3, 5).fill(0x5b4a63);
      g.roundRect(x, y, w, h, 4).fill(model.color);
      g.rect(x + 3, y + 5, w - 6, h - 8).fill(0xfff6ea);
      g.rect(x + 3, y + 5, w - 6, 3).fill(0xfff0a8);
      // Passengers inside
      const riders = lift.passengerIds.map((id) => sim.passengers.get(id)!).filter(Boolean);
      const cols = 4;
      riders.forEach((p, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols) % 2;
        const px = x + 9 + col * ((w - 16) / (cols - 1)) + row * 4;
        drawChibi(g, px, base - 3 - row * 1.5, { look: p.look, tenant: p.tenant, scale: 0.78, mood: 'calm' });
      });
      // Sliding doors
      const half = (w - 6) / 2;
      const closed = half * (1 - lift.doorOpen);
      if (closed > 0.5) {
        g.rect(x + 3, y + 5, closed, h - 8).fill(0xd7cfe2);
        g.rect(x + 3 + (w - 6) - closed, y + 5, closed, h - 8).fill(0xd7cfe2);
        g.rect(x + 3 + closed - 1, y + 5, 1, h - 8).fill(0xa79cba);
        g.rect(x + 3 + (w - 6) - closed, y + 5, 1, h - 8).fill(0xa79cba);
      }
      // Indicator: direction arrow and load pips
      const ix = x + w / 2;
      const iy = y - 7;
      g.roundRect(ix - 13, iy - 5, 26, 10, 4).fill(0x2b2433);
      if (lift.dir === 1) g.poly([ix - 9, iy + 3, ix - 5, iy - 3, ix - 1, iy + 3]).fill(0x7dffb0);
      if (lift.dir === -1) g.poly([ix - 9, iy - 3, ix - 5, iy + 3, ix - 1, iy - 3]).fill(0xffb07d);
      const load = lift.passengerIds.length / model.capacity;
      g.rect(ix + 1, iy - 2, 10 * load, 4).fill(load > 0.85 ? 0xff6b8a : 0xffe066);
      if (state.selectedLiftId === lift.id) g.roundRect(x - 3, y - 3, w + 6, h + 7, 6).stroke({ width: 2, color: 0xffe066 });
    }
  }

  private drawLanterns(g: Graphics, sim: Simulation, visible: (f: number) => boolean): void {
    const L = this.layout;
    const calls = new Map<number, { up: boolean; down: boolean }>();
    for (const p of sim.passengers.values()) {
      if (p.state !== 'waiting' || !p.leg) continue;
      const c = calls.get(p.floor) ?? { up: false, down: false };
      if (p.leg.to > p.floor) c.up = true;
      else c.down = true;
      calls.set(p.floor, c);
    }
    for (let f = 0; f < sim.floors; f++) {
      if (!visible(f)) continue;
      const c = calls.get(f);
      const x = L.coreX - 10;
      const y = L.floorY(f + 1) + 14;
      g.roundRect(x - 5, y - 4, 10, 20, 3).fill(0xb8acc8);
      g.poly([x - 3, y + 4, x, y, x + 3, y + 4]).fill(c?.up ? 0x7dffb0 : 0x8e83a0);
      g.poly([x - 3, y + 8, x, y + 12, x + 3, y + 8]).fill(c?.down ? 0xffb07d : 0x8e83a0);
    }
  }

  // ───────────────────────────── passengers ─────────────────────────────

  private targetX(sim: Simulation, p: Passenger, queueIndex: number): number {
    const L = this.layout;
    switch (p.state) {
      case 'waiting':
        return L.coreX - 24 - queueIndex * 13;
      case 'riding': {
        const lift = sim.lift(p.liftId!);
        return lift ? L.slotX(lift.slot) + SLOT_W / 2 : L.coreX;
      }
      case 'arrived':
        return p.floor === 0 ? L.roomLeftX + 20 : L.roomRightX + 30 + hash01(p.look) * (ROOM_RIGHT_W - 60);
      case 'stairs':
        return STAIR_W / 2;
    }
  }

  private spawnX(p: Passenger): number {
    const L = this.layout;
    if (p.floor === 0) return L.roomLeftX + 30;
    return L.roomRightX + 30 + hash01(p.look + 3) * (ROOM_RIGHT_W - 60);
  }

  private drawPassengers(g: Graphics, sim: Simulation, simDt: number, visible: (f: number) => boolean): void {
    const queues = new Map<number, Passenger[]>();
    for (const p of sim.passengers.values()) {
      if (p.state !== 'waiting') continue;
      const q = queues.get(p.floor) ?? [];
      q.push(p);
      queues.set(p.floor, q);
    }
    for (const q of queues.values()) q.sort((a, b) => a.waitStart - b.waitStart || a.id - b.id);

    const seen = new Set<number>();
    for (const p of sim.passengers.values()) {
      seen.add(p.id);
      let v = this.visuals.get(p.id);
      if (!v) {
        v = { x: this.spawnX(p), walking: false, phase: hash01(p.look) * 6, facing: -1 };
        this.visuals.set(p.id, v);
      }
      const index = p.state === 'waiting' ? queues.get(p.floor)!.indexOf(p) : 0;
      const target = this.targetX(sim, p, index);
      const dx = target - v.x;
      const step = WALK_SPEED * simDt * (p.state === 'riding' ? 2.5 : 1);
      v.walking = Math.abs(dx) > 0.5;
      if (v.walking) {
        v.x += Math.sign(dx) * Math.min(Math.abs(dx), step);
        v.facing = dx > 0 ? 1 : -1;
        v.phase += simDt * 12;
      }
      if (p.state === 'riding') continue; // drawn inside the car
      if (!visible(p.floor)) continue;
      const base = this.layout.floorY(p.floor) - 6;
      const fade = p.state === 'arrived' || p.state === 'stairs' ? Math.max(0, 1 - (sim.time - p.endedAt) / 4) : 1;
      drawChibi(g, v.x, base, {
        look: p.look,
        tenant: p.tenant,
        walk: v.walking ? v.phase : undefined,
        facing: v.facing,
        mood: this.mood(sim, p),
        alpha: fade,
      });
    }
    for (const id of this.visuals.keys()) if (!seen.has(id)) this.visuals.delete(id);
  }

  private mood(sim: Simulation, p: Passenger): Mood {
    if (p.state === 'arrived') return 'happy';
    if (p.state === 'stairs') return 'angry';
    if (p.state !== 'waiting') return 'calm';
    const frac = (sim.time - p.waitStart) / p.patience;
    return frac < 0.4 ? 'calm' : frac < 0.75 ? 'sweaty' : 'angry';
  }

  // ────────────────────────────── overlays ──────────────────────────────

  private drawOverlay(sim: Simulation, state: SceneState): void {
    const g = this.overlay.clear();
    const L = this.layout;
    if (state.hoverSlot && !state.ghost) {
      const { slot, floor } = state.hoverSlot;
      const occupied = sim.lifts.some((l) => l.slot === slot && floor >= l.bottom && floor <= l.top);
      if (!occupied && floor >= 0 && floor < sim.floors) {
        const x = L.slotX(slot);
        g.roundRect(x + 4, L.floorY(floor + 1) + 4, SLOT_W - 8, FLOOR_H - 8, 6).stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
        g.circle(x + SLOT_W / 2, L.floorY(floor + 1) + FLOOR_H / 2, 10).fill({ color: 0xffffff, alpha: 0.8 });
        g.rect(x + SLOT_W / 2 - 5, L.floorY(floor + 1) + FLOOR_H / 2 - 1, 10, 2).fill(0xd9658e);
        g.rect(x + SLOT_W / 2 - 1, L.floorY(floor + 1) + FLOOR_H / 2 - 5, 2, 10).fill(0xd9658e);
      }
    }
    if (state.ghost) {
      const { slot, bottom, top, valid } = state.ghost;
      const x = L.slotX(slot);
      const color = valid ? 0x7dffb0 : 0xff6b8a;
      g.rect(x + 3, L.floorY(top + 1), SLOT_W - 6, (top - bottom + 1) * FLOOR_H).fill({ color, alpha: 0.3 }).stroke({ width: 2, color });
    }
    // Lift name tags
    const live = new Set<number>();
    for (const lift of sim.lifts) {
      live.add(lift.id);
      let t = this.labels.get(lift.id);
      if (!t) {
        t = new Text({
          text: `#${lift.id}`,
          style: { fontFamily: FONT, fontSize: 11, fontWeight: '800', fill: 0x5b4a63 },
        });
        t.anchor.set(0.5, 1);
        this.labels.set(lift.id, t);
        this.liftLabels.addChild(t);
      }
      t.position.set(L.slotX(lift.slot) + SLOT_W / 2, L.floorY(lift.top + 1) - 1);
    }
    for (const [id, t] of this.labels) {
      if (!live.has(id)) {
        t.destroy();
        this.labels.delete(id);
      }
    }
  }
}
