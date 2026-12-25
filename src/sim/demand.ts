import type { Building } from './building';
import { DAY_START_MINUTE, toClockMinute } from './time';
import type { Trip } from './traffic';

/** Passengers in one hour, split by mobility. */
export interface DemandCount {
  wheelbound: number;
  flexible: number;
}

/** A Tenant's Traffic Demand for each hour of the Day Clock (index 0 = 06:00). */
export interface DemandProfile {
  out: DemandCount[];
  in: DemandCount[];
}

export const DEMAND_HOURS = 16;

const empty = (): DemandProfile => ({
  out: Array.from({ length: DEMAND_HOURS }, () => ({ wheelbound: 0, flexible: 0 })),
  in: Array.from({ length: DEMAND_HOURS }, () => ({ wheelbound: 0, flexible: 0 })),
});

/** Traffic Demand for every Tenant, from the day's planned Journeys. */
export function tenantDemand(building: Building, trips: readonly Trip[]): DemandProfile[] {
  const out = building.tenants.map(empty);
  for (const t of trips) {
    const hour = hourIndex(toClockMinute(t.time));
    const key = t.wheelbound ? 'wheelbound' : 'flexible';
    out[t.from].out[hour][key] += 1;
    out[t.to].in[hour][key] += 1;
  }
  return out;
}

/** The sum of a Floor's Tenants' Traffic Demand. */
export function floorDemand(building: Building, perTenant: readonly DemandProfile[], floor: number): DemandProfile {
  const sum = empty();
  for (const t of building.tenants) {
    if (t.floor !== floor) continue;
    for (let h = 0; h < DEMAND_HOURS; h++) {
      for (const dir of ['out', 'in'] as const) {
        sum[dir][h].wheelbound += perTenant[t.id][dir][h].wheelbound;
        sum[dir][h].flexible += perTenant[t.id][dir][h].flexible;
      }
    }
  }
  return sum;
}

export function hourIndex(clockMinute: number): number {
  return Math.max(0, Math.min(DEMAND_HOURS - 1, Math.floor((clockMinute - DAY_START_MINUTE) / 60)));
}
