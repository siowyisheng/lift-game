import type { Direction } from './entities';
import type { FlightKind, LiftModelId } from './models';
import type { DispatchPolicy, Simulation } from './sim';

/** Everything the player built, so a layout can be replayed or saved as a personal best. */
export interface SavedLayout {
  lifts: {
    model: LiftModelId;
    x: number;
    bottom: number;
    top: number;
    zone: number[];
    strategyId: string;
    wheelboundOnly: boolean;
    useDispatcher: boolean;
  }[];
  flights: { kind: FlightKind; floor: number; x: number; dir: Direction | 0; flip: boolean }[];
  policy: DispatchPolicy;
}

export function captureLayout(sim: Simulation): SavedLayout {
  return {
    lifts: sim.lifts
      .filter((l) => !l.selling)
      .map((l) => ({
        model: l.modelId,
        x: l.x,
        bottom: l.bottom,
        top: l.top,
        zone: [...l.serviceZone],
        strategyId: l.strategyId,
        wheelboundOnly: l.wheelboundOnly,
        useDispatcher: l.useDispatcher,
      })),
    flights: sim.flights.filter((f) => !f.selling).map((f) => ({ kind: f.kind, floor: f.floor, x: f.x, dir: f.dir, flip: f.flip })),
    policy: sim.dispatcher.policy,
  };
}

/** Rebuild a layout at full price. Pieces that no longer fit are skipped. */
export function applyLayout(sim: Simulation, layout: SavedLayout): void {
  sim.dispatcher.policy = layout.policy ?? 'nearest';
  for (const l of layout.lifts) {
    if (sim.canBuildLift(l.model, l.x, l.bottom, l.top)) continue;
    const lift = sim.buildLift(l.model, l.x, l.bottom, l.top, l.strategyId);
    sim.setServiceZone(lift.id, l.zone);
    sim.setWheelboundOnly(lift.id, l.wheelboundOnly);
    sim.setUseDispatcher(lift.id, l.useDispatcher);
  }
  for (const f of layout.flights) {
    if (sim.canBuildFlight(f.kind, f.floor, f.x)) continue;
    sim.buildFlight(f.kind, f.floor, f.x, f.dir, f.flip);
  }
  sim.events.length = 0;
}
