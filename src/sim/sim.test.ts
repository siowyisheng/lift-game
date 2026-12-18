import { describe, expect, it } from 'vitest';
import { Simulation } from './sim';
import { SCENARIOS, type Scenario } from './scenarios';
import { DEFAULT_STRATEGY } from './strategy';
import { LIFT_MODELS } from './models';
import type { Trip } from './traffic';
import type { TenantId } from './tenants';

const tower = (floors: number, extra: Partial<Scenario> = {}): Scenario => ({
  ...SCENARIOS[0],
  tenants: ['lobby', ...Array<TenantId>(floors - 1).fill('office')],
  slots: 4,
  budget: 1e9,
  models: ['standard', 'express', 'freight'],
  ...extra,
});

const trip = (time: number, from: number, to: number, patience = 1000): Trip => ({
  time,
  from,
  to,
  tenant: 'office',
  patience,
});

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe('lift motion', () => {
  it('carries a passenger to their floor', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [trip(1, 0, 4)] });
    sim.build(0, 'standard', 0, 5);
    sim.advance(30);
    expect(sim.stats.delivered).toBe(1);
    expect(sim.lifts[0].pos).toBe(0); // and then returned to its Home Floor
  });

  it('accelerates gradually and never exceeds top speed', () => {
    const sim = new Simulation(tower(20), undefined, { trips: [trip(0.5, 0, 19)] });
    const lift = sim.build(0, 'express', 0, 19);
    const model = LIFT_MODELS.express;
    const speeds: number[] = [];
    for (let i = 0; i < 400; i++) {
      sim.tick();
      if (lift.state === 'moving') speeds.push(Math.abs(lift.vel));
    }
    expect(Math.max(...speeds)).toBeLessThanOrEqual(model.maxSpeed + 1e-9);
    expect(Math.max(...speeds)).toBeGreaterThan(model.maxSpeed * 0.9);
    // The first moving tick is a small step, not full speed.
    expect(speeds[0]).toBeLessThan(model.maxSpeed / 4);
    expect(sim.stats.delivered).toBe(1);
  });

  it('stops exactly on floors, never between them', () => {
    const sim = new Simulation(tower(12), undefined, {
      trips: [trip(1, 0, 7), trip(2, 0, 3), trip(3, 11, 2), trip(4, 5, 0)],
    });
    const lift = sim.build(0, 'standard', 0, 11);
    for (let i = 0; i < 2000; i++) {
      sim.tick();
      if (lift.state === 'open') expect(Number.isInteger(lift.pos)).toBe(true);
    }
    expect(sim.stats.delivered).toBe(4);
  });
});

describe('passengers', () => {
  it('take the stairs when no Lift can reach their floor', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [trip(1, 0, 5)] });
    sim.build(0, 'standard', 0, 3);
    sim.advance(5);
    expect(sim.stats.stairWalkers).toBe(1);
  });

  it('take the stairs when their Patience runs out', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [trip(1, 0, 5, 3)] });
    const lift = sim.build(0, 'standard', 0, 5);
    lift.pos = 5; // far away
    sim.advance(10);
    expect(sim.stats.stairWalkers).toBe(1);
  });

  it('transfer at a Sky Lobby', () => {
    const sim = new Simulation(tower(20), undefined, { trips: [trip(1, 0, 18)] });
    const express = sim.build(0, 'express', 0, 10);
    sim.setServiceZone(express.id, [0, 10]);
    sim.build(1, 'standard', 10, 19);
    sim.advance(60);
    expect(sim.stats.delivered).toBe(1);
    expect(sim.stats.boardings).toBe(2);
  });
});

describe('service zones', () => {
  it('a Lift never opens at a Floor outside its zone', () => {
    const sim = new Simulation(tower(10), undefined, { trips: [trip(1, 0, 9), trip(1, 0, 4)] });
    const express = sim.build(0, 'express', 0, 9);
    sim.setServiceZone(express.id, [0, 8, 9]);
    sim.build(1, 'standard', 0, 9);
    for (let i = 0; i < 1200; i++) {
      sim.tick();
      if (express.state === 'open') expect([0, 8, 9]).toContain(express.pos);
    }
    expect(sim.stats.delivered).toBe(2);
  });
});

describe('strategies', () => {
  it('park idle Lifts at their Home Floor', () => {
    const strategy = { ...DEFAULT_STRATEGY, id: 'top', name: 'Top', home: { kind: 'floor' as const, floor: 7 } };
    const sim = new Simulation(tower(10), [strategy], { trips: [] });
    const lift = sim.build(0, 'standard', 0, 9, 'top');
    sim.advance(20);
    expect(lift.pos).toBe(7);
    expect(lift.state).toBe('stopped');
  });

  it('a Lobby Shuttle ignores Calls away from its Home Floor', () => {
    const shuttle = { ...DEFAULT_STRATEGY, id: 'sh', name: 'Shuttle', sweep: 'shuttle' as const };
    const sim = new Simulation(tower(10), [shuttle], { trips: [trip(1, 5, 0, 1000)] });
    const lift = sim.build(0, 'standard', 0, 9, 'sh');
    sim.advance(20);
    expect(lift.pos).toBe(0);
    expect(sim.stats.boardings).toBe(0);
  });

  it('independent Lifts both chase the same Call, but a Dispatcher sends one', () => {
    const run = (dispatcher: boolean) => {
      const sim = new Simulation(tower(10, { dispatcher }), undefined, { trips: [trip(1, 8, 0)] });
      const a = sim.build(0, 'standard', 0, 9);
      const b = sim.build(1, 'standard', 0, 9);
      let bothMoved = false;
      for (let i = 0; i < 100; i++) {
        sim.tick();
        if (a.pos > 0.5 && b.pos > 0.5) bothMoved = true;
      }
      return bothMoved;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });
});

describe('economy', () => {
  it('selling refunds half the cost once the Lift is empty', () => {
    const sim = new Simulation(tower(6), undefined, { trips: [] });
    const before = sim.budget;
    const lift = sim.build(0, 'standard', 0, 5);
    sim.sell(lift.id);
    sim.advance(1);
    expect(sim.lifts).toHaveLength(0);
    expect(sim.budget).toBe(before - lift.cost / 2);
  });

  it('refuses overlapping Shafts in a slot but allows stacking', () => {
    const sim = new Simulation(tower(20), undefined, { trips: [] });
    sim.build(0, 'standard', 0, 9);
    expect(sim.canBuild(0, 'standard', 9, 19)).not.toBeNull();
    expect(sim.canBuild(0, 'standard', 10, 19)).toBeNull();
  });
});

describe('determinism and balance', () => {
  const play = (scenario: Scenario) => {
    const sim = new Simulation(scenario);
    sim.build(0, 'standard', 0, scenario.tenants.length - 1);
    sim.build(1, 'standard', 0, scenario.tenants.length - 1);
    return sim.runToEnd();
  };

  it('the same setup always produces the same result', () => {
    expect(play(SCENARIOS[1])).toEqual(play(SCENARIOS[1]));
  });

  it('every Scenario can earn 3 stars with a good plan', () => {
    const quick = { ...DEFAULT_STRATEGY, id: 'quick', name: 'Quick', doorDwell: 0.8 };
    const top = { ...DEFAULT_STRATEGY, id: 'top', name: 'Top', home: { kind: 'floor' as const, floor: 9 } };
    const plans: Record<string, (sim: Simulation) => void> = {
      'first-day': (s) => [0, 1].forEach((slot) => s.build(slot, 'standard', 0, 5)),
      'lunch-rush': (s) => {
        s.build(0, 'standard', 0, 9);
        s.build(1, 'standard', 0, 9, 'top');
      },
      higher: (s) => {
        s.build(0, 'standard', 0, 8);
        s.build(1, 'standard', 0, 8);
        s.setServiceZone(s.build(2, 'express', 0, 19).id, [0, ...range(9, 19)]);
        s.setServiceZone(s.build(3, 'express', 0, 19).id, [0, ...range(9, 19)]);
      },
      'sky-lobby': (s) => {
        for (const slot of [0, 1, 4]) s.build(slot, 'standard', 0, 12, 'quick');
        s.setServiceZone(s.build(2, 'express', 0, 13, 'quick').id, [0, 13]);
        s.setServiceZone(s.build(3, 'express', 0, 13, 'quick').id, [0, 13]);
        for (const slot of [0, 1, 4]) s.build(slot, 'standard', 13, 29, 'quick');
      },
      'mixed-use': (s) => {
        s.dispatcher = { policy: 'eta', morningLobbyParking: true };
        for (const slot of [0, 1, 2, 3, 4]) s.build(slot, 'standard', 0, 23);
      },
    };
    for (const scenario of SCENARIOS) {
      const sim = new Simulation(scenario, [DEFAULT_STRATEGY, quick, top]);
      plans[scenario.id](sim);
      expect(sim.budget, scenario.id).toBeGreaterThanOrEqual(0);
      expect(sim.runToEnd().stars, scenario.id).toBe(3);
    }
  });
});
