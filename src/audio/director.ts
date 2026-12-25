import type { Simulation, SimEvent } from '../sim/sim';
import type { Scene } from '../render/scene';
import { FLOOR_H, floorY } from '../render/world';
import { sectionAt } from './composer';
import type { AudioEngine } from './engine';

interface LiftMemory {
  state: string;
  doorOpen: number;
  riders: number;
}

/** Minimum seconds between two plays of the same kind of sound. */
const THROTTLE: Record<string, number> = { ding: 0.12, whoosh: 0.1, blip: 0.045, grumble: 0.3, step: 0.07 };

/**
 * Turns what happens in the Simulation into sound: positional effects for
 * on-screen Transport, and the music's Section and Tension.
 * Reads sim state only, so it cannot affect the deterministic simulation.
 */
export class AudioDirector {
  private lifts = new Map<number, LiftMemory>();
  private lastPlayed: Record<string, number> = {};
  private tension = 0;

  constructor(readonly engine: AudioEngine) {}

  /** New day: forget previous state without playing anything. */
  reset(): void {
    this.lifts.clear();
    this.tension = 0;
  }

  title(): void {
    this.engine.setState({ section: 'title', tension: 0, paused: false });
    this.engine.synth?.setHum(0, 0);
  }

  frame(sim: Simulation, scene: Scene, opts: { paused: boolean; speed: number; realDt: number }, events: SimEvent[]): void {
    // Music: Tension follows how many people are getting frustrated.
    let strained = 0;
    let active = 0;
    for (const p of sim.passengers.values()) {
      if (p.state !== 'waiting' && p.state !== 'queued') continue;
      active++;
      if (sim.frustration(p) >= 20) strained++;
    }
    const target = Math.min(1, strained / Math.max(4, active * 0.4));
    this.tension += (target - this.tension) * Math.min(1, opts.realDt * 0.6);
    this.engine.setState({ section: sectionAt(sim.clockMinute), tension: this.tension, paused: opts.paused });

    const synth = this.engine.synth;
    if (!synth || !this.engine.ready) {
      this.remember(sim);
      return;
    }
    if (opts.paused) {
      synth.setHum(0, 0);
      this.remember(sim);
      return;
    }

    const volume = opts.speed >= 4 ? 0.5 : opts.speed >= 2 ? 0.8 : 1;
    const w = scene.el.clientWidth;
    const h = scene.el.clientHeight;
    const place = (wx: number, wy: number) => {
      const s = scene.project(wx, wy);
      const visible = s.x >= -40 && s.x <= w + 40 && s.y >= -40 && s.y <= h + 40;
      return { visible, pan: Math.max(-0.85, Math.min(0.85, (s.x / w) * 2 - 1)) };
    };

    for (const lift of sim.lifts) {
      const before = this.lifts.get(lift.id);
      if (!before) continue;
      const where = place(lift.x + 0.5, floorY(lift.pos) + FLOOR_H / 2);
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

    // Escalator hum and footsteps on Stairs and Ramps, from what's in view.
    let hum = 0;
    let humPan = 0;
    let walkers = 0;
    let walkPan = 0;
    for (const f of sim.flights) {
      const where = place(f.x + f.width / 2, floorY(f.floor) + FLOOR_H / 2);
      if (!where.visible) continue;
      if (f.kind === 'escalator') {
        hum += 1;
        humPan += where.pan;
      } else if (f.riders.length > 0) {
        walkers += f.riders.length;
        walkPan = where.pan;
      }
    }
    synth.setHum(Math.min(1, hum / 4) * (volume * 0.8), hum ? humPan / hum : 0);
    if (walkers > 0 && this.allow('step', 0.35 / Math.min(4, walkers) / Math.max(1, opts.speed * 0.5))) {
      synth.footstep(walkPan, volume * Math.min(1, 0.4 + walkers * 0.1));
    }

    for (const e of events) {
      if (e.kind === 'stranded' || (e.kind === 'mood' && e.mood >= 2)) {
        const where = place(sim.building.width / 2, floorY(e.floor) + FLOOR_H / 2);
        if (where.visible && this.allow('grumble')) synth.grumble(where.pan, volume * (e.kind === 'stranded' ? 1 : 0.6));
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

  private allow(kind: string, gap = THROTTLE[kind] ?? 0): boolean {
    const now = performance.now() / 1000;
    if (now - (this.lastPlayed[kind] ?? -1) < gap) return false;
    this.lastPlayed[kind] = now;
    return true;
  }
}
