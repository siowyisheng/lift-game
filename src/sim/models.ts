export type LiftModelId = 'standard' | 'express' | 'freight';

/** A buildable kind of Lift. Speeds are in Floors per Game Second. */
export interface LiftModel {
  id: LiftModelId;
  name: string;
  blurb: string;
  /** Places in the car; a Wheelbound Passenger takes two. */
  capacity: number;
  maxSpeed: number;
  acceleration: number;
  /** Seconds for doors to fully open (and again to close). */
  doorTime: number;
  /** Seconds per Passenger to step in or out. */
  boardTime: number;
  baseCost: number;
  costPerFloor: number;
  color: number;
}

export const LIFT_MODELS: Record<LiftModelId, LiftModel> = {
  standard: {
    id: 'standard',
    name: 'Standard',
    blurb: 'Balanced and cheap. The trusty workhorse.',
    capacity: 8,
    maxSpeed: 1.6,
    acceleration: 1.4,
    doorTime: 0.7,
    boardTime: 0.3,
    baseCost: 20000,
    costPerFloor: 1000,
    color: 0xf6a5c0,
  },
  express: {
    id: 'express',
    name: 'Express',
    blurb: 'Blazing fast with a small car. Best for long non-stop runs.',
    capacity: 6,
    maxSpeed: 5,
    acceleration: 2.6,
    doorTime: 0.6,
    boardTime: 0.3,
    baseCost: 45000,
    costPerFloor: 1500,
    color: 0x8fd3ff,
  },
  freight: {
    id: 'freight',
    name: 'Freight',
    blurb: 'Huge car, slow motor, slow doors. Great for wheelchairs and trolleys.',
    capacity: 16,
    maxSpeed: 1.1,
    acceleration: 0.7,
    doorTime: 1.4,
    boardTime: 0.25,
    baseCost: 28000,
    costPerFloor: 1100,
    color: 0xffd37a,
  },
};

export function liftCost(model: LiftModel, bottom: number, top: number): number {
  return model.baseCost + model.costPerFloor * (top - bottom + 1);
}

export type FlightKind = 'stairs' | 'escalator' | 'ramp';

/**
 * A fixed Transport between one Floor and the next. Stairs and Ramps run both
 * ways; an Escalator runs one way. Times are Game Seconds.
 */
export interface FlightModel {
  id: FlightKind;
  name: string;
  blurb: string;
  /** Cells of Circulation Space it takes on its lower Floor. */
  width: number;
  /** Effort per Floor (see CONTEXT.md, Effort). */
  effort: number;
  /** Seconds to travel one Floor going up / going down. */
  timeUp: number;
  timeDown: number;
  /** Seconds between two Passengers stepping on in the same direction (Wheelbound count double). */
  interval: number;
  wheelbound: boolean;
  cost: number;
  color: number;
}

export const FLIGHT_MODELS: Record<FlightKind, FlightModel> = {
  stairs: {
    id: 'stairs',
    name: 'Stairs',
    blurb: 'Cheap and compact. One flight is fine; more gets tiring. Flexible people only.',
    width: 2,
    effort: 2,
    timeUp: 3.2,
    timeDown: 2.6,
    interval: 0.8,
    wheelbound: false,
    cost: 3000,
    color: 0xc9a27e,
  },
  escalator: {
    id: 'escalator',
    name: 'Escalator',
    blurb: 'One way only, but moves crowds without waiting. Flexible people only.',
    width: 3,
    effort: 1,
    timeUp: 2.6,
    timeDown: 2.6,
    interval: 0.45,
    wheelbound: false,
    cost: 9000,
    color: 0x9fe0c6,
  },
  ramp: {
    id: 'ramp',
    name: 'Ramp',
    blurb: 'Everyone can use it, wheels included. Long and slow. Wheelbound count double.',
    width: 6,
    effort: 2,
    timeUp: 4.5,
    timeDown: 3.8,
    interval: 0.7,
    wheelbound: true,
    cost: 5000,
    color: 0xb8c8ff,
  },
};

/** Fraction of the build cost returned when Transport is sold once the day has begun. */
export const REFUND_RATE = 0.5;
