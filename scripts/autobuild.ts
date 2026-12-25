import { Simulation } from '../src/sim/sim';
import type { Scenario } from '../src/sim/scenarios';
import { FLIGHT_MODELS, type FlightKind, type LiftModelId } from '../src/sim/models';

/** One way to lay out a Building, used to tune Scenarios and to prove each can be passed. */
export interface AutoLayout {
  name: string;
  apply: (sim: Simulation) => boolean;
}

/** Columns that are free Circulation Space on every Floor between `bottom` and `top`. */
function freeColumns(sim: Simulation, bottom = sim.lowest, top = sim.highest): number[] {
  const out: number[] = [];
  for (let x = 0; x < sim.building.width; x++) {
    let ok = true;
    for (let f = bottom; f <= top && ok; f++) ok = sim.isFree(f, x);
    if (ok) out.push(x);
  }
  return out;
}

function lifts(sim: Simulation, k: number, model: LiftModelId): boolean {
  if (!sim.scenario.tools.lifts.includes(model)) return false;
  for (let i = 0; i < k; i++) {
    const cols = freeColumns(sim);
    if (cols.length === 0) return false;
    sim.buildLift(model, cols[0], sim.lowest, sim.highest);
  }
  return true;
}

/** Stack Flights over every Floor pair in one column of Cells. */
function stack(sim: Simulation, kind: FlightKind, dir: 1 | -1 | 0 = 0, from = sim.lowest, to = sim.highest): boolean {
  if (!sim.scenario.tools.flights.includes(kind)) return false;
  const w = FLIGHT_MODELS[kind].width;
  for (let x = 0; x + w <= sim.building.width; x++) {
    let ok = true;
    for (let f = from; f < to && ok; f++) ok = sim.canBuildFlight(kind, f, x) === null;
    if (!ok) continue;
    for (let f = from; f < to; f++) sim.buildFlight(kind, f, x, dir, (f - from) % 2 === 1);
    return true;
  }
  return false;
}

/**
 * Split the Building: `low` Lifts serve the lower half, `high` Lifts run
 * express from the bottom Floors to the upper half.
 */
function zoned(sim: Simulation, low: number, high: number, lowModel: LiftModelId, highModel: LiftModelId): boolean {
  if (!sim.scenario.tools.lifts.includes(lowModel) || !sim.scenario.tools.lifts.includes(highModel)) return false;
  const ground = Math.max(sim.lowest, 0);
  const mid = Math.round((ground + sim.highest) / 2);
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  for (let i = 0; i < low + high; i++) {
    const cols = freeColumns(sim);
    if (cols.length === 0) return false;
    const isLow = i < low;
    const lift = sim.buildLift(isLow ? lowModel : highModel, cols[0], sim.lowest, isLow ? mid : sim.highest);
    sim.setServiceZone(lift.id, isLow ? range(sim.lowest, mid) : [...range(sim.lowest, ground), ...range(mid, sim.highest)]);
  }
  return true;
}

/** Express shuttles to a Sky Lobby halfway up, with local Lifts below and above it. */
function skyLobby(sim: Simulation, shuttles: number, low: number, high: number): boolean {
  if (!sim.scenario.tools.lifts.includes('express') || !sim.scenario.tools.lifts.includes('standard')) return false;
  const ground = Math.max(sim.lowest, 0);
  const sky = Math.round((ground + sim.highest) / 2);
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const place = (model: 'standard' | 'express', bottom: number, top: number, zone: number[]) => {
    const cols = freeColumns(sim, bottom, top);
    if (cols.length === 0) return false;
    sim.setServiceZone(sim.buildLift(model, cols[0], bottom, top).id, zone);
    return true;
  };
  for (let i = 0; i < shuttles; i++) if (!place('express', sim.lowest, sky, [...range(sim.lowest, ground), sky])) return false;
  for (let i = 0; i < low; i++) if (!place('standard', sim.lowest, sky, range(sim.lowest, sky))) return false;
  for (let i = 0; i < high; i++) if (!place('standard', sky, sim.highest, range(sky, sim.highest))) return false;
  return true;
}

export function autoLayouts(scenario: Scenario): AutoLayout[] {
  const out: AutoLayout[] = [];
  const models = scenario.tools.lifts;
  const floors = scenario.rows.length;
  if (floors >= 20) {
    for (const [sh, lo, hi] of [[2, 2, 3], [3, 2, 3], [3, 3, 4], [4, 3, 4], [4, 4, 5], [5, 4, 6], [6, 5, 7]]) {
      out.push({ name: `sky lobby ${sh}+${lo}+${hi}`, apply: (s) => skyLobby(s, sh, lo, hi) });
    }
    for (let k = 7; k <= 10; k++) {
      out.push({ name: `${k}× standard`, apply: (s) => lifts(s, k, 'standard') });
      out.push({ name: `${k}× express`, apply: (s) => lifts(s, k, 'express') });
    }
    for (const [lo, hi] of [[4, 4], [4, 5], [5, 5]]) {
      out.push({ name: `zoned ${lo}+${hi} std/exp`, apply: (s) => zoned(s, lo, hi, 'standard', 'express') });
    }
  }
  if (floors >= 10) {
    for (const [lo, hi] of [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 4]]) {
      out.push({ name: `zoned ${lo}+${hi} std/exp`, apply: (s) => zoned(s, lo, hi, 'standard', 'express') });
      out.push({ name: `zoned ${lo}+${hi} std/std`, apply: (s) => zoned(s, lo, hi, 'standard', 'standard') });
    }
  }
  for (const m of models) {
    for (let k = 1; k <= 6; k++) out.push({ name: `${k}× ${m}`, apply: (s) => lifts(s, k, m) });
  }
  const best = models.includes('standard') ? 'standard' : models[0];
  for (let k = 0; k <= 3; k++) {
    const L = (s: Simulation) => k === 0 || lifts(s, k, best);
    out.push({ name: `${k}× lift + stairs`, apply: (s) => stack(s, 'stairs') && L(s) });
    out.push({ name: `${k}× lift + escalators`, apply: (s) => stack(s, 'escalator', 1) && stack(s, 'escalator', -1) && L(s) });
    out.push({ name: `${k}× lift + ramp`, apply: (s) => stack(s, 'ramp') && L(s) });
    out.push({ name: `${k}× lift + ramp + stairs`, apply: (s) => stack(s, 'ramp') && stack(s, 'stairs') && L(s) });
    out.push({ name: `${k}× lift + escalators + ramp`, apply: (s) => stack(s, 'escalator', 1) && stack(s, 'escalator', -1) && stack(s, 'ramp') && L(s) });
  }
  return out;
}

export interface AutoResult {
  name: string;
  spend: number;
  frustration: number;
  wait: number;
  stranded: number;
  stars: number;
  ms: number;
}

export function runAuto(scenario: Scenario, layout: AutoLayout): AutoResult | null {
  const sim = new Simulation(scenario);
  try {
    if (!layout.apply(sim)) return null;
  } catch {
    return null;
  }
  const t = performance.now();
  const r = sim.runToEnd();
  return {
    name: layout.name,
    spend: r.spend,
    frustration: r.averageFrustration,
    wait: r.averageWait,
    stranded: r.stranded,
    stars: r.stars,
    ms: performance.now() - t,
  };
}
