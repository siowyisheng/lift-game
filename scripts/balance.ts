import { Simulation } from '../src/sim/sim';
import { SCENARIOS } from '../src/sim/scenarios';
import { DEFAULT_STRATEGY, type Strategy } from '../src/sim/strategy';
import type { LiftModelId } from '../src/sim/models';

type Plan = {
  name: string;
  strategies?: Strategy[];
  lifts: { slot: number; model: LiftModelId; bottom: number; top: number; zone?: number[]; strategy?: string }[];
  dispatcher?: Simulation['dispatcher'];
};

const mid: Strategy = { ...DEFAULT_STRATEGY, id: 'mid', name: 'Mid', home: { kind: 'middle' } };
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const plans: Record<string, Plan[]> = {
  'first-day': [
    { name: '1 standard', lifts: [{ slot: 0, model: 'standard', bottom: 0, top: 5 }] },
    { name: '2 standard', lifts: [{ slot: 0, model: 'standard', bottom: 0, top: 5 }, { slot: 1, model: 'standard', bottom: 0, top: 5 }] },
  ],
  'lunch-rush': [
    { name: '2 std + freight', lifts: [{ slot: 0, model: 'standard', bottom: 0, top: 9 }, { slot: 1, model: 'standard', bottom: 0, top: 9 }, { slot: 2, model: 'freight', bottom: 0, top: 9, zone: [0, 9] }] },
    { name: '2 std', lifts: [0, 1].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 9 })) },
    { name: '2 std + mid home', strategies: [mid], lifts: [{ slot: 0, model: 'standard', bottom: 0, top: 9 }, { slot: 1, model: 'standard', bottom: 0, top: 9, strategy: 'mid' }] },
  ],
  higher: [
    { name: '4 std full', lifts: [0, 1, 2, 3].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 19 })) },
    { name: '3 std low + 1 exp high', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 12 },
      { slot: 1, model: 'standard', bottom: 0, top: 12 },
      { slot: 2, model: 'standard', bottom: 0, top: 12 },
      { slot: 3, model: 'express', bottom: 0, top: 19, zone: [0, ...range(13, 19)] },
    ] },
    { name: '2 low,1 mid std + 1 exp', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 8 },
      { slot: 1, model: 'standard', bottom: 0, top: 8 },
      { slot: 2, model: 'standard', bottom: 0, top: 12, zone: [0, ...range(8, 12)] },
      { slot: 3, model: 'express', bottom: 0, top: 19, zone: [0, ...range(13, 19)] },
    ] },
    { name: '3 std full', lifts: [0, 1, 2].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 19 })) },
    { name: '2 std low + 1 exp high', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 12 },
      { slot: 1, model: 'standard', bottom: 0, top: 12 },
      { slot: 2, model: 'express', bottom: 0, top: 19, zone: [0, ...range(13, 19)] },
    ] },
    { name: '2 std low + 1 exp high(12)', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 11 },
      { slot: 1, model: 'standard', bottom: 0, top: 11 },
      { slot: 2, model: 'express', bottom: 0, top: 19, zone: [0, ...range(12, 19)] },
    ] },
    { name: '1 std low + 1 std mid + 1 exp', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 7 },
      { slot: 1, model: 'standard', bottom: 0, top: 13, zone: [0, ...range(7, 13)] },
      { slot: 2, model: 'express', bottom: 0, top: 19, zone: [0, ...range(13, 19)] },
    ] },
  ],
  'sky-lobby': [
    { name: 'naive std full', lifts: [0, 1, 2, 3, 4].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 29 })) },
    { name: 'naive exp full', lifts: [0, 1, 2].map((slot) => ({ slot, model: 'express' as const, bottom: 0, top: 29 })) },
    { name: 'sky lobby', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 12 },
      { slot: 1, model: 'standard', bottom: 0, top: 12 },
      { slot: 2, model: 'express', bottom: 0, top: 13, zone: [0, 13] },
      { slot: 3, model: 'express', bottom: 0, top: 13, zone: [0, 13] },
      { slot: 4, model: 'standard', bottom: 13, top: 29 },
      { slot: 0, model: 'standard', bottom: 13, top: 29 },
      { slot: 1, model: 'standard', bottom: 13, top: 29 },
    ] },
    { name: 'sky lobby 1 exp', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 12 },
      { slot: 1, model: 'standard', bottom: 0, top: 12 },
      { slot: 2, model: 'express', bottom: 0, top: 13, zone: [0, 13] },
      { slot: 3, model: 'standard', bottom: 0, top: 12 },
      { slot: 4, model: 'standard', bottom: 13, top: 29 },
      { slot: 3, model: 'standard', bottom: 13, top: 29 },
    ] },
  ],
  'mixed-use': [
    { name: 'low/high nearest', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 11 },
      { slot: 1, model: 'standard', bottom: 0, top: 11 },
      { slot: 2, model: 'standard', bottom: 0, top: 11 },
      { slot: 3, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
      { slot: 4, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
    ], dispatcher: { policy: 'nearest', morningLobbyParking: false } },
    { name: 'low/high ETA', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 11 },
      { slot: 1, model: 'standard', bottom: 0, top: 11 },
      { slot: 2, model: 'standard', bottom: 0, top: 11 },
      { slot: 3, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
      { slot: 4, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
    ], dispatcher: { policy: 'eta', morningLobbyParking: true } },
    { name: '5 std ETA', lifts: [0, 1, 2, 3, 4].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 23 })), dispatcher: { policy: 'eta', morningLobbyParking: true } },
    { name: '5 std indep', lifts: [0, 1, 2, 3, 4].map((slot) => ({ slot, model: 'standard' as const, bottom: 0, top: 23 })), dispatcher: { policy: 'nearest', morningLobbyParking: false } },
    { name: 'low/high + ETA', lifts: [
      { slot: 0, model: 'standard', bottom: 0, top: 11 },
      { slot: 1, model: 'standard', bottom: 0, top: 11 },
      { slot: 2, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
      { slot: 3, model: 'express', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
      { slot: 4, model: 'standard', bottom: 0, top: 23, zone: [0, ...range(11, 23)] },
    ], dispatcher: { policy: 'eta', morningLobbyParking: true } },
  ],
};

for (const sc of SCENARIOS) {
  for (const plan of plans[sc.id] ?? []) {
    const sim = new Simulation(sc, [DEFAULT_STRATEGY, ...(plan.strategies ?? [])]);
    if (plan.dispatcher) sim.dispatcher = plan.dispatcher;
    let spent = 0;
    let ok = true;
    for (const l of plan.lifts) {
      const err = sim.canBuild(l.slot, l.model, l.bottom, l.top);
      if (err) { console.log(`  ${sc.id} / ${plan.name}: cannot build (${err}) budget left ${sim.budget}`); ok = false; break; }
      const lift = sim.build(l.slot, l.model, l.bottom, l.top, l.strategy);
      spent += lift.cost;
      if (l.zone) sim.setServiceZone(lift.id, l.zone);
    }
    if (!ok) continue;
    const r = sim.runToEnd();
    console.log(
      `${sc.id.padEnd(11)} ${plan.name.padEnd(28)} spent ${String(spent).padStart(6)}/${sc.budget}  trips ${sim.totalTrips}  wait ${r.averageWait.toFixed(1).padStart(5)}  max ${r.longestWait.toFixed(0).padStart(3)}  stairs ${r.stairPercent.toFixed(1).padStart(5)}%  delivered ${r.delivered}  ★${r.stars}`,
    );
  }
}
