import type { Building, Tenant } from './building';
import type { Rng } from './rng';
import { TENANTS, type TenantKind } from './tenants';
import { DAY_END_MINUTE, DAY_START_MINUTE, hm, toGameSeconds } from './time';

/** One planned Journey: who travels from which Tenant to which, and when. */
export interface Trip {
  /** Game Seconds. */
  time: number;
  from: number;
  to: number;
  wheelbound: boolean;
}

/** Scales how many people each Cell of a Tenant brings. */
export interface TrafficOptions {
  density?: number;
}

/** People per Cell are multiplied by this everywhere; tunes overall busyness. */
const BASE_DENSITY = 2.4;

const EARLIEST = DAY_START_MINUTE + 5;
const LATEST = DAY_END_MINUTE - 12;
const TRAIN_EVERY = 4;

/** Showtimes (start minute) and running length for Cinemas. */
const SHOWS = ['10:30', '13:00', '15:30', '18:00', '19:50'].map(hm);
const SHOW_LENGTH = 95;

/**
 * Generate a day of Journeys from the Building's Tenants. Each person picks
 * one Ingress for the day (weighted by size) and keeps their mobility for
 * all their Journeys.
 */
export function generateTrips(building: Building, rng: Rng, options: TrafficOptions = {}): Trip[] {
  const density = BASE_DENSITY * (options.density ?? 1);
  const trips: Trip[] = [];
  const of = (k: TenantKind) => building.tenants.filter((t) => t.kind === k);
  const ingresses = building.tenants.filter((t) => TENANTS[t.kind].ingress);
  if (ingresses.length === 0) throw new Error('A Building needs at least one Ingress');
  const weights = ingresses.map((t) => TENANTS[t.kind].ingressWeight * t.width);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const restaurants = of('restaurant');
  const offices = of('office');
  const gyms = of('gym');
  const cinemas = of('cinema');
  const shops = of('shopping');
  const decks = of('deck');

  const pickIngress = (): Tenant => {
    let r = rng.next() * totalWeight;
    for (let i = 0; i < ingresses.length; i++) {
      r -= weights[i];
      if (r <= 0) return ingresses[i];
    }
    return ingresses[ingresses.length - 1];
  };

  /** A person for the day: where they enter and whether they're on wheels. */
  const person = (home: Tenant) => {
    const door = pickIngress();
    let share = TENANTS[home.kind].wheelbound;
    if (door.kind === 'garage') share = Math.min(0.9, share + 0.15);
    return { door, wheelbound: rng.chance(share) };
  };

  const add = (minute: number, from: Tenant, to: Tenant, wheelbound: boolean) => {
    if (from.id === to.id || from.floor === to.floor) return;
    let m = Math.min(LATEST, Math.max(EARLIEST, minute));
    if (from.kind === 'metro') {
      // Everyone off the same train arrives together.
      m = Math.min(LATEST, Math.ceil((m - DAY_START_MINUTE) / TRAIN_EVERY) * TRAIN_EVERY + DAY_START_MINUTE + rng.range(0, 0.4));
    }
    trips.push({ time: toGameSeconds(m), from: from.id, to: to.id, wheelbound });
  };

  /** Out at `minute`, back after `stay` minutes. */
  const outAndBack = (minute: number, stay: number, home: Tenant, away: Tenant, wheelbound: boolean) => {
    const out = Math.min(LATEST - stay - 2, minute);
    add(out, home, away, wheelbound);
    add(out + stay, away, home, wheelbound);
  };

  /** A visitor from outside: in through their Ingress, out again later. */
  const visit = (t: Tenant, minute: number, stay: number) => {
    const p = person(t);
    outAndBack(minute, stay, p.door, t, p.wheelbound);
  };

  const count = (t: Tenant, perCell: number) => {
    const n = t.width * perCell * density;
    return Math.floor(n) + (rng.chance(n - Math.floor(n)) ? 1 : 0);
  };

  for (const t of building.tenants) {
    switch (t.kind) {
      case 'office': {
        for (let i = count(t, 0.3); i > 0; i--) {
          const p = person(t);
          const arrive = clamp(rng.normal(hm('08:50'), 40), hm('07:00'), hm('10:40'));
          const leave = clamp(rng.normal(hm('17:45'), 40), hm('16:30'), hm('20:30'));
          if (gyms.length > 0 && rng.chance(0.12)) {
            const g = rng.pick(gyms);
            add(arrive - 60, p.door, g, p.wheelbound);
            add(arrive, g, t, p.wheelbound);
          } else add(arrive, p.door, t, p.wheelbound);
          if (rng.chance(0.7)) {
            const lunch = clamp(rng.normal(hm('12:15'), 25), hm('11:15'), hm('13:40'));
            const where = restaurants.length > 0 && rng.chance(0.75) ? rng.pick(restaurants) : p.door;
            outAndBack(lunch, rng.range(30, 50), t, where, p.wheelbound);
          }
          if (offices.length > 1 && rng.chance(0.25)) {
            const other = rng.pick(offices.filter((o) => o !== t));
            outAndBack(rng.range(hm('10:00'), hm('16:00')), rng.range(20, 40), t, other, p.wheelbound);
          }
          if (gyms.length > 0 && rng.chance(0.12)) {
            const g = rng.pick(gyms);
            add(leave, t, g, p.wheelbound);
            add(leave + rng.range(45, 60), g, p.door, p.wheelbound);
          } else add(leave, t, p.door, p.wheelbound);
        }
        break;
      }
      case 'residential': {
        for (let i = count(t, 0.25); i > 0; i--) {
          const p = person(t);
          if (rng.chance(0.65)) {
            add(clamp(rng.normal(hm('08:00'), 35), hm('06:30'), hm('10:00')), t, p.door, p.wheelbound);
            add(clamp(rng.normal(hm('18:45'), 45), hm('16:30'), hm('21:30')), p.door, t, p.wheelbound);
          } else if (rng.chance(0.7)) {
            const where = shops.length > 0 && rng.chance(0.4) ? rng.pick(shops) : p.door;
            outAndBack(rng.range(hm('09:30'), hm('16:00')), rng.range(40, 120), t, where, p.wheelbound);
          }
          if (restaurants.length > 0 && rng.chance(0.25)) {
            outAndBack(rng.normal(hm('19:30'), 25), rng.range(40, 60), t, rng.pick(restaurants), p.wheelbound);
          }
          if (cinemas.length > 0 && rng.chance(0.15)) {
            const show = rng.pick(SHOWS.slice(2));
            add(show - rng.range(5, 20), t, rng.pick(cinemas), p.wheelbound);
          }
          if (gyms.length > 0 && rng.chance(0.15)) {
            outAndBack(rng.normal(hm('07:00'), 20), rng.range(40, 60), t, rng.pick(gyms), p.wheelbound);
          }
        }
        break;
      }
      case 'hotel': {
        for (let i = count(t, 0.25); i > 0; i--) {
          const p = person(t);
          if (restaurants.length > 0 && rng.chance(0.5)) {
            outAndBack(rng.normal(hm('07:45'), 25), rng.range(25, 40), t, rng.pick(restaurants), p.wheelbound);
          }
          add(clamp(rng.normal(hm('10:15'), 40), hm('08:30'), hm('12:30')), t, p.door, p.wheelbound);
          add(clamp(rng.normal(hm('16:30'), 70), hm('14:00'), hm('21:30')), p.door, t, p.wheelbound);
          if (decks.length > 0 && rng.chance(0.25)) {
            outAndBack(rng.normal(hm('19:00'), 30), rng.range(20, 40), t, rng.pick(decks), p.wheelbound);
          } else if (cinemas.length > 0 && rng.chance(0.15)) {
            add(SHOWS[4] - rng.range(5, 20), t, rng.pick(cinemas), p.wheelbound);
          }
        }
        break;
      }
      case 'restaurant': {
        for (let i = count(t, 0.12); i > 0; i--) {
          const p = person(t);
          add(clamp(rng.normal(hm('10:00'), 15), hm('09:15'), hm('10:45')), p.door, t, p.wheelbound);
          add(clamp(rng.normal(hm('21:20'), 10), hm('21:00'), hm('21:45')), t, p.door, p.wheelbound);
        }
        for (let i = count(t, 0.35); i > 0; i--) visit(t, rng.normal(hm('12:15'), 18), rng.range(35, 50));
        for (let i = count(t, 0.3); i > 0; i--) visit(t, rng.normal(hm('19:00'), 35), rng.range(45, 70));
        break;
      }
      case 'shopping': {
        for (let i = count(t, 0.1); i > 0; i--) {
          const p = person(t);
          add(rng.normal(hm('09:30'), 10), p.door, t, p.wheelbound);
          add(rng.normal(hm('21:15'), 10), t, p.door, p.wheelbound);
        }
        for (let i = count(t, 0.6); i > 0; i--) visit(t, rng.range(hm('10:00'), hm('20:30')), rng.range(20, 60));
        break;
      }
      case 'clinic': {
        for (let i = count(t, 0.1); i > 0; i--) {
          const p = person(t);
          add(rng.normal(hm('08:30'), 10), p.door, t, p.wheelbound);
          add(rng.normal(hm('17:30'), 15), t, p.door, p.wheelbound);
        }
        for (let i = count(t, 0.45); i > 0; i--) visit(t, rng.range(hm('09:00'), hm('16:30')), rng.range(20, 40));
        break;
      }
      case 'cinema': {
        for (const show of SHOWS) {
          for (let i = count(t, 0.35); i > 0; i--) {
            const p = person(t);
            add(show - Math.abs(rng.normal(8, 6)), p.door, t, p.wheelbound);
            add(show + SHOW_LENGTH + rng.range(0, 3), t, p.door, p.wheelbound);
          }
        }
        break;
      }
      case 'gym': {
        for (const peak of ['07:00', '12:15', '18:15'].map(hm)) {
          for (let i = count(t, 0.15); i > 0; i--) visit(t, rng.normal(peak, 20), rng.range(40, 60));
        }
        break;
      }
      case 'deck': {
        for (let i = count(t, 0.35); i > 0; i--) visit(t, rng.range(hm('13:00'), hm('19:00')), rng.range(20, 40));
        for (let i = count(t, 0.4); i > 0; i--) visit(t, rng.normal(hm('18:40'), 12), rng.range(25, 40));
        break;
      }
      default:
        break;
    }
  }

  trips.sort((a, b) => a.time - b.time || a.from - b.from || a.to - b.to);
  return trips;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
