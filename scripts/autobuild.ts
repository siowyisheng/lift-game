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

export function autoLayouts(scenario: Scenario): AutoLayout[] {
  const out: AutoLayout[] = [];
  const models = scenario.tools.lifts;
  for (const m of models) {
    for (let k = 1; k <= 5; k++) out.push({ name: `${k}× ${m}`, apply: (s) => lifts(s, k, m) });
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
