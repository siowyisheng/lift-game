import { CIRCULATION, parseBuilding, type Building } from './building';
import { tenantDemand, type DemandProfile } from './demand';
import { MAX_EFFORT, MAX_FRUSTRATION, PATIENCE, journeyFrustration } from './effort';
import type { Direction, Flight, Leg, Lift, Passenger } from './entities';
import { FLIGHT_MODELS, LIFT_MODELS, REFUND_RATE, liftCost, type FlightKind, type LiftModel, type LiftModelId } from './models';
import { Rng } from './rng';
import { Router, usableFlight, usableLift, type PlanContext, type PlanRequest } from './routing';
import type { Scenario } from './scenarios';
import { DEFAULT_STRATEGY, type Strategy } from './strategy';
import { generateTrips, type Trip } from './traffic';
import { DAY_LENGTH, TICK, toClockMinute } from './time';

export type DispatchPolicy = 'nearest' | 'leastLoaded' | 'eta' | 'zoned';

export interface DispatcherSettings {
  policy: DispatchPolicy;
}

export interface SimStats {
  /** Journeys begun. */
  journeys: number;
  finished: number;
  stranded: number;
  /** Frustration and Wait Time summed over finished and Stranded Journeys. */
  frustrationSum: number;
  waitSum: number;
  longestWait: number;
}

export interface SimResult extends SimStats {
  averageFrustration: number;
  averageWait: number;
  spend: number;
  budgetCap: number;
  overBudget: boolean;
  /** Stars earned (0 if over the Budget Cap). */
  stars: number;
  /** Stars the Frustration alone would earn. */
  serviceStars: number;
}

export interface SimOptions {
  seed?: number;
  /** Replace the Tenant-generated traffic (used by tests). */
  trips?: Trip[];
}

export type SimEvent =
  | { kind: 'built'; id: number }
  | { kind: 'sold'; id: number; refund: number }
  | { kind: 'stranded'; passengerId: number; floor: number }
  | { kind: 'mood'; passengerId: number; floor: number; mood: number };

/** Frustration levels at which a Passenger's mood visibly worsens. */
export const MOOD_STEPS = [20, 50, 80];

const DESPAWN_AFTER = 3;
const RETHINK_INTERVAL = 0.2;
const BRAKE_TOLERANCE = 0.15;
const REPLAN_EVERY = 8;
/** Passengers only start reconsidering their Route after waiting this long. */
const REPLAN_AFTER = 8;
const ESTIMATE_EVERY = 1;
/** A new Route must look this much better before a waiting Passenger switches. */
const SWITCH_MARGIN = 1.5;

export type Transport = { kind: 'lift'; lift: Lift } | { kind: 'flight'; flight: Flight };

/**
 * The whole simulated day. Deterministic for a given Scenario, seed and
 * sequence of player edits (see docs/adr/0002-deterministic-headless-sim.md).
 */
export class Simulation {
  readonly scenario: Scenario;
  readonly building: Building;
  readonly lowest: number;
  readonly highest: number;
  time = 0;
  spend = 0;
  lifts: Lift[] = [];
  flights: Flight[] = [];
  passengers = new Map<number, Passenger>();
  strategies = new Map<string, Strategy>();
  dispatcher: DispatcherSettings = { policy: 'nearest' };
  stats: SimStats = { journeys: 0, finished: 0, stranded: 0, frustrationSum: 0, waitSum: 0, longestWait: 0 };
  events: SimEvent[] = [];
  readonly trips: Trip[];
  readonly demand: DemandProfile[];
  /** Bumped on every change to the layout. */
  layoutVersion = 0;

  /** occupancy[floor - lowest][x]: id of the Transport there, or 0. */
  private occupancy: number[][];
  private nextTrip = 0;
  private nextPassengerId = 1;
  private nextTransportId = 1;
  /** Waiting Passengers grouped by Floor, for fast lookup by Lifts. */
  private waiting = new Map<number, Passenger[]>();
  /** Dispatcher assignments: call key → Lift id. */
  private assignments = new Map<string, number>();
  private estimates = new Map<number, Float64Array>();
  private estimateAt = 0;
  private rng: Rng;
  private ctx: PlanContext;
  private router: Router;
  /** Per layout version: Floors with more than one kind of way out, for each mobility. */
  private choice: { version: number; flexible: Set<number>; wheelbound: Set<number> } = { version: -1, flexible: new Set(), wheelbound: new Set() };

  constructor(scenario: Scenario, strategies: Strategy[] = [DEFAULT_STRATEGY], options: SimOptions = {}) {
    const seed = options.seed ?? scenario.seed;
    this.scenario = scenario;
    this.building = parseBuilding(scenario.rows, scenario.lowest);
    this.lowest = this.building.lowest;
    this.highest = this.building.highest;
    this.rng = new Rng(seed);
    this.trips = options.trips
      ? [...options.trips].sort((a, b) => a.time - b.time)
      : generateTrips(this.building, new Rng(seed ^ 0x9e3779b9), { density: scenario.density });
    this.demand = tenantDemand(this.building, this.trips);
    this.occupancy = this.building.cells.map((row) => row.map(() => 0));
    for (const s of strategies) this.strategies.set(s.id, structuredClone(s));
    if (!this.strategies.has(DEFAULT_STRATEGY.id)) this.strategies.set(DEFAULT_STRATEGY.id, structuredClone(DEFAULT_STRATEGY));
    this.ctx = {
      lowest: this.lowest,
      highest: this.highest,
      lifts: this.lifts,
      flights: this.flights,
      liftWait: (lift, floor) => this.estimates.get(lift.id)?.[floor - this.lowest] ?? 10,
      flightWait: (flight, dir) => this.flightWait(flight, dir),
    };
    this.router = new Router(this.ctx);
  }

  get clockMinute(): number {
    return toClockMinute(this.time);
  }

  get isOver(): boolean {
    return this.time >= DAY_LENGTH;
  }

  /** The Day Clock has moved: undo is over and selling refunds only part of the cost. */
  get started(): boolean {
    return this.time > 0;
  }

  get floorCount(): number {
    return this.highest - this.lowest + 1;
  }

  // ───────────────────────────── layout queries ─────────────────────────────

  /** Whether a Cell is Circulation Space with nothing built on it. */
  isFree(floor: number, x: number, ignore = 0): boolean {
    const row = this.building.cells[floor - this.lowest];
    if (!row || x < 0 || x >= this.building.width) return false;
    const occ = this.occupancy[floor - this.lowest][x];
    return row[x] === CIRCULATION && (occ === 0 || occ === ignore);
  }

  transportAt(floor: number, x: number): Transport | null {
    const id = this.occupancy[floor - this.lowest]?.[x];
    if (!id) return null;
    const lift = this.lifts.find((l) => l.id === id);
    if (lift) return { kind: 'lift', lift };
    const flight = this.flights.find((f) => f.id === id);
    return flight ? { kind: 'flight', flight } : null;
  }

  lift(id: number): Lift | undefined {
    return this.lifts.find((l) => l.id === id);
  }

  flight(id: number): Flight | undefined {
    return this.flights.find((f) => f.id === id);
  }

  model(lift: Lift): LiftModel {
    return LIFT_MODELS[lift.modelId];
  }

  strategyOf(lift: Lift): Strategy {
    return this.strategies.get(lift.strategyId) ?? DEFAULT_STRATEGY;
  }

  // ───────────────────────────── player actions ─────────────────────────────

  canBuildLift(modelId: LiftModelId, x: number, bottom: number, top: number, ignore = 0): string | null {
    if (!this.scenario.tools.lifts.includes(modelId)) return 'That Lift Model is not available here.';
    if (bottom < this.lowest || top > this.highest || top - bottom < 1) return 'A Lift must span at least two Floors.';
    for (let f = bottom; f <= top; f++) if (!this.isFree(f, x, ignore)) return 'Lifts need a free column of Circulation Space.';
    return null;
  }

  buildLift(modelId: LiftModelId, x: number, bottom: number, top: number, strategyId = DEFAULT_STRATEGY.id): Lift {
    const err = this.canBuildLift(modelId, x, bottom, top);
    if (err) throw new Error(err);
    const cost = liftCost(LIFT_MODELS[modelId], bottom, top);
    this.spend += cost;
    const zone: number[] = [];
    for (let f = bottom; f <= top; f++) zone.push(f);
    const home = bottom <= 0 && top >= 0 ? 0 : bottom;
    const lift: Lift = {
      id: this.nextTransportId++,
      x,
      modelId,
      bottom,
      top,
      serviceZone: zone,
      strategyId: this.strategies.has(strategyId) ? strategyId : DEFAULT_STRATEGY.id,
      useDispatcher: this.scenario.tools.dispatcher,
      wheelboundOnly: false,
      pos: home,
      vel: 0,
      dir: 0,
      state: 'stopped',
      target: null,
      timer: 0,
      dwellLeft: 0,
      doorOpen: 0,
      passengerIds: [],
      carCalls: [],
      cost,
      selling: false,
      rethink: 0,
      tripsServed: 0,
      distance: 0,
    };
    this.lifts.push(lift);
    for (let f = bottom; f <= top; f++) this.occupancy[f - this.lowest][x] = lift.id;
    this.layoutChanged();
    this.events.push({ kind: 'built', id: lift.id });
    return lift;
  }

  /** Where a Flight of `kind` would go if placed over Cell `x`, or null if it can't fit. */
  fitFlight(kind: FlightKind, floor: number, x: number): number | null {
    if (floor < this.lowest || floor >= this.highest) return null;
    const w = FLIGHT_MODELS[kind].width;
    for (let start = x; start > x - w; start--) {
      let ok = true;
      for (let i = 0; i < w && ok; i++) ok = this.isFree(floor, start + i);
      if (ok) return start;
    }
    return null;
  }

  canBuildFlight(kind: FlightKind, floor: number, x: number): string | null {
    if (!this.scenario.tools.flights.includes(kind)) return `${FLIGHT_MODELS[kind].name} are not available here.`;
    if (floor < this.lowest || floor >= this.highest) return 'There is no Floor above to connect to.';
    const w = FLIGHT_MODELS[kind].width;
    for (let i = 0; i < w; i++) if (!this.isFree(floor, x + i)) return `${FLIGHT_MODELS[kind].name} ${kind === 'stairs' ? 'need' : 'needs'} ${w} free Cells side by side.`;
    return null;
  }

  buildFlight(kind: FlightKind, floor: number, x: number, dir: Direction | 0 = 0, flip = false): Flight {
    const err = this.canBuildFlight(kind, floor, x);
    if (err) throw new Error(err);
    const model = FLIGHT_MODELS[kind];
    const flight: Flight = {
      id: this.nextTransportId++,
      kind,
      floor,
      x,
      width: model.width,
      dir: kind === 'escalator' ? (dir === 0 ? 1 : dir) : 0,
      flip,
      cost: model.cost,
      selling: false,
      queueUp: [],
      queueDown: [],
      nextFreeUp: 0,
      nextFreeDown: 0,
      riders: [],
      carried: 0,
    };
    this.spend += flight.cost;
    this.flights.push(flight);
    for (let i = 0; i < flight.width; i++) this.occupancy[floor - this.lowest][x + i] = flight.id;
    this.layoutChanged();
    this.events.push({ kind: 'built', id: flight.id });
    return flight;
  }

  /** What selling `id` now would give back. */
  refundFor(id: number): number {
    const t = this.lift(id) ?? this.flight(id);
    if (!t) return 0;
    return this.started ? Math.round(t.cost * REFUND_RATE) : t.cost;
  }

  /**
   * Sell a Transport. Before the day starts this is an undo: it goes at once,
   * with a full refund. Afterwards it stops taking people, empties, and goes.
   */
  sell(id: number): void {
    const lift = this.lift(id);
    if (lift && !lift.selling) {
      lift.selling = true;
      if (lift.passengerIds.length === 0) this.removeLift(lift);
      else this.layoutChanged();
    }
    const flight = this.flight(id);
    if (flight && !flight.selling) {
      flight.selling = true;
      this.layoutChanged();
      if (flight.riders.length === 0) this.removeFlight(flight);
    }
  }

  /** Change a Lift's span. Only while its car is empty. */
  canResizeLift(id: number, bottom: number, top: number): string | null {
    const lift = this.lift(id);
    if (!lift) return 'No such Lift.';
    if (lift.passengerIds.length > 0 || lift.state !== 'stopped') return 'Wait until the car is empty and stopped.';
    return this.canBuildLift(lift.modelId, lift.x, bottom, top, lift.id);
  }

  resizeLift(id: number, bottom: number, top: number): void {
    const err = this.canResizeLift(id, bottom, top);
    if (err) throw new Error(err);
    const lift = this.lift(id)!;
    const model = this.model(lift);
    const newCost = liftCost(model, bottom, top);
    const delta = newCost - lift.cost;
    this.spend += delta > 0 || !this.started ? delta : Math.round(delta * REFUND_RATE);
    lift.cost = newCost;
    for (let f = lift.bottom; f <= lift.top; f++) this.occupancy[f - this.lowest][lift.x] = 0;
    const keep = lift.serviceZone.filter((f) => f >= bottom && f <= top);
    for (let f = bottom; f <= top; f++) {
      this.occupancy[f - this.lowest][lift.x] = lift.id;
      if (f < lift.bottom || f > lift.top) keep.push(f);
    }
    lift.bottom = bottom;
    lift.top = top;
    lift.serviceZone = [...new Set(keep)].sort((a, b) => a - b);
    if (lift.serviceZone.length < 2) lift.serviceZone = [bottom, top];
    lift.pos = Math.max(bottom, Math.min(top, Math.round(lift.pos)));
    lift.vel = 0;
    lift.dir = 0;
    lift.target = null;
    lift.carCalls = [];
    this.layoutChanged();
  }

  setServiceZone(id: number, floors: number[]): void {
    const lift = this.lift(id);
    if (!lift) return;
    const zone = [...new Set(floors)].filter((f) => f >= lift.bottom && f <= lift.top).sort((a, b) => a - b);
    if (zone.length < 2) return;
    lift.serviceZone = zone;
    this.layoutChanged();
  }

  setLiftStrategy(id: number, strategyId: string): void {
    const lift = this.lift(id);
    if (lift && this.strategies.has(strategyId)) lift.strategyId = strategyId;
  }

  setUseDispatcher(id: number, on: boolean): void {
    const lift = this.lift(id);
    if (lift && this.scenario.tools.dispatcher) {
      lift.useDispatcher = on;
      this.assignments.clear();
    }
  }

  setWheelboundOnly(id: number, on: boolean): void {
    const lift = this.lift(id);
    if (lift && this.scenario.tools.wheelboundOnly && lift.wheelboundOnly !== on) {
      lift.wheelboundOnly = on;
      this.layoutChanged();
    }
  }

  /** Reverse an Escalator. People already on it finish their ride. */
  flipEscalator(id: number): void {
    const flight = this.flight(id);
    if (!flight || flight.kind !== 'escalator') return;
    flight.dir = flight.dir === 1 ? -1 : 1;
    this.layoutChanged();
  }

  upsertStrategy(strategy: Strategy): void {
    this.strategies.set(strategy.id, structuredClone(strategy));
  }

  deleteStrategy(id: string): void {
    if (id === DEFAULT_STRATEGY.id) return;
    this.strategies.delete(id);
    for (const l of this.lifts) if (l.strategyId === id) l.strategyId = DEFAULT_STRATEGY.id;
  }

  // ───────────────────────────────── stepping ────────────────────────────────

  /** Advance by `seconds` of Game Time in fixed ticks. */
  advance(seconds: number): void {
    const ticks = Math.round(seconds / TICK);
    for (let i = 0; i < ticks && !this.isOver; i++) this.tick();
  }

  runToEnd(): SimResult {
    while (!this.isOver) this.tick();
    return this.result();
  }

  tick(): void {
    const dt = TICK;
    if (this.time >= this.estimateAt) {
      this.estimateAt = this.time + ESTIMATE_EVERY;
      this.indexWaiting();
      this.updateEstimates();
      this.router.clear();
    }
    this.spawnTrips();
    this.updateWaiting();
    this.indexWaiting();
    this.dispatch();
    for (const lift of [...this.lifts]) this.updateLift(lift, dt);
    for (const flight of [...this.flights]) this.updateFlight(flight, dt);
    this.despawn();
    this.time += dt;
  }

  /** A Passenger's Frustration right now. */
  frustration(p: Passenger): number {
    if (p.state === 'done' || p.state === 'stranded') return p.finalFrustration;
    return journeyFrustration(p.effort, this.waitSoFar(p));
  }

  waitSoFar(p: Passenger): number {
    return p.waitDone + (p.state === 'waiting' || p.state === 'queued' ? this.time - p.waitStart : 0);
  }

  result(): SimResult {
    let frustration = this.stats.frustrationSum;
    let wait = this.stats.waitSum;
    let count = this.stats.finished + this.stats.stranded;
    let longest = this.stats.longestWait;
    for (const p of this.passengers.values()) {
      if (p.state === 'done' || p.state === 'stranded') continue;
      frustration += this.frustration(p);
      const w = this.waitSoFar(p);
      wait += w;
      longest = Math.max(longest, w);
      count += 1;
    }
    const averageFrustration = count === 0 ? 0 : frustration / count;
    const averageWait = count === 0 ? 0 : wait / count;
    const cap = this.scenario.budgetCap;
    const overBudget = this.spend > cap;
    let serviceStars = 0;
    for (let i = 0; i < 3; i++) if (averageFrustration <= this.scenario.stars[i]) serviceStars = i + 1;
    return {
      ...this.stats,
      longestWait: longest,
      averageFrustration,
      averageWait,
      spend: this.spend,
      budgetCap: cap,
      overBudget,
      serviceStars,
      stars: overBudget ? 0 : serviceStars,
    };
  }

  // ───────────────────────────────── passengers ──────────────────────────────

  private spawnTrips(): void {
    while (this.nextTrip < this.trips.length && this.trips[this.nextTrip].time <= this.time) {
      const trip = this.trips[this.nextTrip++];
      const from = this.building.tenants[trip.from];
      const to = this.building.tenants[trip.to];
      const p: Passenger = {
        id: this.nextPassengerId++,
        fromTenant: from.id,
        toTenant: to.id,
        wheelbound: trip.wheelbound,
        floor: from.floor,
        destination: to.floor,
        state: 'waiting',
        leg: null,
        waitDone: 0,
        waitStart: this.time,
        effort: 0,
        finalFrustration: 0,
        mood: 0,
        plannedVersion: -1,
        replanAt: 0,
        liftId: null,
        progress: 0,
        startedAt: this.time,
        endedAt: 0,
        look: Math.floor(this.rng.next() * 1e9),
      };
      this.passengers.set(p.id, p);
      this.stats.journeys += 1;
      this.arrive(p);
    }
  }

  /** Arrived at a Floor: finish the Journey, or plan the next Leg. */
  private arrive(p: Passenger): void {
    p.liftId = null;
    p.progress = 0;
    if (p.floor === p.destination) {
      this.finish(p, 'done');
      return;
    }
    p.waitStart = this.time;
    p.leg = null;
    if (!this.plan(p)) this.finish(p, 'stranded');
  }

  private finish(p: Passenger, state: 'done' | 'stranded'): void {
    const wait = this.waitSoFar(p);
    p.waitDone = wait;
    p.finalFrustration = state === 'stranded' ? MAX_FRUSTRATION : journeyFrustration(p.effort, wait);
    p.state = state;
    p.leg = null;
    p.endedAt = this.time;
    this.stats.frustrationSum += p.finalFrustration;
    this.stats.waitSum += wait;
    this.stats.longestWait = Math.max(this.stats.longestWait, wait);
    if (state === 'done') this.stats.finished += 1;
    else {
      this.stats.stranded += 1;
      this.events.push({ kind: 'stranded', passengerId: p.id, floor: p.floor });
    }
  }

  private request(p: Passenger): PlanRequest {
    // Waits are bucketed so similar Passengers can share a cached Route.
    const w = this.waitSoFar(p);
    const wait = w >= PATIENCE ? PATIENCE : Math.floor(w / 15) * 15;
    return { from: p.floor, to: p.destination, wheelbound: p.wheelbound, effort: p.effort, wait };
  }


  /** Plan and join the first Leg of the best Route. False if there's no Route at all. */
  private plan(p: Passenger): boolean {
    p.plannedVersion = this.layoutVersion;
    p.replanAt = this.time + REPLAN_EVERY + (p.id % 10) * 0.3;
    const plan = this.router.plan(this.request(p));
    if (!plan) return false;
    this.join(p, plan.leg);
    return true;
  }

  private join(p: Passenger, leg: Leg): void {
    this.leave(p);
    p.leg = leg;
    if (leg.kind === 'lift') {
      p.state = 'waiting';
    } else {
      p.state = 'queued';
      const flight = this.flight(leg.flightId)!;
      (leg.to > leg.from ? flight.queueUp : flight.queueDown).push(p.id);
    }
  }

  /** Step out of any Throughput queue. */
  private leave(p: Passenger): void {
    if (p.state !== 'queued' || p.leg?.kind !== 'flight') return;
    const flight = this.flight(p.leg.flightId);
    if (!flight) return;
    const q = p.leg.to > p.leg.from ? flight.queueUp : flight.queueDown;
    const i = q.indexOf(p.id);
    if (i >= 0) q.splice(i, 1);
  }

  /** Waiting and queued Passengers reconsider: after layout changes, and now and then. */
  private updateWaiting(): void {
    for (const p of this.passengers.values()) {
      if (p.state !== 'waiting' && p.state !== 'queued') continue;
      this.checkMood(p);
      const stale = p.plannedVersion !== this.layoutVersion;
      if (!stale && (this.time < p.replanAt || this.time - p.waitStart < REPLAN_AFTER || !this.hasChoice(p))) continue;
      p.plannedVersion = this.layoutVersion;
      p.replanAt = this.time + REPLAN_EVERY;
      const req = this.request(p);
      const best = this.router.plan(req);
      if (!best) {
        this.leave(p);
        this.finish(p, 'stranded');
        continue;
      }
      const current = p.leg && this.legStillValid(p) ? this.router.costVia(req, p.leg) : Infinity;
      if (best.cost < current - SWITCH_MARGIN) this.join(p, best.leg);
      else if (p.leg?.kind === 'lift' && best.leg.kind === 'lift' && best.leg.to === p.leg.to) {
        p.leg = best.leg; // pick up any new Lifts for the same ride
      }
    }
  }

  /** Whether a Passenger's Floor offers any alternative worth re-planning for. */
  private hasChoice(p: Passenger): boolean {
    if (this.choice.version !== this.layoutVersion) {
      const flexible = new Set<number>();
      const wheelbound = new Set<number>();
      for (let f = this.lowest; f <= this.highest; f++) {
        for (const wb of [false, true]) {
          const kinds = new Set<string>();
          for (const l of this.lifts) {
            if (usableLift(l, wb) && l.serviceZone.includes(f)) kinds.add(l.serviceZone.join(','));
          }
          for (const fl of this.flights) {
            if (usableFlight(fl, wb) && (fl.floor === f || fl.floor + 1 === f)) kinds.add(`f${fl.id}`);
          }
          if (kinds.size > 1) (wb ? wheelbound : flexible).add(f);
        }
      }
      this.choice = { version: this.layoutVersion, flexible, wheelbound };
    }
    return (p.wheelbound ? this.choice.wheelbound : this.choice.flexible).has(p.floor);
  }

  private legStillValid(p: Passenger): boolean {
    const leg = p.leg!;
    if (leg.kind === 'flight') {
      const f = this.flight(leg.flightId);
      return !!f && usableFlight(f, p.wheelbound) && (f.dir === 0 || f.dir === Math.sign(leg.to - leg.from));
    }
    return leg.liftIds.some((id) => {
      const l = this.lift(id);
      return l && !l.selling && l.serviceZone.includes(leg.from) && l.serviceZone.includes(leg.to);
    });
  }

  private checkMood(p: Passenger): void {
    const f = this.frustration(p);
    while (p.mood < MOOD_STEPS.length && f >= MOOD_STEPS[p.mood]) {
      p.mood += 1;
      this.events.push({ kind: 'mood', passengerId: p.id, floor: p.floor, mood: p.mood });
    }
  }

  private indexWaiting(): void {
    this.waiting.clear();
    for (const p of this.passengers.values()) {
      if (p.state !== 'waiting' || p.leg?.kind !== 'lift') continue;
      const list = this.waiting.get(p.floor);
      if (list) list.push(p);
      else this.waiting.set(p.floor, [p]);
    }
  }

  private despawn(): void {
    for (const [id, p] of this.passengers) {
      if ((p.state === 'done' || p.state === 'stranded') && this.time - p.endedAt > DESPAWN_AFTER) this.passengers.delete(id);
    }
  }

  private layoutChanged(): void {
    this.layoutVersion += 1;
    this.assignments.clear();
    this.estimateAt = 0;
    this.router.clear();
  }

  // ─────────────────────────────── estimates ────────────────────────────────

  /** Expected waits for every Lift at every Floor it serves, refreshed each second. */
  private updateEstimates(): void {
    this.estimates.clear();
    for (const lift of this.lifts) {
      const model = this.model(lift);
      const strat = this.strategyOf(lift);
      const stopCost = 2 * model.doorTime + strat.doorDwell + 2 * model.boardTime + 1;
      const span = lift.serviceZone[lift.serviceZone.length - 1] - lift.serviceZone[0];
      const cycle = (2 * span) / model.maxSpeed + Math.min(lift.serviceZone.length, 6) * stopCost;
      const busy = 0.5 * lift.carCalls.length * stopCost;
      const arr = new Float64Array(this.floorCount).fill(Infinity);
      for (const f of lift.serviceZone) {
        let backlog = 0;
        for (const p of this.waiting.get(f) ?? []) {
          const leg = p.leg;
          if (leg?.kind === 'lift' && leg.liftIds.includes(lift.id)) backlog += (p.wheelbound ? 2 : 1) / leg.liftIds.length;
        }
        const travel = Math.abs(lift.pos - f) / model.maxSpeed;
        arr[f - this.lowest] = 2 + 0.7 * travel + busy + (backlog / model.capacity) * cycle;
      }
      this.estimates.set(lift.id, arr);
    }
  }

  private flightWait(flight: Flight, dir: 1 | -1): number {
    const model = FLIGHT_MODELS[flight.kind];
    const queue = dir === 1 ? flight.queueUp : flight.queueDown;
    let units = 0;
    for (const id of queue) units += this.passengers.get(id)?.wheelbound ? 2 : 1;
    const next = dir === 1 ? flight.nextFreeUp : flight.nextFreeDown;
    return Math.max(0, next - this.time) + units * model.interval;
  }

  // ───────────────────────────────── flights ─────────────────────────────────

  private updateFlight(flight: Flight, dt: number): void {
    const model = FLIGHT_MODELS[flight.kind];
    for (const dir of [1, -1] as const) {
      const queue = dir === 1 ? flight.queueUp : flight.queueDown;
      while (queue.length > 0 && this.time >= (dir === 1 ? flight.nextFreeUp : flight.nextFreeDown)) {
        const p = this.passengers.get(queue.shift()!);
        if (!p) continue;
        p.waitDone += this.time - p.waitStart;
        p.state = 'climbing';
        p.progress = 0;
        flight.riders.push(p.id);
        const next = this.time + model.interval * (p.wheelbound ? 2 : 1);
        if (dir === 1) flight.nextFreeUp = next;
        else flight.nextFreeDown = next;
      }
    }
    for (const id of [...flight.riders]) {
      const p = this.passengers.get(id);
      if (!p || p.leg?.kind !== 'flight') {
        flight.riders = flight.riders.filter((r) => r !== id);
        continue;
      }
      const up = p.leg.to > p.leg.from;
      p.progress += dt / (up ? model.timeUp : model.timeDown);
      if (p.progress >= 1) {
        flight.riders = flight.riders.filter((r) => r !== id);
        flight.carried += 1;
        p.floor = p.leg.to;
        p.effort = Math.min(MAX_EFFORT, p.effort + model.effort);
        this.checkMood(p);
        this.arrive(p);
      }
    }
    if (flight.selling && flight.riders.length === 0) this.removeFlight(flight);
  }

  private removeFlight(flight: Flight): void {
    const refund = this.refundFor(flight.id);
    this.spend -= refund;
    this.flights.splice(this.flights.indexOf(flight), 1);
    for (let i = 0; i < flight.width; i++) this.occupancy[flight.floor - this.lowest][flight.x + i] = 0;
    for (const id of [...flight.queueUp, ...flight.queueDown]) {
      const p = this.passengers.get(id);
      if (p) p.plannedVersion = -1;
    }
    flight.queueUp = [];
    flight.queueDown = [];
    this.layoutChanged();
    this.events.push({ kind: 'sold', id: flight.id, refund });
  }

  // ──────────────────────────────── dispatcher ───────────────────────────────

  private callKey(p: Passenger): string {
    const leg = p.leg as Extract<Leg, { kind: 'lift' }>;
    if (leg.key === undefined) leg.key = `${p.floor}:${legDir(p)}:${leg.liftIds.join(',')}`;
    return leg.key;
  }

  private dispatched(lift: Lift): boolean {
    return this.scenario.tools.dispatcher && lift.useDispatcher && !lift.selling;
  }

  private dispatch(): void {
    if (!this.scenario.tools.dispatcher) return;
    const live = new Map<string, Passenger>();
    for (const list of this.waiting.values()) {
      for (const p of list) {
        const key = this.callKey(p);
        if (!live.has(key)) live.set(key, p);
      }
    }
    for (const key of [...this.assignments.keys()]) {
      const lift = this.lift(this.assignments.get(key)!);
      if (!live.has(key) || !lift || !this.dispatched(lift)) this.assignments.delete(key);
    }
    for (const [key, p] of live) {
      if (this.assignments.has(key)) continue;
      const ids = liftIdsOf(p);
      const candidates = this.lifts.filter((l) => this.dispatched(l) && ids.includes(l.id) && !this.isFull(l));
      if (candidates.length === 0) continue;
      const best = this.chooseLift(candidates, p.floor, legDir(p), ids);
      this.assignments.set(key, best.id);
    }
  }

  private chooseLift(candidates: Lift[], floor: number, dir: Direction, eligible: number[]): Lift {
    const score = (l: Lift): number => {
      switch (this.dispatcher.policy) {
        case 'nearest':
          return Math.abs(l.pos - floor);
        case 'leastLoaded':
          return this.load(l) + 2 * this.assignedCount(l) + 0.01 * Math.abs(l.pos - floor);
        case 'eta':
          return this.estimateArrival(l, floor, dir);
        case 'zoned':
          return this.zoneScore(l, floor, eligible);
      }
    };
    let best = candidates[0];
    let bestScore = score(best);
    for (const l of candidates.slice(1)) {
      const s = score(l);
      if (s < bestScore - 1e-9) {
        best = l;
        bestScore = s;
      }
    }
    return best;
  }

  private assignedCount(lift: Lift): number {
    let n = 0;
    for (const id of this.assignments.values()) if (id === lift.id) n++;
    return n;
  }

  /** Rough Game Seconds until `lift` could pick someone up at `floor` heading `dir`. */
  estimateArrival(lift: Lift, floor: number, dir: Direction): number {
    const model = this.model(lift);
    const strat = this.strategyOf(lift);
    const stopCost = 2 * model.doorTime + strat.doorDwell + 2 * model.boardTime + 1;
    const stops = [...lift.carCalls, ...this.assignedFloors(lift)];
    const travel = (d: number) => d / model.maxSpeed + (d > 0 ? model.maxSpeed / model.acceleration : 0);
    if (lift.dir === 0 || stops.length === 0) {
      return travel(Math.abs(lift.pos - floor)) + 0.5 * this.assignedCount(lift) * stopCost;
    }
    const ahead = (f: number) => (f - lift.pos) * lift.dir >= 0;
    if (lift.dir === dir && ahead(floor)) {
      const between = stops.filter((f) => ahead(f) && (floor - f) * lift.dir > 0).length;
      return travel(Math.abs(floor - lift.pos)) + between * stopCost;
    }
    const far = stops.reduce((m, f) => (lift.dir === 1 ? Math.max(m, f) : Math.min(m, f)), lift.pos);
    return travel(Math.abs(far - lift.pos) + Math.abs(far - floor)) + stops.length * stopCost;
  }

  private zoneScore(lift: Lift, floor: number, eligible: number[]): number {
    const group = this.lifts.filter((l) => eligible.includes(l.id) && this.dispatched(l)).sort((a, b) => a.id - b.id);
    const all = [...new Set(group.flatMap((l) => l.serviceZone))].sort((a, b) => a - b);
    const index = group.findIndex((l) => l.id === lift.id);
    const band = Math.ceil(all.length / group.length);
    const lo = all[index * band] ?? Infinity;
    const hi = all[Math.min(all.length - 1, (index + 1) * band - 1)] ?? -Infinity;
    const inBand = floor >= lo && floor <= hi;
    return (inBand ? 0 : 1000) + Math.abs(lift.pos - floor);
  }

  private assignedFloors(lift: Lift): number[] {
    const out: number[] = [];
    for (const [key, id] of this.assignments) if (id === lift.id) out.push(Number(key.split(':')[0]));
    return out;
  }

  // ─────────────────────────────────── lifts ─────────────────────────────────

  /** Places taken in the car; a Wheelbound Passenger takes two. */
  load(lift: Lift): number {
    let n = 0;
    for (const id of lift.passengerIds) n += this.passengers.get(id)?.wheelbound ? 2 : 1;
    return n;
  }

  private isFull(lift: Lift): boolean {
    const cap = this.model(lift).capacity;
    const threshold = Math.min(cap, Math.max(1, Math.ceil(this.strategyOf(lift).fullThreshold * cap)));
    return this.load(lift) >= threshold;
  }

  /** Waiting Passengers at `floor` this Lift could carry. */
  private eligibleAt(lift: Lift, floor: number): Passenger[] {
    const list = this.waiting.get(floor);
    if (!list) return [];
    return list.filter((p) => p.state === 'waiting' && liftIdsOf(p).includes(lift.id));
  }

  /** Hall Calls this Lift is currently answering, as floors per direction. */
  private hallCalls(lift: Lift): { up: number[]; down: number[] } {
    const up: number[] = [];
    const down: number[] = [];
    if (lift.selling || this.isFull(lift)) return { up, down };
    const strat = this.strategyOf(lift);
    const dispatched = this.dispatched(lift);
    const home = this.homeFloor(lift);
    for (const [floor, list] of this.waiting) {
      if (!dispatched && strat.sweep === 'shuttle' && floor !== home) continue;
      let u = false;
      let d = false;
      for (const p of list) {
        if (!liftIdsOf(p).includes(lift.id)) continue;
        if (dispatched && this.assignments.get(this.callKey(p)) !== lift.id) continue;
        if (legDir(p) === 1) u = true;
        else d = true;
      }
      if (u) up.push(floor);
      if (d) down.push(floor);
    }
    return { up, down };
  }

  homeFloor(lift: Lift): number {
    const zone = lift.serviceZone;
    const home = this.strategyOf(lift).home;
    switch (home.kind) {
      case 'lobby':
        return zone.includes(0) ? 0 : zone[0];
      case 'middle':
        return zone[Math.floor((zone.length - 1) / 2)];
      case 'stay':
        return Math.round(lift.pos);
      case 'floor':
        return zone.reduce((best, f) => (Math.abs(f - home.floor) < Math.abs(best - home.floor) ? f : best), zone[0]);
    }
  }

  /** Direction Passengers may board in at `floor`, or 0 if any direction is fine. */
  private boardingDir(lift: Lift, floor: number): Direction | 0 {
    const calls = lift.carCalls.filter((f) => f !== floor);
    if (calls.length > 0) {
      if (lift.dir !== 0 && calls.some((f) => (f - floor) * lift.dir > 0)) return lift.dir;
      if (this.strategyOf(lift).sweep === 'nearest') {
        const nearest = closest(calls, floor);
        return nearest > floor ? 1 : -1;
      }
      return calls[0] > floor ? 1 : -1;
    }
    const here = this.eligibleAt(lift, floor);
    if (here.length === 0) return 0;
    if (lift.dir !== 0 && here.some((p) => legDir(p) === lift.dir)) return lift.dir;
    return legDir(here[0]);
  }

  private wantsToOpen(lift: Lift, floor: number): boolean {
    if (lift.carCalls.includes(floor)) return true;
    if (lift.selling || this.isFull(lift)) return false;
    const strat = this.strategyOf(lift);
    if (!this.dispatched(lift) && strat.sweep === 'shuttle' && floor !== this.homeFloor(lift)) return false;
    const here = this.eligibleAt(lift, floor);
    if (here.length === 0) return false;
    const dir = this.boardingDir(lift, floor);
    if (dir === 0) return true;
    if (lift.carCalls.length > 0) return here.some((p) => legDir(p) === dir);
    if (here.some((p) => legDir(p) === lift.dir || lift.dir === 0)) return true;
    const { up, down } = this.hallCalls(lift);
    const pendingAhead = [...up, ...down].some((f) => f !== floor && (f - floor) * (lift.dir || 1) > 0);
    return !pendingAhead;
  }

  /**
   * Choose the next stop. `from` is the first Floor the Lift can still stop
   * at; `moving` is the direction it is committed to (0 if stopped).
   */
  private decide(lift: Lift, from: number, moving: Direction | 0): number | null {
    const { up, down } = this.hallCalls(lift);
    const here = Math.round(lift.pos);
    const notHere = (f: number) => moving !== 0 || f !== here;
    const car = lift.carCalls.filter(notHere);
    const hu = up.filter(notHere);
    const hd = down.filter(notHere);
    const any = car.length + hu.length + hd.length > 0;
    const sweep = this.dispatched(lift) ? 'collective' : this.strategyOf(lift).sweep;

    if (sweep === 'nearest') {
      const all = [...car, ...hu, ...hd];
      if (moving !== 0) {
        const ahead = all.filter((f) => (f - from) * moving >= 0);
        if (ahead.length > 0) return closest(ahead, from);
      } else if (all.length > 0) {
        return closest(all, from);
      }
    } else {
      const order: Direction[] = moving !== 0 ? [moving] : this.preferredDirs(lift, from, [...car, ...hu, ...hd]);
      for (const d of order) {
        const ahead = (f: number) => (f - from) * d >= 0;
        const same = [...car.filter(ahead), ...(d === 1 ? hu : hd).filter(ahead)];
        if (same.length > 0) return closest(same, from);
        const turn = (d === 1 ? hd : hu).filter(ahead);
        if (turn.length > 0) return d === 1 ? Math.max(...turn) : Math.min(...turn);
      }
    }

    if (any && moving !== 0) return from;
    if (any) return null;
    const home = this.homeFloor(lift);
    if (moving === 0) return home === here ? null : home;
    return (home - from) * moving >= 0 ? home : from;
  }

  private preferredDirs(lift: Lift, from: number, requests: number[]): Direction[] {
    if (lift.dir !== 0) return [lift.dir, (-lift.dir) as Direction];
    if (requests.length === 0) return [1, -1];
    return closest(requests, from) >= from ? [1, -1] : [-1, 1];
  }

  /** First Floor the Lift can stop at, given its speed and braking. */
  private earliestStop(lift: Lift): number {
    const a = this.model(lift).acceleration;
    const v = Math.abs(lift.vel);
    const braking = (v * v) / (2 * a);
    const s = Math.sign(lift.vel) || lift.dir || 1;
    const edge = lift.pos + s * braking;
    const f = s > 0 ? Math.ceil(edge - BRAKE_TOLERANCE) : Math.floor(edge + BRAKE_TOLERANCE);
    const reachable = lift.serviceZone.filter((z) => (z - f) * s >= 0);
    if (reachable.length === 0) return s > 0 ? lift.top : lift.bottom;
    return s > 0 ? Math.min(...reachable) : Math.max(...reachable);
  }

  private updateLift(lift: Lift, dt: number): void {
    const model = this.model(lift);
    const floor = Math.round(lift.pos);
    switch (lift.state) {
      case 'stopped': {
        lift.doorOpen = 0;
        if (lift.selling && lift.passengerIds.length === 0) {
          this.removeLift(lift);
          return;
        }
        if (this.wantsToOpen(lift, floor)) {
          lift.state = 'opening';
          lift.timer = model.doorTime;
          return;
        }
        const target = this.decide(lift, floor, 0);
        if (target === null || target === floor) {
          lift.dir = 0;
          return;
        }
        lift.target = target;
        lift.dir = target > floor ? 1 : -1;
        lift.state = 'moving';
        lift.rethink = RETHINK_INTERVAL;
        return;
      }
      case 'moving':
        this.move(lift, dt);
        return;
      case 'opening':
        lift.timer -= dt;
        lift.doorOpen = 1 - Math.max(0, lift.timer) / model.doorTime;
        if (lift.timer <= 0) {
          lift.state = 'open';
          lift.doorOpen = 1;
          lift.timer = 0;
          lift.dwellLeft = this.strategyOf(lift).doorDwell;
        }
        return;
      case 'open':
        this.serveFloor(lift, floor, dt);
        return;
      case 'closing':
        lift.timer -= dt;
        lift.doorOpen = Math.max(0, lift.timer) / model.doorTime;
        if (lift.timer <= 0) {
          lift.state = 'stopped';
          lift.doorOpen = 0;
          for (const [key, id] of [...this.assignments]) {
            if (id === lift.id && key.startsWith(`${floor}:`)) this.assignments.delete(key);
          }
          if (lift.carCalls.length === 0 && this.eligibleAt(lift, floor).length === 0) {
            const { up, down } = this.hallCalls(lift);
            if (up.length + down.length === 0) lift.dir = 0;
          }
        }
        return;
    }
  }

  private serveFloor(lift: Lift, floor: number, dt: number): void {
    const model = this.model(lift);
    if (lift.timer > 0) {
      lift.timer -= dt;
      return;
    }
    // 1. Let people off.
    const off = lift.passengerIds.find((id) => this.passengers.get(id)?.leg?.to === floor);
    if (off !== undefined) {
      this.alight(lift, this.passengers.get(off)!, floor);
      lift.timer = model.boardTime;
      lift.dwellLeft = this.strategyOf(lift).doorDwell;
      return;
    }
    lift.carCalls = lift.carCalls.filter((f) => f !== floor);
    // 2. Let people on, oldest first, as long as they fit.
    if (!lift.selling) {
      const room = model.capacity - this.load(lift);
      const dir = this.boardingDir(lift, floor);
      const next = this.eligibleAt(lift, floor)
        .filter((p) => (dir === 0 || legDir(p) === dir) && (p.wheelbound ? 2 : 1) <= room)
        .sort((a, b) => a.waitStart - b.waitStart || a.id - b.id)[0];
      if (next) {
        this.board(lift, next);
        lift.dir = legDir(next);
        lift.timer = model.boardTime * (next.wheelbound ? 2 : 1);
        lift.dwellLeft = this.strategyOf(lift).doorDwell;
        return;
      }
    }
    // 3. Hold the doors, then close.
    lift.dwellLeft -= dt;
    if (lift.dwellLeft <= 0) {
      lift.state = 'closing';
      lift.timer = model.doorTime;
    }
  }

  private board(lift: Lift, p: Passenger): void {
    p.waitDone += this.time - p.waitStart;
    p.state = 'riding';
    p.liftId = lift.id;
    lift.passengerIds.push(p.id);
    const to = p.leg!.to;
    if (!lift.carCalls.includes(to)) lift.carCalls.push(to);
    const list = this.waiting.get(p.floor);
    if (list) list.splice(list.indexOf(p), 1);
  }

  private alight(lift: Lift, p: Passenger, floor: number): void {
    lift.passengerIds = lift.passengerIds.filter((id) => id !== p.id);
    lift.tripsServed += 1;
    p.floor = floor;
    this.arrive(p);
  }

  private move(lift: Lift, dt: number): void {
    const model = this.model(lift);
    lift.rethink -= dt;
    if (lift.rethink <= 0) {
      lift.rethink = RETHINK_INTERVAL;
      const s = (Math.sign(lift.vel) || lift.dir) as Direction;
      let from = this.earliestStop(lift);
      if (lift.target !== null && (lift.target - lift.pos) * s >= 0 && (lift.target - from) * s < 0) from = lift.target;
      const next = this.decide(lift, from, s);
      if (next !== null && (next - lift.pos) * s >= -1e-6) lift.target = next;
    }
    const target = lift.target ?? Math.round(lift.pos);
    const dist = target - lift.pos;
    const s = Math.sign(dist);
    let v = Math.abs(lift.vel);
    const braking = (v * v) / (2 * model.acceleration);
    if (Math.abs(dist) <= braking + 1e-4) v = Math.max(0.15, v - model.acceleration * dt);
    else v = Math.min(model.maxSpeed, v + model.acceleration * dt);
    const step = v * dt;
    if (Math.abs(dist) <= step || s === 0) {
      lift.distance += Math.abs(dist);
      lift.pos = target;
      lift.vel = 0;
      lift.target = null;
      lift.state = 'stopped';
      return;
    }
    lift.pos += s * step;
    lift.vel = s * v;
    lift.distance += step;
  }

  private removeLift(lift: Lift): void {
    const refund = this.refundFor(lift.id);
    this.spend -= refund;
    this.lifts.splice(this.lifts.indexOf(lift), 1);
    for (let f = lift.bottom; f <= lift.top; f++) this.occupancy[f - this.lowest][lift.x] = 0;
    this.layoutChanged();
    this.events.push({ kind: 'sold', id: lift.id, refund });
  }
}

function liftIdsOf(p: Passenger): number[] {
  return p.leg?.kind === 'lift' ? p.leg.liftIds : [];
}

export function legDir(p: Passenger): Direction {
  return p.leg!.to > p.floor ? 1 : -1;
}

function closest(floors: number[], from: number): number {
  return floors.reduce((best, f) => (Math.abs(f - from) < Math.abs(best - from) ? f : best), floors[0]);
}
