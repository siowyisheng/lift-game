import type { LiftModelId } from './models';
import type { TenantId } from './tenants';

export interface Scenario {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  /** Tenant of each Floor, index = Floor number (0 is the Lobby). */
  tenants: TenantId[];
  slots: number;
  budget: number;
  models: LiftModelId[];
  dispatcher: boolean;
  /** Thresholds for 1★, 2★ and 3★. Both must be met for a tier. */
  targets: {
    /** Maximum average Wait Time, Game Seconds. */
    wait: [number, number, number];
    /** Maximum Stair Walkers, percent of Passengers. */
    stairs: [number, number, number];
  };
  /** What Hako-chan says before the day starts. */
  intro: string[];
  seed: number;
}

const floors = (...groups: [TenantId, number][]): TenantId[] =>
  groups.flatMap(([t, n]) => Array.from({ length: n }, () => t));

export const SCENARIOS: Scenario[] = [
  {
    id: 'first-day',
    number: 1,
    title: 'First Day on the Job',
    subtitle: 'A cosy little office block',
    tenants: floors(['lobby', 1], ['office', 5]),
    slots: 2,
    budget: 55000,
    models: ['standard'],
    dispatcher: false,
    targets: { wait: [20, 12, 9], stairs: [12, 4, 2] },
    intro: [
      "Ohayou! I'm Hako-chan, your lift attendant. Welcome to your very first building!",
      'Office workers arrive around 9, pop out for lunch, and head home around 6.',
      'Click an empty Shaft Slot to build a Lift. Then press ▶ to start the day!',
      'If someone waits too long they get grumpy 💢 and take the stairs. Let\'s not let that happen!',
    ],
    seed: 101,
  },
  {
    id: 'lunch-rush',
    number: 2,
    title: 'Lunch Rush',
    subtitle: 'A ramen shop opens on the top floor',
    tenants: floors(['lobby', 1], ['office', 8], ['restaurant', 1]),
    slots: 3,
    budget: 70000,
    models: ['standard', 'freight'],
    dispatcher: false,
    targets: { wait: [20, 14, 12], stairs: [12, 6, 3.5] },
    intro: [
      'Mmm, smell that? A famous ramen shop just opened on Floor 9!',
      'At noon everyone rushes upstairs for lunch. Where your Lifts wait when idle really matters now.',
      'Click a Lift to open its panel, then try editing its Strategy\'s Home Floor.',
      'You can also make a new Strategy and give it to just one Lift. Ganbatte!',
    ],
    seed: 202,
  },
  {
    id: 'higher',
    number: 3,
    title: 'Higher and Higher',
    subtitle: 'Twenty floors of offices and flats',
    tenants: floors(['lobby', 1], ['office', 15], ['residential', 4]),
    slots: 4,
    budget: 215000,
    models: ['standard', 'express'],
    dispatcher: false,
    targets: { wait: [18, 14, 13], stairs: [12, 6, 3] },
    intro: [
      'Sugoi, twenty floors! Standard Lifts get tired climbing all this way.',
      'The new Express Lift is super fast, but its car is small and it costs a lot.',
      'Try a Service Zone: let a Lift skip the low floors so it can rush people to the top.',
      'Untick floors in the Lift panel to change where it stops.',
    ],
    seed: 303,
  },
  {
    id: 'sky-lobby',
    number: 4,
    title: 'Sky Lobby',
    subtitle: 'A thirty-storey tower with a view',
    tenants: floors(['lobby', 1], ['office', 12], ['skylobby', 1], ['residential', 10], ['hotel', 5], ['restaurant', 1]),
    slots: 5,
    budget: 345000,
    models: ['standard', 'express', 'freight'],
    dispatcher: false,
    targets: { wait: [20, 15, 11], stairs: [14, 8, 4] },
    intro: [
      'Whoa, thirty floors! Shafts that run the whole height cost a fortune.',
      'Floor 13 is a Sky Lobby. Run Express Lifts up to it, and local Lifts from there to the top!',
      'Shafts can be short, and you can stack two short Shafts in one slot if they don\'t overlap.',
      'Passengers are smart: they\'ll change Lifts at the Sky Lobby by themselves.',
    ],
    seed: 404,
  },
  {
    id: 'mixed-use',
    number: 5,
    title: 'The Dispatcher',
    subtitle: 'Offices, a hotel, homes and a food hall',
    tenants: floors(
      ['lobby', 1],
      ['office', 10],
      ['restaurant', 1],
      ['hotel', 5],
      ['residential', 7],
    ),
    slots: 5,
    budget: 280000,
    models: ['standard', 'express', 'freight'],
    dispatcher: true,
    targets: { wait: [18, 12, 8], stairs: [10, 5, 2] },
    intro: [
      "Today's a big day: you've unlocked the Dispatcher!",
      'Until now every Lift decided for itself, so they often raced each other to the same Call.',
      'The Dispatcher hands each Call to exactly one Lift. Pick its Dispatch Policy in the Dispatcher panel.',
      'Best Estimated Arrival is very clever. Morning Lobby parking helps with the 9 o\'clock crowd!',
    ],
    seed: 505,
  },
];
