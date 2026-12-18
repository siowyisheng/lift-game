import type { LiftModelId } from './models';
import type { TenantId } from './tenants';

export type Direction = 1 | -1;

/** One ride of a Route: from a Floor to a Floor, on any of the listed Lifts. */
export interface Leg {
  from: number;
  to: number;
  liftIds: number[];
}

export type PassengerState = 'waiting' | 'riding' | 'arrived' | 'stairs';

export interface Passenger {
  id: number;
  tenant: TenantId;
  origin: number;
  destination: number;
  /** Floor they are on (or last boarded from, while riding). */
  floor: number;
  state: PassengerState;
  leg: Leg | null;
  patience: number;
  /** Game Second the current wait began. */
  waitStart: number;
  /** Layout version the current leg was planned against. */
  plannedVersion: number;
  liftId: number | null;
  /** Game Second the Passenger reached a final state, for despawning. */
  endedAt: number;
  /** Stable per-passenger seed for cosmetic variety in the renderer. */
  look: number;
}

export type LiftState = 'stopped' | 'moving' | 'opening' | 'open' | 'closing';

export interface Lift {
  id: number;
  slot: number;
  modelId: LiftModelId;
  /** Shaft span. */
  bottom: number;
  top: number;
  /** Floors this Lift may stop at. */
  serviceZone: number[];
  strategyId: string;
  useDispatcher: boolean;
  /** Position in Floors (fractional while moving). */
  pos: number;
  /** Signed velocity in Floors per Game Second. */
  vel: number;
  /** Current travel/boarding direction; 0 when idle. */
  dir: Direction | 0;
  state: LiftState;
  target: number | null;
  /** Timer for door motion or the current boarding action. */
  timer: number;
  dwellLeft: number;
  /** 0 = closed, 1 = fully open. */
  doorOpen: number;
  passengerIds: number[];
  carCalls: number[];
  cost: number;
  selling: boolean;
  /** Seconds until the next re-evaluation of target while moving. */
  rethink: number;
  tripsServed: number;
  distance: number;
}
