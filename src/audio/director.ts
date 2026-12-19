import type { Simulation, SimEvent } from '../sim/sim';
import { rushHourAt, type RushHour, type RushHourId } from '../sim/rush';
import type { Scene } from '../render/scene';
import { FLOOR_H, SLOT_W, STAIR_W } from '../render/layout';
import { sectionAt } from './composer';
import type { AudioEngine } from './engine';

interface LiftMemory {
  state: string;
  doorOpen: number;
  riders: number;
}

/** Minimum seconds between two plays of the same kind of sound. */
const THROTTLE: Record<string, number> = { ding: 0.12, whoosh: 0.1, blip: 0.045, grumble: 0.25 };

/**
 * Turns what happens in the Simulation into sound: positional effects for
 * on-screen Lifts, Rush Hour jingles, and the music's Section and Tension.
 * Reads sim state only, so it cannot affect the deterministic simulation.
 */
export class AudioDirector {
  private lifts = new Map<number, LiftMemory>();
  private lastPlayed: Record<string, number> = {};
  private rush: RushHourId | null = null;
  private tension = 0;
  onRushHour: (rush: RushHour) => void = () => {};

  constructor(private engine: AudioEngine) {}

  /** New day: forget previous state without playing anything. */
  reset(sim: Simulation): void {
    this.lifts.clear();
    this.tension = 0;
    this.rush = rushHourAt(sim.clockMinute)?.id ?? null;
  }

  title(): void {
    this.engine.setState({ section: 'title', tension: 0, paused: false });
  }

  frame(sim: Simulation, scene: Scene, opts: { paused: boolean; speed: number; realDt: number }, events: SimEvent[]): void {
    const minute = sim.clockMinute;
    const rush = rushHourAt(minute);

    // Music state
    const strained = [...sim.passengers.values()].filter(
      (p) => p.state === 'waiting' && sim.time - p.waitStart > p.patience * 0.5,
    ).length;
    const target = Math.min(1, strained / Math.max(4, sim.floors * 0.5));
    this.tension += (target - this.tension) * Math.min(1, opts.realDt * 0.6);
    this.engine.setState({
      section: sectionAt(minute, rush?.id === 'lunch'),
      tension: this.tension,
      paused: opts.paused,
    });

    const synth = this.engine.synth;
    if (!synth || !this.engine.ready) {
      this.remember(sim);
      return;
    }

    // Rush Hour announcements
    if ((rush?.id ?? null) !== this.rush) {
      this.rush = rush?.id ?? null;
      if (rush && !opts.paused) {
        synth.rushJingle();
        this.onRushHour(rush);
      }
    }

    if (opts.paused) {
      this.remember(sim);
      return;
    }

    const volume = opts.speed >= 4 ? 0.5 : opts.speed >= 2 ? 0.8 : 1;
    const layout = scene.geometry;
    const view = scene.app.screen;
    const place = (wx: number, wy: number) => {
      const s = scene.worldToScreen(wx, wy);
      const visible = s.x >= -40 && s.x <= view.width + 40 && s.y >= -40 && s.y <= view.height + 40;
      return { visible, pan: Math.max(-0.85, Math.min(0.85, (s.x / view.width) * 2 - 1)) };
    };

    for (const lift of sim.lifts) {
      const before = this.lifts.get(lift.id);
      if (!before) continue;
      const where = place(layout.slotX(lift.slot) + SLOT_W / 2, layout.floorY(lift.pos) - FLOOR_H / 2);
      if (!where.visible) continue;
      const arrived = before.doorOpen === 0 && lift.doorOpen > 0;
      const closing = lift.state === 'closing' && before.state !== 'closing';
      if (arrived) {
        if (this.allow('ding')) synth.ding(lift.modelId, lift.dir, where.pan, volume);
        if (this.allow('whoosh')) synth.whoosh(true, where.pan, volume * 0.8);
      } else if (closing && this.allow('whoosh')) {
        synth.whoosh(false, where.pan, volume * 0.8);
      }
      const delta = lift.passengerIds.length - before.riders;
      if (delta !== 0 && this.allow('blip')) synth.blip(delta > 0, lift.passengerIds.length, where.pan, volume);
    }

    for (const e of events) {
      if (e.kind === 'stairs') {
        const where = place(STAIR_W / 2, layout.floorY(e.floor) - FLOOR_H / 2);
        if (where.visible && this.allow('grumble')) synth.grumble(where.pan, volume);
      } else if (e.kind === 'built') {
        synth.build();
      } else if (e.kind === 'sold') {
        synth.coin();
      }
    }
    this.remember(sim);
  }

  private remember(sim: Simulation): void {
    const live = new Set<number>();
    for (const l of sim.lifts) {
      live.add(l.id);
      this.lifts.set(l.id, { state: l.state, doorOpen: l.doorOpen, riders: l.passengerIds.length });
    }
    for (const id of this.lifts.keys()) if (!live.has(id)) this.lifts.delete(id);
  }

  private allow(kind: string): boolean {
    const now = performance.now() / 1000;
    if (now - (this.lastPlayed[kind] ?? -1) < (THROTTLE[kind] ?? 0)) return false;
    this.lastPlayed[kind] = now;
    return true;
  }
}
