import type { Rng } from './rng';
import { TENANTS, type TenantId } from './tenants';
import { DAY_END_MINUTE, DAY_START_MINUTE, hm, toGameSeconds } from './time';

/** One planned journey: who travels from where to where, and when. */
export interface Trip {
  time: number;
  from: number;
  to: number;
  tenant: TenantId;
  patience: number;
}

const EARLIEST = DAY_START_MINUTE + 5;
const LATEST = DAY_END_MINUTE - 10;

/**
 * Generate a day's traffic from each Floor's Tenant. Times are drawn on the
 * Day Clock and converted to Game Seconds.
 */
export function generateTrips(tenants: readonly TenantId[], rng: Rng): Trip[] {
  const trips: Trip[] = [];
  const lobby = 0;
  const restaurants = floorsOf(tenants, 'restaurant');
  const offices = floorsOf(tenants, 'office');

  const add = (minute: number, from: number, to: number, tenant: TenantId) => {
    if (from === to) return;
    const m = Math.min(LATEST, Math.max(EARLIEST, minute));
    trips.push({ time: toGameSeconds(m), from, to, tenant, patience: TENANTS[tenant].patience });
  };

  /** A round trip: out at `minute`, back after `stay` minutes. */
  const outAndBack = (minute: number, stay: number, home: number, away: number, tenant: TenantId) => {
    const out = Math.min(LATEST - stay - 5, minute);
    add(out, home, away, tenant);
    add(out + stay, away, home, tenant);
  };

  tenants.forEach((tenant, floor) => {
    const pop = TENANTS[tenant].population;
    for (let i = 0; i < pop; i++) {
      switch (tenant) {
        case 'office': {
          const arrive = clamp(rng.normal(hm('08:50'), 45), hm('07:00'), hm('10:45'));
          const leave = clamp(rng.normal(hm('17:45'), 45), hm('16:30'), hm('20:30'));
          add(arrive, lobby, floor, tenant);
          if (rng.chance(0.75)) {
            const lunch = clamp(rng.normal(hm('12:15'), 25), hm('11:15'), hm('13:30'));
            const where =
              restaurants.length > 0 && rng.chance(0.75) ? rng.pick(restaurants) : lobby;
            outAndBack(lunch, rng.range(30, 50), floor, where, tenant);
          }
          if (offices.length > 1 && rng.chance(0.3)) {
            const other = rng.pick(offices.filter((f) => f !== floor));
            outAndBack(rng.range(hm('10:00'), hm('16:00')), rng.range(20, 40), floor, other, tenant);
          }
          add(leave, floor, lobby, tenant);
          break;
        }
        case 'residential': {
          if (rng.chance(0.7)) {
            const out = clamp(rng.normal(hm('08:00'), 35), hm('06:30'), hm('10:00'));
            const back = clamp(rng.normal(hm('18:45'), 45), hm('16:30'), hm('21:30'));
            add(out, floor, lobby, tenant);
            add(back, lobby, floor, tenant);
          } else if (rng.chance(0.6)) {
            outAndBack(rng.range(hm('10:00'), hm('15:00')), rng.range(60, 120), floor, lobby, tenant);
          }
          if (restaurants.length > 0 && rng.chance(0.25)) {
            outAndBack(rng.normal(hm('19:45'), 25), rng.range(40, 60), floor, rng.pick(restaurants), tenant);
          }
          break;
        }
        case 'hotel': {
          if (restaurants.length > 0 && rng.chance(0.5)) {
            outAndBack(rng.normal(hm('07:45'), 25), rng.range(25, 40), floor, rng.pick(restaurants), tenant);
          }
          const out = clamp(rng.normal(hm('10:00'), 45), hm('08:30'), hm('13:00'));
          const back = clamp(rng.normal(hm('18:00'), 80), hm('14:00'), hm('21:30'));
          add(out, floor, lobby, tenant);
          add(back, lobby, floor, tenant);
          break;
        }
        case 'restaurant': {
          add(clamp(rng.normal(hm('10:00'), 15), hm('09:15'), hm('10:45')), lobby, floor, tenant);
          add(clamp(rng.normal(hm('21:20'), 10), hm('21:00'), hm('21:45')), floor, lobby, tenant);
          if (i > 0) break; // customers are generated once per Floor, not per staff member
          for (let c = 0; c < 8; c++) {
            outAndBack(rng.normal(hm('12:15'), 15), rng.range(35, 50), lobby, floor, tenant);
          }
          for (let c = 0; c < 6; c++) {
            outAndBack(rng.normal(hm('19:00'), 35), rng.range(45, 70), lobby, floor, tenant);
          }
          break;
        }
        default:
          break;
      }
    }
  });

  trips.sort((a, b) => a.time - b.time || a.from - b.from || a.to - b.to);
  return trips;
}

function floorsOf(tenants: readonly TenantId[], id: TenantId): number[] {
  return tenants.flatMap((t, i) => (t === id ? [i] : []));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
