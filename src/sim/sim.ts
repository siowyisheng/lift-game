import type { Direction, Lift, Passenger } from './entities';
import { LIFT_MODELS, REFUND_RATE, shaftCost, type LiftModel, type LiftModelId } from './models';
import { Rng } from './rng';
import { planFirstLeg } from './routing';
import type { Scenario } from './scenarios';
import { DEFAULT_STRATEGY, type Strategy } from './strategy';
import { generateTrips, type Trip } from './traffic';
import { DAY_LENGTH, TICK, hm, toClockMinute } from './time';

export type DispatchPolicy = 'nearest' | 'leastLoaded' | 'eta' | 'zoned';

export interface DispatcherSettings {
  policy: DispatchPolicy;
  /** During the morning Rush Hour, park idle dispatched Lifts at the Lobby. */
  morningLobbyParking: boolean;
}

export interface SimStats {
  spawned: number;
  delivered: number;
  stairWalkers: number;
  boardings: number;
  totalWait: number;
  longestWait: number;
}

export interface SimResult extends SimStats {
  averageWait: number;
  stairPercent: number;
  stars: number;
}

export interface SimOptions {
  seed?: number;
  /** Replace the Tenant-generated traffic (used by tests). */
  trips?: Trip[];
}

export type SimEvent =
  | { kind: 'built'; liftId: number }
  | { kind: 'sold'; liftId: number; refund: number }
  | { kind: 'stairs'; passengerId: number; floor: number };

const MORNING_RUSH: [number, number] = [hm('07:30'), hm('10:00')];
const DESPAWN_AFTER = 5;
const RETHINK_INTERVAL = 0.2;
const BRAKE_TOLERANCE = 0.15;

/** Waiting Passengers grouped by Floor, for fast lookup by Lifts. */
type WaitingIndex = Map<number, Passenger[]>;

/**
 * The whole simulated day. Deterministic for a given Scenario, seed and
 * sequence of player edits (see docs/adr/0002-deterministic-headless-sim.md).
 */
export class Simulation {
  readonly scenario: Scenario;
  readonly floors: number;
  time = 0;
  budget: number;
  lifts: Lift[] = [];
  passengers = new Map<number, Passenger>();
  strategies = new Map<string, Strategy>();
  dispatcher: DispatcherSettings = { policy: 'nearest', morningLobbyParking: false };
  stats: SimStats = {
    spawned: 0,
    delivered: 0,
    stairWalkers: 0,
    boardings: 0,
    totalWait: 0,
    longestWait: 0,
  };
  events: SimEvent[] = [];

  private trips: Trip[];
  private nextTrip = 0;
  private nextPassengerId = 1;
  private nextLiftId = 1;
  private layoutVersion = 0;
  private waiting: WaitingIndex = new Map();
  /** Dispatcher assignments: call key → Lift id. */
  private assignments = new Map<string, number>();
  private rng: Rng;

  constructor(scenario: Scenario, strategies: Strategy[] = [DEFAULT_STRATEGY], options: SimOptions = {}) {
    const seed = options.seed ?? scenario.seed;
    this.scenario = scenario;
    this.floors = scenario.tenants.length;
    this.budget = scenario.budget;
    this.rng = new Rng(seed);
    this.trips = options.trips
      ? [...options.trips].sort((a, b) => a.time - b.time)
      : generateTrips(scenario.tenants, new Rng(seed ^ 0x9e3779b9));
    for (const s of strategies) this.strategies.set(s.id, structuredClone(s));
    if (!this.strategies.has(DEFAULT_STRATEGY.id)) {
      this.strategies.set(DEFAULT_STRATEGY.id, structuredClone(DEFAULT_STRATEGY));
    }
  }

  get clockMinute(): number {
    return toClockMinute(this.time);
  }

  get isOver(): boolean {
    return this.time >= DAY_LENGTH;
  }

  get totalTrips(): number {
    return this.trips.length;
  }

  // ───────────────────────────── player actions ─────────────────────────────

  canBuild(slot: number, modelId: LiftModelId, bottom: number, top: number): string | null {
    if (!this.scenario.models.includes(modelId)) return 'That Lift Model is not available here.';
    if (slot < 0 || slot >= this.scenario.slots) return 'No such Shaft Slot.';
    if (bottom < 0 || top >= this.floors || top - bottom < 1) return 'A Shaft must span at least two Floors.';
    const clash = this.lifts.some((l) => l.slot === slot && !(top < l.bottom || bottom > l.top));
    if (clash) return 'That overlaps a Shaft already in this slot.';
    const cost = shaftCost(LIFT_MODELS[modelId], bottom, top);
    if (cost > this.budget) return 'Not enough budget.';
    return null;
  }

  build(slot: number, modelId: LiftModelId, bottom: number, top: number, strategyId = DEFAULT_STRATEGY.id): Lift {
    const err = this.canBuild(slot, modelId, bottom, top);
    if (err) throw new Error(err);
    const model = LIFT_MODELS[modelId];
    const cost = shaftCost(model, bottom, top);
    this.budget -= cost;
    const zone: number[] = [];
    for (let f = bottom; f <= top; f++) zone.push(f);
    const lift: Lift = {
      id: this.nextLiftId++,
      slot,
      modelId,
      bottom,
      top,
      serviceZone: zone,
      strategyId: this.strategies.has(strategyId) ? strategyId : DEFAULT_STRATEGY.id,
      useDispatcher: this.scenario.dispatcher,
      pos: bottom,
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
    this.layoutChanged();
    this.events.push({ kind: 'built', liftId: lift.id });
    return lift;
  }

  /** Mark a Lift for sale: it stops taking Calls, empties, then is removed. */
  sell(liftId: number): void {
    const lift = this.lift(liftId);
    if (!lift || lift.selling) return;
    lift.selling = true;
    this.layoutChanged();
  }

  setServiceZone(liftId: number, floors: number[]): void {
    const lift = this.lift(liftId);
    if (!lift) return;
    const zone = [...new Set(floors)].filter((f) => f >= lift.bottom && f <= lift.top).sort((a, b) => a - b);
    if (zone.length < 2) return;
    lift.serviceZone = zone;
    this.layoutChanged();
  }

  setLiftStrategy(liftId: number, strategyId: string): void {
    const lift = this.lift(liftId);
    if (lift && this.strategies.has(strategyId)) lift.strategyId = strategyId;
  }

  setUseDispatcher(liftId: number, on: boolean): void {
    const lift = this.lift(liftId);
    if (lift && this.scenario.dispatcher) lift.useDispatcher = on;
  }

  upsertStrategy(strategy: Strategy): void {
    this.strategies.set(strategy.id, structuredClone(strategy));
  }

  deleteStrategy(id: string): void {
    if (id === DEFAULT_STRATEGY.id) return;
    this.strategies.delete(id);
    for (const l of this.lifts) if (l.strategyId === id) l.strategyId = DEFAULT_STRATEGY.id;
  }

  lift(id: number): Lift | undefined {
    return this.lifts.find((l) => l.id === id);
  }

  model(lift: Lift): LiftModel {
    return LIFT_MODELS[lift.modelId];
  }

  strategyOf(lift: Lift): Strategy {
    return this.strategies.get(lift.strategyId) ?? DEFAULT_STRATEGY;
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
    this.spawnTrips();
    this.updateWaiting();
    this.indexWaiting();
    this.dispatch();
    for (const lift of [...this.lifts]) this.updateLift(lift, dt);
    this.despawn();
    this.time += dt;
  }

  result(): SimResult {
    let totalWait = this.stats.totalWait;
    let count = this.stats.boardings;
    let longest = this.stats.longestWait;
    for (const p of this.passengers.values()) {
      if (p.state !== 'waiting') continue;
      const w = this.time - p.waitStart;
      totalWait += w;
      count += 1;
      longest = Math.max(longest, w);
    }
    const averageWait = count === 0 ? 0 : totalWait / count;
    const stairPercent = this.stats.spawned === 0 ? 0 : (100 * this.stats.stairWalkers) / this.stats.spawned;
    const { wait, stairs } = this.scenario.targets;
    let stars = 0;
    for (let i = 0; i < 3; i++) {
      if (averageWait <= wait[i] && stairPercent <= stairs[i]) stars = i + 1;
    }
    return { ...this.stats, totalWait, boardings: count, longestWait: longest, averageWait, stairPercent, stars };
  }

  // ───────────────────────────────── passengers ──────────────────────────────

  private spawnTrips(): void {
    while (this.nextTrip < this.trips.length && this.trips[this.nextTrip].time <= this.time) {
      const trip = this.trips[this.nextTrip++];
      const p: Passenger = {
        id: this.nextPassengerId++,
        tenant: trip.tenant,
        origin: trip.from,
        destination: trip.to,
        floor: trip.from,
        state: 'waiting',
        leg: null,
        patience: trip.patience,
        waitStart: this.time,
        plannedVersion: -1,
        liftId: null,
        endedAt: 0,
        look: Math.floor(this.rng.next() * 1e9),
      };
      this.passengers.set(p.id, p);
      this.stats.spawned += 1;
      this.plan(p);
    }
  }

  /** (Re)plan a waiting Passenger's next Leg; no Route sends them to the stairs. */
  private plan(p: Passenger): void {
    p.plannedVersion = this.layoutVersion;
    p.leg = planFirstLeg(this.lifts, p.floor, p.destination);
    if (!p.leg) this.toStairs(p);
  }

  private toStairs(p: Passenger): void {
    p.state = 'stairs';
    p.endedAt = this.time;
    p.leg = null;
    this.stats.stairWalkers += 1;
    this.events.push({ kind: 'stairs', passengerId: p.id, floor: p.floor });
  }

  private updateWaiting(): void {
    for (const p of this.passengers.values()) {
      if (p.state !== 'waiting') continue;
      if (p.plannedVersion !== this.layoutVersion) {
        this.plan(p);
        if (p.state !== 'waiting') continue;
      }
      if (this.time - p.waitStart > p.patience) this.toStairs(p);
    }
  }

  private indexWaiting(): void {
    this.waiting.clear();
    for (const p of this.passengers.values()) {
      if (p.state !== 'waiting' || !p.leg) continue;
      const list = this.waiting.get(p.floor);
      if (list) list.push(p);
      else this.waiting.set(p.floor, [p]);
    }
  }

  private despawn(): void {
    for (const [id, p] of this.passengers) {
      if ((p.state === 'arrived' || p.state === 'stairs') && this.time - p.endedAt > DESPAWN_AFTER) {
        this.passengers.delete(id);
      }
    }
  }

  private layoutChanged(): void {
    this.layoutVersion += 1;
    this.assignments.clear();
  }

  // ──────────────────────────────── dispatcher ───────────────────────────────

  private callKey(p: Passenger): string {
    return `${p.floor}:${legDir(p)}:${p.leg!.liftIds.join(',')}`;
  }

  private dispatched(lift: Lift): boolean {
    return this.scenario.dispatcher && lift.useDispatcher && !lift.selling;
  }

  private dispatch(): void {
    if (!this.scenario.dispatcher) return;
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
      const candidates = this.lifts.filter(
        (l) => this.dispatched(l) && p.leg!.liftIds.includes(l.id) && !this.isFull(l),
      );
      if (candidates.length === 0) continue;
      const best = this.chooseLift(candidates, p.floor, legDir(p), p.leg!.liftIds);
      this.assignments.set(key, best.id);
    }
  }

  private chooseLift(candidates: Lift[], floor: number, dir: Direction, eligible: number[]): Lift {
    const score = (l: Lift): number => {
      switch (this.dispatcher.policy) {
        case 'nearest':
          return Math.abs(l.pos - floor);
        case 'leastLoaded':
          return l.passengerIds.length + 2 * this.assignedCount(l) + 0.01 * Math.abs(l.pos - floor);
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

  private load(lift: Lift): number {
    return lift.passengerIds.length;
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
    return list.filter((p) => p.state === 'waiting' && p.leg!.liftIds.includes(lift.id));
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
        if (!p.leg!.liftIds.includes(lift.id)) continue;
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
    if (this.dispatched(lift) && this.dispatcher.morningLobbyParking) {
      const m = this.clockMinute;
      if (m >= MORNING_RUSH[0] && m <= MORNING_RUSH[1]) return zone[0];
    }
    const home = this.strategyOf(lift).home;
    switch (home.kind) {
      case 'lobby':
        return zone[0];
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
    if (lift.dir !== 0 && here.some((p) => legDir(p) === lift.dir)) {
      // Keep going our way, unless nothing lies ahead and the crowd here wants to turn.
      return lift.dir;
    }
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
    // Empty car: open for our direction, or for anyone if nothing else is pending that way.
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

    if (any && moving !== 0) return from; // stop as soon as we can, then turn around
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
    // Tolerance: once braking has begun the edge sits a hair past the target.
    const f = s > 0 ? Math.ceil(edge - BRAKE_TOLERANCE) : Math.floor(edge + BRAKE_TOLERANCE);
    const zone = lift.serviceZone;
    const reachable = zone.filter((z) => (z - f) * s >= 0);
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
            // Nothing aboard; let the next decision pick a fresh direction.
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
    const off = lift.passengerIds.find((id) => this.passengers.get(id)!.leg!.to === floor);
    if (off !== undefined) {
      this.alight(lift, this.passengers.get(off)!, floor);
      lift.timer = model.boardTime;
      lift.dwellLeft = this.strategyOf(lift).doorDwell;
      return;
    }
    lift.carCalls = lift.carCalls.filter((f) => f !== floor);
    // 2. Let people on.
    if (!lift.selling && lift.passengerIds.length < model.capacity) {
      const dir = this.boardingDir(lift, floor);
      const next = this.eligibleAt(lift, floor)
        .filter((p) => dir === 0 || legDir(p) === dir)
        .sort((a, b) => a.waitStart - b.waitStart || a.id - b.id)[0];
      if (next) {
        this.board(lift, next);
        lift.dir = legDir(next);
        lift.timer = model.boardTime;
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
    const wait = this.time - p.waitStart;
    this.stats.boardings += 1;
    this.stats.totalWait += wait;
    this.stats.longestWait = Math.max(this.stats.longestWait, wait);
    p.state = 'riding';
    p.liftId = lift.id;
    lift.passengerIds.push(p.id);
    if (!lift.carCalls.includes(p.leg!.to)) lift.carCalls.push(p.leg!.to);
    const list = this.waiting.get(p.floor);
    if (list) list.splice(list.indexOf(p), 1);
  }

  private alight(lift: Lift, p: Passenger, floor: number): void {
    lift.passengerIds = lift.passengerIds.filter((id) => id !== p.id);
    lift.tripsServed += 1;
    p.floor = floor;
    p.liftId = null;
    if (floor === p.destination) {
      p.state = 'arrived';
      p.endedAt = this.time;
      p.leg = null;
      this.stats.delivered += 1;
      return;
    }
    p.state = 'waiting';
    p.waitStart = this.time;
    this.plan(p);
  }

  private move(lift: Lift, dt: number): void {
    const model = this.model(lift);
    lift.rethink -= dt;
    if (lift.rethink <= 0) {
      lift.rethink = RETHINK_INTERVAL;
      const s = (Math.sign(lift.vel) || lift.dir) as Direction;
      let from = this.earliestStop(lift);
      if (lift.target !== null && (lift.target - lift.pos) * s >= 0 && (lift.target - from) * s < 0) {
        from = lift.target; // already braking for it
      }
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
    const refund = Math.round(lift.cost * REFUND_RATE);
    this.budget += refund;
    this.lifts = this.lifts.filter((l) => l !== lift);
    this.layoutChanged();
    this.events.push({ kind: 'sold', liftId: lift.id, refund });
  }
}

export function legDir(p: Passenger): Direction {
  return p.leg!.to > p.floor ? 1 : -1;
}

function closest(floors: number[], from: number): number {
  return floors.reduce((best, f) => (Math.abs(f - from) < Math.abs(best - from) ? f : best), floors[0]);
}
