import type { Leg, Lift } from './entities';
import { LIFT_MODELS } from './models';

const RIDE_PENALTY = 1000;
const STOP_OVERHEAD = 4;

/**
 * Plan the first Leg of the best Route from `from` to `to`: fewest rides
 * first, then shortest estimated travel time. Returns null if unreachable.
 */
export function planFirstLeg(lifts: readonly Lift[], from: number, to: number): Leg | null {
  const active = lifts.filter((l) => !l.selling);
  if (from === to) return null;

  const dist = new Map<number, number>();
  const firstHop = new Map<number, number>();
  dist.set(from, 0);
  const queue: number[] = [from];
  const done = new Set<number>();

  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const floor = queue.shift()!;
    if (done.has(floor)) continue;
    done.add(floor);
    if (floor === to) break;
    const base = dist.get(floor)!;
    for (const lift of active) {
      if (!lift.serviceZone.includes(floor)) continue;
      const speed = LIFT_MODELS[lift.modelId].maxSpeed;
      for (const next of lift.serviceZone) {
        if (next === floor || done.has(next)) continue;
        const cost = base + RIDE_PENALTY + Math.abs(next - floor) / speed + STOP_OVERHEAD;
        if (cost < (dist.get(next) ?? Infinity)) {
          dist.set(next, cost);
          firstHop.set(next, floor === from ? next : firstHop.get(floor)!);
          queue.push(next);
        }
      }
    }
  }

  const hop = firstHop.get(to);
  if (hop === undefined) return null;
  const liftIds = active
    .filter((l) => l.serviceZone.includes(from) && l.serviceZone.includes(hop))
    .map((l) => l.id);
  return { from, to: hop, liftIds };
}
