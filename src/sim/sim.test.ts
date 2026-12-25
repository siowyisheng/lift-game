import { describe, expect, it } from 'vitest';
import { parseBuilding } from './building';
import { MAX_EFFORT, MAX_FRUSTRATION, PATIENCE, effortFrustration, journeyFrustration } from './effort';
import { FLIGHT_MODELS, LIFT_MODELS, type FlightKind } from './models';
import { SCENARIOS, type Scenario } from './scenarios';
import { Simulation } from './sim';
import { DEFAULT_STRATEGY } from './strategy';
import { TENANTS } from './tenants';
import type { Trip } from './traffic';
import { carY, floorY } from '../render/world';
import { autoLayouts, runAuto } from '../../scripts/autobuild';
import { REFERENCE } from '../../scripts/reference';

/** A small Building: offices on the left, homes on the right, an 8-Cell core in the middle. */
const tower = (floors: number, extra: Partial<Scenario> = {}): Scenario => ({
  ...SCENARIOS[0],
  rows: [...Array.from({ length: floors - 1 }, () => 'OOOO........HHHH'), 'EEEE........RRRR'],
  lowest: 0,
  budgetCap: 1e9,
  tools: { lifts: ['standard', 'express', 'freight'], flights: ['stairs', 'escalator', 'ramp'], strategies: true, wheelboundOnly: true, dispatcher: true },
  ...extra,
});

/** Id of the office on `floor` (or the Street Entrance on Floor 0). */
const officeOn = (sim: Simulation, floor: number) => sim.building.tenants.find((t) => t.floor === floor && t.x === 0)!.id;

const trip = (sim: Simulation, time: number, from: number, to: number, wheelbound = false): Trip => ({
  time,
  from: officeOn(sim, from),
  to: officeOn(sim, to),
  wheelbound,
});

/** A Simulation over `scenario` with the given hand-made trips. */
function withTrips(scenario: Scenario, make: (sim: Simulation) => Trip[]): Simulation {
  const probe = new Simulation(scenario, undefined, { trips: [] });
  return new Simulation(scenario, undefined, { trips: make(probe) });
}

/** Run for `seconds`, recording which kinds of Transport each Passenger used. */
function watch(sim: Simulation, seconds: number): Map<number, Set<string>> {
  const used = new Map<number, Set<string>>();
  const end = sim.time + seconds;
  while (sim.time < end) {
    sim.tick();
    for (const p of sim.passengers.values()) {
      if (!used.has(p.id)) used.set(p.id, new Set());
      if (p.state === 'riding') used.get(p.id)!.add('lift');
      if (p.state === 'climbing' && p.leg?.kind === 'flight') used.get(p.id)!.add(sim.flight(p.leg.flightId)?.kind ?? '?');
    }
  }
  return used;
}

const stack = (sim: Simulation, kind: FlightKind, x: number, from: number, to: number, dir: 1 | -1 | 0 = 0) => {
  for (let f = from; f < to; f++) sim.buildFlight(kind, f, x, dir, kind === 'ramp' && (f - from) % 2 === 1);
};

describe('Effort and Frustration', () => {
  it('one flight of Stairs or Ramp, or two Escalator Floors, is free; never both', () => {
    expect(effortFrustration(FLIGHT_MODELS.stairs.effort)).toBe(0);
    expect(effortFrustration(FLIGHT_MODELS.ramp.effort)).toBe(0);
    expect(effortFrustration(2 * FLIGHT_MODELS.escalator.effort)).toBe(0);
    // A flight of Stairs plus an Escalator Floor is no longer free.
    expect(effortFrustration(FLIGHT_MODELS.stairs.effort + FLIGHT_MODELS.escalator.effort)).toBeGreaterThan(0);
    // 3 and 4 Escalator Floors are mild…
    expect(effortFrustration(3)).toBeLessThanOrEqual(2);
    expect(effortFrustration(4)).toBeLessThanOrEqual(5);
    // …then it climbs quickly.
    expect(effortFrustration(8)).toBeGreaterThan(25);
  });

  it('an extra flight of Stairs never costs less than an extra Escalator Floor', () => {
    for (let e = 0; e <= MAX_EFFORT; e++) {
      const stairs = effortFrustration(e + FLIGHT_MODELS.stairs.effort) - effortFrustration(e);
      const escalator = effortFrustration(e + FLIGHT_MODELS.escalator.effort) - effortFrustration(e);
      expect(stairs).toBeGreaterThanOrEqual(escalator);
      expect(escalator).toBeGreaterThanOrEqual(0);
    }
  });

  it('waiting past Patience adds Frustration, capped at the maximum', () => {
    expect(journeyFrustration(0, PATIENCE)).toBe(0);
    expect(journeyFrustration(0, PATIENCE + 10)).toBe(10);
    expect(journeyFrustration(MAX_EFFORT, 1000)).toBe(MAX_FRUSTRATION);
  });
});

describe('lift motion', () => {
  it('carries a passenger to their floor', () => {
    const sim = withTrips(tower(6), (s) => [trip(s, 1, 0, 4)]);
    sim.buildLift('standard', 4, 0, 5);
    sim.advance(40);
    expect(sim.stats.finished).toBe(1);
    expect(sim.stats.frustrationSum).toBe(0);
  });

  it('accelerates gradually and never exceeds top speed', () => {
    const sim = withTrips(tower(20), (s) => [trip(s, 0.5, 0, 19)]);
    const lift = sim.buildLift('express', 4, 0, 19);
    const model = LIFT_MODELS.express;
    const speeds: number[] = [];
    for (let i = 0; i < 600; i++) {
      sim.tick();
      if (lift.state === 'moving') speeds.push(Math.abs(lift.vel));
    }
    expect(Math.max(...speeds)).toBeLessThanOrEqual(model.maxSpeed + 1e-9);
    expect(Math.max(...speeds)).toBeGreaterThan(model.maxSpeed * 0.9);
    expect(speeds[0]).toBeLessThan(model.maxSpeed / 4);
    expect(sim.stats.finished).toBe(1);
  });

  it('never stops or opens between Floors, and the car is drawn exactly on the Floor', () => {
    // A busy real Scenario with several Lifts and Strategies is a good fuzz.
    for (const seed of [1, 2, 3]) {
      const scenario = SCENARIOS.find((s) => s.id === 'corner-cafe')!;
      const sim = new Simulation(scenario, undefined, { seed });
      const a = sim.buildLift('standard', 7, 0, 7);
      const b = sim.buildLift('express', 8, 0, 7);
      sim.setServiceZone(b.id, [0, 4, 5, 6, 7]);
      const c = sim.buildLift('freight', 12, 0, 7);
      sim.setUseDispatcher(c.id, false);
      for (let i = 0; i < 20 * 400; i++) {
        sim.tick();
        for (const l of [a, b, c]) {
          if (l.state !== 'moving') {
            expect(Number.isInteger(l.pos)).toBe(true);
            expect(carY(l.pos)).toBeCloseTo(floorY(l.pos), 9);
          }
        }
      }
    }
  });
});

describe('Routes', () => {
  it('Flexible people walk one free flight of Stairs rather than wait', () => {
    const sim = withTrips(tower(4), (s) => [trip(s, 1, 0, 1)]);
    const lift = sim.buildLift('standard', 4, 0, 3);
    lift.pos = 3;
    stack(sim, 'stairs', 6, 0, 1);
    const used = watch(sim, 30);
    expect([...used.values()][0]).toEqual(new Set(['stairs']));
    expect(sim.stats.frustrationSum).toBe(0);
  });

  it('Wheelbound people never take Stairs or Escalators, and are Stranded without another Route', () => {
    const sim = withTrips(tower(4), (s) => [trip(s, 1, 0, 2, true)]);
    stack(sim, 'stairs', 4, 0, 3);
    stack(sim, 'escalator', 7, 0, 3, 1);
    const used = watch(sim, 30);
    expect([...used.values()][0].size).toBe(0);
    expect(sim.stats.stranded).toBe(1);
    expect(sim.result().averageFrustration).toBe(MAX_FRUSTRATION);
  });

  it('Wheelbound people use Ramps', () => {
    const sim = withTrips(tower(4), (s) => [trip(s, 1, 0, 2, true)]);
    stack(sim, 'ramp', 4, 0, 3);
    const used = watch(sim, 60);
    expect([...used.values()][0]).toEqual(new Set(['ramp']));
    expect(sim.stats.finished).toBe(1);
    // Two Ramp flights: 4 Effort, past the free allowance.
    expect(sim.stats.frustrationSum).toBe(effortFrustration(4));
  });

  it('Escalators only run one way until flipped', () => {
    const sim = withTrips(tower(3), (s) => [trip(s, 1, 1, 0)]);
    const esc = sim.buildFlight('escalator', 0, 4, 1);
    sim.advance(10);
    expect(sim.stats.stranded).toBe(1);

    const again = withTrips(tower(3), (s) => [trip(s, 1, 1, 0)]);
    const down = again.buildFlight('escalator', 0, 4, 1);
    again.flipEscalator(down.id);
    again.advance(20);
    expect(again.stats.finished).toBe(1);
    expect(esc.dir).toBe(1);
  });

  it('Flights admit people at their Throughput', () => {
    const sim = withTrips(tower(3), (s) => Array.from({ length: 10 }, () => trip(s, 1, 0, 1)));
    const stairs = sim.buildFlight('stairs', 0, 4);
    const arrivals: number[] = [];
    let done = 0;
    while (sim.time < 60) {
      sim.tick();
      if (sim.stats.finished > done) {
        done = sim.stats.finished;
        arrivals.push(sim.time);
      }
    }
    expect(stairs.carried).toBe(10);
    const span = arrivals[arrivals.length - 1] - arrivals[0];
    expect(span).toBeGreaterThanOrEqual(9 * FLIGHT_MODELS.stairs.interval - 0.1);
  });

  it('Wheelbound people take two places in a Lift', () => {
    const sim = withTrips(tower(4), (s) => [trip(s, 1, 0, 3, true), trip(s, 1, 0, 3)]);
    const lift = sim.buildLift('standard', 4, 0, 3);
    let most = 0;
    while (sim.time < 30) {
      sim.tick();
      most = Math.max(most, sim.load(lift));
    }
    expect(most).toBe(3);
  });

  it('a Wheelbound-only Lift turns Flexible people away', () => {
    const sim = withTrips(tower(4), (s) => [trip(s, 1, 0, 3, true), trip(s, 1, 0, 3)]);
    const lift = sim.buildLift('standard', 4, 0, 3);
    sim.setWheelboundOnly(lift.id, true);
    sim.advance(40);
    expect(sim.stats.finished).toBe(1);
    expect(sim.stats.stranded).toBe(1);
  });

  it('change Lifts at a Sky Lobby', () => {
    const sim = withTrips(tower(20), (s) => [trip(s, 1, 0, 18)]);
    const express = sim.buildLift('express', 4, 0, 10);
    sim.setServiceZone(express.id, [0, 10]);
    sim.buildLift('standard', 5, 10, 19);
    sim.advance(90);
    expect(sim.stats.finished).toBe(1);
  });
});

describe('service zones and strategies', () => {
  it('a Lift never opens at a Floor outside its zone', () => {
    const sim = withTrips(tower(10), (s) => [trip(s, 1, 0, 9), trip(s, 1, 0, 4)]);
    const express = sim.buildLift('express', 4, 0, 9);
    sim.setServiceZone(express.id, [0, 8, 9]);
    sim.buildLift('standard', 5, 0, 9);
    for (let i = 0; i < 1600; i++) {
      sim.tick();
      if (express.state === 'open') expect([0, 8, 9]).toContain(express.pos);
    }
    expect(sim.stats.finished).toBe(2);
  });

  it('park idle Lifts at their Home Floor', () => {
    const strategy = { ...DEFAULT_STRATEGY, id: 'top', name: 'Top', home: { kind: 'floor' as const, floor: 7 } };
    const sim = new Simulation(tower(10), [strategy], { trips: [] });
    const lift = sim.buildLift('standard', 4, 0, 9, 'top');
    sim.advance(30);
    expect(lift.pos).toBe(7);
  });

  it('independent Lifts both chase the same Call, but the Dispatcher sends one', () => {
    const run = (dispatcher: boolean) => {
      const sim = withTrips(tower(10), (s) => [trip(s, 1, 8, 0)]);
      const a = sim.buildLift('standard', 4, 0, 9);
      const b = sim.buildLift('standard', 5, 0, 9);
      sim.setUseDispatcher(a.id, dispatcher);
      sim.setUseDispatcher(b.id, dispatcher);
      let bothMoved = false;
      for (let i = 0; i < 120; i++) {
        sim.tick();
        if (a.pos > 0.5 && b.pos > 0.5) bothMoved = true;
      }
      return bothMoved;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });
});

describe('building and economy', () => {
  it('refunds everything before the day starts and half afterwards', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [] });
    const lift = sim.buildLift('standard', 4, 0, 5);
    expect(sim.refundFor(lift.id)).toBe(lift.cost);
    sim.sell(lift.id);
    expect(sim.spend).toBe(0);
    const again = sim.buildLift('standard', 4, 0, 5);
    sim.advance(1);
    expect(sim.refundFor(again.id)).toBe(again.cost / 2);
    sim.sell(again.id);
    sim.advance(1);
    expect(sim.lifts).toHaveLength(0);
    expect(sim.spend).toBe(again.cost / 2);
  });

  it('refuses to build over Tenants or other Transports', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [] });
    expect(sim.canBuildLift('standard', 0, 0, 5)).not.toBeNull(); // an office
    sim.buildLift('standard', 4, 0, 3);
    expect(sim.canBuildLift('standard', 4, 3, 5)).not.toBeNull();
    expect(sim.canBuildLift('standard', 4, 4, 5)).toBeNull(); // stacked above
    expect(sim.canBuildFlight('ramp', 0, 7)).not.toBeNull(); // 6 wide: would run into the homes
    expect(sim.canBuildFlight('ramp', 0, 5)).toBeNull();
  });

  it('a layout over the Budget Cap earns no Stars but shows what it would have', () => {
    const sim = withTrips(tower(4, { budgetCap: 10000 }), (s) => [trip(s, 1, 0, 3)]);
    sim.buildLift('standard', 4, 0, 3);
    const r = sim.runToEnd();
    expect(r.overBudget).toBe(true);
    expect(r.stars).toBe(0);
    expect(r.serviceStars).toBe(3);
  });
});

describe('scenarios', () => {
  it('every Scenario parses into a valid Building with somewhere to come in', () => {
    for (const s of SCENARIOS) {
      const b = parseBuilding(s.rows, s.lowest);
      expect(b.highest - b.lowest + 1, s.id).toBe(s.rows.length);
      expect(b.tenants.some((t) => TENANTS[t.kind].ingress), s.id).toBe(true);
      const sim = new Simulation(s);
      expect(sim.trips.length, s.id).toBeGreaterThan(10);
      expect(new Set(SCENARIOS.map((x) => x.id)).size).toBe(SCENARIOS.length);
    }
  });

  it('the same setup always produces the same result', () => {
    const play = () => {
      const sim = new Simulation(SCENARIOS[0]);
      sim.buildLift('standard', 8, sim.lowest, sim.highest);
      return sim.runToEnd();
    };
    expect(play()).toEqual(play());
  });
});

describe('every Scenario can be passed', () => {
  // Each Scenario's reference layout (see scripts/reference.ts) must earn
  // 3 Stars within its Budget Cap; a player can always do at least this well.
  for (const scenario of SCENARIOS) {
    it(`${scenario.label} ${scenario.title}`, () => {
      const name = REFERENCE[scenario.id];
      expect(name, 'missing reference layout').toBeDefined();
      const layout = autoLayouts(scenario).find((l) => l.name === name)!;
      const result = runAuto(scenario, layout)!;
      expect(result.spend).toBeLessThanOrEqual(scenario.budgetCap);
      expect(result.stars).toBe(3);
    }, 60_000);
  }
});
