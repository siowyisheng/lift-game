export type SweepMode = 'collective' | 'nearest' | 'shuttle';

export type HomeFloorSetting =
  | { kind: 'lobby' }
  | { kind: 'middle' }
  | { kind: 'stay' }
  | { kind: 'floor'; floor: number };

/** A named, reusable set of rules assigned to one or more Lifts. */
export interface Strategy {
  id: string;
  name: string;
  sweep: SweepMode;
  home: HomeFloorSetting;
  /** 0.3–1: load fraction at or above which hall Calls are ignored. */
  fullThreshold: number;
  /** Game Seconds the doors stay open after the last boarding. */
  doorDwell: number;
}

export const SWEEP_MODES: { id: SweepMode; name: string; blurb: string }[] = [
  {
    id: 'collective',
    name: 'Collective',
    blurb: 'Keep going one way, serving everything en route, then turn around.',
  },
  {
    id: 'nearest',
    name: 'Nearest Call First',
    blurb: 'Always head for the closest request. Eager, but easily distracted.',
  },
  {
    id: 'shuttle',
    name: 'Lobby Shuttle',
    blurb: 'Only picks up at its Home Floor, drops everyone off, then returns.',
  },
];

export const DEFAULT_STRATEGY: Strategy = {
  id: 'classic',
  name: 'Classic Collective',
  sweep: 'collective',
  home: { kind: 'lobby' },
  fullThreshold: 0.8,
  doorDwell: 1.2,
};

export function describeHome(home: HomeFloorSetting): string {
  switch (home.kind) {
    case 'lobby':
      return 'Lobby';
    case 'middle':
      return 'Middle of zone';
    case 'stay':
      return 'Wherever it stopped';
    case 'floor':
      return `Floor ${home.floor}`;
  }
}
