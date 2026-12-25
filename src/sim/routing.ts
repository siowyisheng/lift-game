import { MAX_EFFORT, PATIENCE, effortFrustration } from './effort';
import type { Flight, Leg, Lift } from './entities';
import { FLIGHT_MODELS, LIFT_MODELS } from './models';

/** Frustration-equivalent cost of one Game Second spent travelling or waiting. */
export const TIME_WEIGHT = 0.15;
/** A small nudge against needless changes of Transport (they cost no Frustration). */
const CHANGE_COST = 0.3;
const STOP_TIME = 3;

export interface PlanContext {
  lowest: number;
  highest: number;
  lifts: readonly Lift[];
  flights: readonly Flight[];
  /** Expected Game Seconds until `lift` picks someone up at `floor`. */
  liftWait(lift: Lift, floor: number): number;
  /** Expected Game Seconds in the Throughput queue of `flight` going `dir`. */
  flightWait(flight: Flight, dir: 1 | -1): number;
}

export interface PlanRequest {
  from: number;
  to: number;
  wheelbound: boolean;
  effort: number;
  /** Wait Time already accumulated this Journey. */
  wait: number;
}

export interface Plan {
  leg: Leg;
  cost: number;
}

/** Lifts a Passenger may ride. */
export function usableLift(lift: Lift, wheelbound: boolean): boolean {
  return !lift.selling && (wheelbound || !lift.wheelboundOnly);
}

export function usableFlight(flight: Flight, wheelbound: boolean): boolean {
  return !flight.selling && (!wheelbound || FLIGHT_MODELS[flight.kind].wheelbound);
}

type Edge = { lift: Lift; to: number } | { flight: Flight; to: number };

const E = MAX_EFFORT + 1;

/**
 * Plans Routes. A Route is scored by expected Frustration (Effort, and
 * waiting beyond Patience) plus a little for every second it takes. The
 * search runs over (Floor, Effort so far) because what Effort costs depends
 * on what came before. Results are cached until the next refresh.
 */
export class Router {
  private cache = new Map<string, Plan | null>();

  constructor(private ctx: PlanContext) {}

  /** Forget cached Routes: call when waits are re-estimated or the layout changes. */
  clear(): void {
    this.cache.clear();
  }

  /** The best Route's first Leg, or null if there is no Route at all. */
  plan(req: PlanRequest): Plan | null {
    if (req.from === req.to) return null;
    const key = `${req.from}|${req.to}|${req.wheelbound ? 1 : 0}|${req.effort}|${req.wait}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const plan = this.search(req);
    this.cache.set(key, plan);
    return plan;
  }

  /** What it would cost to stick with `leg` as the next step. */
  costVia(req: PlanRequest, leg: Leg): number {
    const forceKey = leg.kind === 'flight' ? `f${leg.flightId}` : `l${leg.to}:${leg.liftIds.join(',')}`;
    const key = `${req.from}|${req.to}|${req.wheelbound ? 1 : 0}|${req.effort}|${req.wait}|${forceKey}`;
    if (!this.cache.has(key)) this.cache.set(key, this.search(req, leg));
    return this.cache.get(key)?.cost ?? Infinity;
  }

  private search(req: PlanRequest, force?: Leg): Plan | null {
    const ctx = this.ctx;
    const lo = ctx.lowest;
    const floors = ctx.highest - lo + 1;
    const n = floors * E;
    const dist = new Float64Array(n).fill(Infinity);
    const first = new Array<Edge | null>(n).fill(null);
    const done = new Uint8Array(n);

    const liftsAt: Lift[][] = Array.from({ length: floors }, () => []);
    for (const l of ctx.lifts) {
      if (!usableLift(l, req.wheelbound)) continue;
      for (const f of l.serviceZone) liftsAt[f - lo].push(l);
    }
    const flightsFrom: { flight: Flight; to: number }[][] = Array.from({ length: floors }, () => []);
    for (const fl of ctx.flights) {
      if (!usableFlight(fl, req.wheelbound)) continue;
      if (fl.dir !== -1) flightsFrom[fl.floor - lo].push({ flight: fl, to: fl.floor + 1 });
      if (fl.dir !== 1) flightsFrom[fl.floor + 1 - lo].push({ flight: fl, to: fl.floor });
    }

    const waitCost = (w: number) => TIME_WEIGHT * w + Math.max(0, req.wait + w - PATIENCE) - Math.max(0, req.wait - PATIENCE);
    const start = (req.from - lo) * E + Math.min(MAX_EFFORT, req.effort);
    dist[start] = 0;
    const heap = new MinHeap();
    heap.push(start, 0);
    while (heap.size > 0) {
      const [s, d] = heap.pop();
      if (done[s] || d > dist[s]) continue;
      done[s] = 1;
      const floor = Math.floor(s / E) + lo;
      const e = s % E;
      if (floor === req.to) {
        const edge = first[s]!;
        return { leg: this.toLeg(req, edge), cost: d };
      }
      const isStart = s === start;
      const relax = (to: number, e2: number, cost: number, edge: Edge) => {
        if (isStart && force && !matches(force, edge)) return;
        const t = (to - lo) * E + e2;
        const nd = d + cost;
        if (nd < dist[t] - 1e-9) {
          dist[t] = nd;
          first[t] = isStart ? edge : first[s];
          heap.push(t, nd);
        }
      };
      for (const lift of liftsAt[floor - lo]) {
        const model = LIFT_MODELS[lift.modelId];
        const base = waitCost(ctx.liftWait(lift, floor)) + TIME_WEIGHT * (model.maxSpeed / model.acceleration + STOP_TIME) + CHANGE_COST;
        const perFloor = TIME_WEIGHT / model.maxSpeed;
        for (const g of lift.serviceZone) {
          if (g !== floor) relax(g, e, base + perFloor * Math.abs(g - floor), { lift, to: g });
        }
      }
      for (const { flight, to } of flightsFrom[floor - lo]) {
        const m = FLIGHT_MODELS[flight.kind];
        const dir = to > floor ? 1 : -1;
        const e2 = Math.min(MAX_EFFORT, e + m.effort);
        const effortCost = effortFrustration(e2) - effortFrustration(e);
        const cost = waitCost(ctx.flightWait(flight, dir)) + TIME_WEIGHT * (dir === 1 ? m.timeUp : m.timeDown) + effortCost + 0.05;
        relax(to, e2, cost, { flight, to });
      }
    }
    return null;
  }

  private toLeg(req: PlanRequest, edge: Edge): Leg {
    if ('flight' in edge) return { kind: 'flight', from: req.from, to: edge.to, flightId: edge.flight.id };
    const liftIds = this.ctx.lifts
      .filter((l) => usableLift(l, req.wheelbound) && l.serviceZone.includes(req.from) && l.serviceZone.includes(edge.to))
      .map((l) => l.id);
    return { kind: 'lift', from: req.from, to: edge.to, liftIds };
  }
}

function matches(leg: Leg, edge: Edge): boolean {
  if (leg.kind === 'flight') return 'flight' in edge && edge.flight.id === leg.flightId;
  return 'lift' in edge && edge.to === leg.to && leg.liftIds.includes(edge.lift.id);
}

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, val: number): void {
    const k = this.keys;
    const v = this.vals;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (v[p] <= v[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.keys;
    const v = this.vals;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length > 0) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && v[l] < v[m]) m = l;
        if (r < k.length && v[r] < v[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}
