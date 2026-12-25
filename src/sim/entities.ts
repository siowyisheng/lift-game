import type { FlightKind, LiftModelId } from './models';

export type Direction = 1 | -1;

/** The next step of a Route: a Lift ride, or one Floor on Stairs, an Escalator or a Ramp. */
export type Leg =
  | { kind: 'lift'; from: number; to: number; liftIds: number[]; /** Cached Dispatcher call key. */ key?: string }
  | { kind: 'flight'; from: number; to: number; flightId: number };

export type PassengerState =
  /** At a Lift landing, having placed a Call. */
  | 'waiting'
  | 'riding'
  /** In the Throughput queue for Stairs, an Escalator or a Ramp. */
  | 'queued'
  /** Moving along Stairs, an Escalator or a Ramp. */
  | 'climbing'
  | 'done'
  | 'stranded';

export interface Passenger {
  id: number;
  /** Tenant ids the Journey runs between. */
  fromTenant: number;
  toTenant: number;
  wheelbound: boolean;
  /** Floor they are on (or last left, while moving). */
  floor: number;
  destination: number;
  state: PassengerState;
  leg: Leg | null;
  /** Wait Time already finished in this Journey. */
  waitDone: number;
  /** Game Second the current wait began. */
  waitStart: number;
  effort: number;
  /** Frustration when the Journey ended; live value otherwise comes from Simulation.frustration(). */
  finalFrustration: number;
  /** How many mood thresholds (see MOOD_STEPS) they've crossed. */
  mood: number;
  plannedVersion: number;
  replanAt: number;
  liftId: number | null;
  /** 0–1 along a Flight while climbing. */
  progress: number;
  startedAt: number;
  endedAt: number;
  /** Stable per-passenger seed for cosmetic variety in the renderer. */
  look: number;
}

export type LiftState = 'stopped' | 'moving' | 'opening' | 'open' | 'closing';

export interface Lift {
  id: number;
  /** Cell column of the Shaft. */
  x: number;
  modelId: LiftModelId;
  /** Shaft span. */
  bottom: number;
  top: number;
  /** Floors this Lift may stop at. */
  serviceZone: number[];
  strategyId: string;
  useDispatcher: boolean;
  wheelboundOnly: boolean;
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

/** Stairs, an Escalator or a Ramp between `floor` and `floor + 1`. */
export interface Flight {
  id: number;
  kind: FlightKind;
  /** Lower Floor. */
  floor: number;
  x: number;
  width: number;
  /** Escalators run one way (1 up, -1 down); Stairs and Ramps both (0). */
  dir: Direction | 0;
  /** Drawn sloping right-to-left instead of left-to-right (so stacked Ramps zig-zag). */
  flip: boolean;
  cost: number;
  selling: boolean;
  /** Passenger ids queueing to go up (at the lower Floor) and down (at the upper Floor). */
  queueUp: number[];
  queueDown: number[];
  nextFreeUp: number;
  nextFreeDown: number;
  riders: number[];
  carried: number;
}
