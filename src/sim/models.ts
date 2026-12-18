export type LiftModelId = 'standard' | 'express' | 'freight';

/** A buildable kind of Lift. Speeds are in Floors per Game Second. */
export interface LiftModel {
  id: LiftModelId;
  name: string;
  blurb: string;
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
    blurb: 'Huge car, slow motor, slow doors. Moves crowds.',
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

export function shaftCost(model: LiftModel, bottom: number, top: number): number {
  return model.baseCost + model.costPerFloor * (top - bottom + 1);
}

/** Fraction of the build cost returned when a Lift is sold. */
export const REFUND_RATE = 0.5;
