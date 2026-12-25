import type { FlightKind, LiftModelId } from './models';

/** What the player may build and tune in a Scenario. */
export interface Tools {
  lifts: LiftModelId[];
  flights: FlightKind[];
  strategies: boolean;
  wheelboundOnly: boolean;
  dispatcher: boolean;
}

export interface Scenario {
  id: string;
  /** Shown as "T1"… for Tutorials and "1"… for main Scenarios. */
  label: string;
  tutorial: boolean;
  title: string;
  subtitle: string;
  /** The Building, top Floor first (see parseBuilding). */
  rows: string[];
  /** Floor number of the last row. */
  lowest: number;
  budgetCap: number;
  /** Highest average Frustration for 1★, 2★ and 3★. */
  stars: [number, number, number];
  tools: Tools;
  /** Scales how many people each Tenant brings (default 1). */
  density?: number;
  /** What Hako-chan says before the day starts. */
  intro: string[];
  seed: number;
}

const ALL_LIFTS: LiftModelId[] = ['standard', 'express', 'freight'];
const ALL_FLIGHTS: FlightKind[] = ['stairs', 'escalator', 'ramp'];
const FULL: Tools = { lifts: ALL_LIFTS, flights: ALL_FLIGHTS, strategies: true, wheelboundOnly: true, dispatcher: true };
const STARS: [number, number, number] = [30, 16, 8];

/** Repeat `row` n times (helper for tall Buildings). */
const rep = (row: string, n: number): string[] => Array.from({ length: n }, () => row);
/** Alternate two rows n times, starting with `a`. */
const alt = (a: string, b: string, n: number): string[] => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? a : b));

export const SCENARIOS: Scenario[] = [
  // ───────────────────────────── Tutorials ─────────────────────────────
  {
    id: 't1-first-lift', label: 'T1', tutorial: true,
    title: 'Your First Lift', subtitle: 'A cosy little office block',
    rows: [
      ...alt('OOOOOOOO....oooooooo', 'oooooooo....OOOOOOOO', 5),
      'EEEE............RRRR',
    ],
    lowest: 0, budgetCap: 70000, stars: STARS,
    tools: { lifts: ['standard'], flights: [], strategies: false, wheelboundOnly: false, dispatcher: false },
    intro: [
      "Konnichiwa! I'm Hako-chan, and this is your very first building!",
      'Pick the Standard Lift from the toolbar at the bottom, then click and drag up an empty column to build a Shaft. You can see the cost as you drag.',
      'The lamps beside each Shaft are its Stop Rail. Click or drag along them to choose which Floors the Lift stops at.',
      "Every Tenant has Traffic Demand, shown as the little ↑↓ bars on the left. Click a Tenant to see its forecast for the day. Press ▶ when you're ready!",
    ],
    seed: 101,
  },
  {
    id: 't2-stairs', label: 'T2', tutorial: true,
    title: 'One Flight Is Fine', subtitle: 'Stairs for short hops',
    rows: [
      'OOOOOO........oooooo',
      'GGGGGG........RRRRRR',
      'OOOOOO........oooooo',
      'EEEE..........SSSSSS',
    ],
    lowest: 0, budgetCap: 45000, stars: STARS,
    tools: { lifts: ['standard'], flights: ['stairs'], strategies: false, wheelboundOnly: false, dispatcher: false },
    intro: [
      "Stairs are cheap, and nobody minds one flight. That's 2 Effort, and the first 2 are free!",
      "But every flight after that gets more tiring, fast. Effort turns into Frustration, and Frustration is what your Stars depend on.",
      "Careful: Wheelbound people (wheelchairs, strollers, trolleys) can't use Stairs at all. If they have no way up, they're Stranded and maximally frustrated!",
    ],
    seed: 202,
  },
  {
    id: 't3-escalators', label: 'T3', tutorial: true,
    title: 'Moving Crowds', subtitle: 'A little shopping arcade',
    rows: [
      'MMMMMMMM........RRRR',
      'SSSSS.........ssssss',
      'sssss.........SSSSSS',
      'EEEE............EEEE',
    ],
    lowest: 0, budgetCap: 60000, stars: STARS,
    tools: { lifts: ['standard'], flights: ['stairs', 'escalator'], strategies: false, wheelboundOnly: false, dispatcher: false },
    intro: [
      "Escalators carry a steady stream of people with no waiting, but each one runs only one way.",
      "Drag upward with the Escalator tool to build an up Escalator, or downward for a down one. Click it later to flip it.",
      "An Escalator Floor is only 1 Effort, so two in a Journey are free. The cinema upstairs empties all at once when the film ends!",
    ],
    seed: 303,
  },
  {
    id: 't4-ramps', label: 'T4', tutorial: true,
    title: 'Rolling Along', subtitle: 'A neighbourhood clinic',
    rows: [
      'HHHHHHHH......hhhhhhhhhh',
      'CCCCCCCCC.......cccccccc',
      'EEEE..............SSSSSS',
    ],
    lowest: 0, budgetCap: 50000, stars: STARS,
    tools: { lifts: ['standard'], flights: ['stairs', 'ramp'], strategies: false, wheelboundOnly: false, dispatcher: false },
    intro: [
      'Half the patients here are Wheelbound. They can only use Lifts and Ramps.',
      'A Ramp needs 6 free Cells per Floor, and stacked Ramps zig-zag. They are slow, and a wheelchair takes up two people\'s worth of Throughput.',
      'Watch the purple part of each Tenant\'s demand bars: that\'s Wheelbound demand.',
    ],
    seed: 404,
  },
  {
    id: 't5-lift-logic', label: 'T5', tutorial: true,
    title: 'Lift Logic', subtitle: 'A boutique hotel',
    rows: [
      'RRRRRR......VVVVVVVV',
      ...rep('TTTTTTT......ttttttt', 7),
      'CCCCCCC......ccccccc',
      'EEEE............EEEE',
    ],
    lowest: 0, budgetCap: 120000, stars: STARS,
    tools: { lifts: ALL_LIFTS, flights: ['stairs', 'escalator'], strategies: true, wheelboundOnly: true, dispatcher: false },
    intro: [
      'Now for the clever part! Every Lift follows a Strategy: a set of rules for which Calls it answers and where it waits.',
      'Open 📋 Strategies to make your own. A Strategy can be shared by many Lifts, and editing it changes them all.',
      "Hotels have lots of luggage. Mark a Lift as Wheelbound-Only so the trolleys and wheelchairs don't have to fight the crowds.",
    ],
    seed: 505,
  },
  {
    id: 't6-dispatcher', label: 'T6', tutorial: true,
    title: 'The Dispatcher', subtitle: 'A busy office tower',
    rows: [
      'RRRRRRRR....GGGGGGGG',
      ...alt('OOOOOOOO....oooooooo', 'oooooooo....OOOOOOOO', 12),
      'EEEE............EEEE',
    ],
    lowest: 0, budgetCap: 170000, stars: STARS,
    tools: { lifts: ALL_LIFTS, flights: ['stairs', 'escalator'], strategies: true, wheelboundOnly: true, dispatcher: true }, density: 0.5,
    intro: [
      'With many Lifts, they start racing each other to the same Calls. The Dispatcher fixes that.',
      'Open 🛰 Dispatcher and pick a Dispatch Policy. It hands every Call to exactly one Lift.',
      "That's everything! After this, the real buildings begin. Good luck!",
    ],
    seed: 606,
  },

  // ─────────────────────────────── Main ────────────────────────────────
  {
    id: 'corner-cafe', label: '1', tutorial: false,
    title: 'Corner Café Block', subtitle: 'Offices over a busy café',
    rows: [
      ...alt('OOOOOOO......ooooooo', 'ooooooo......OOOOOOO', 6),
      'RRRRRRR......rrrrrrr',
      'EEEE..............EE',
    ],
    lowest: 0, budgetCap: 130000, stars: STARS, tools: FULL, density: 1.4,
    intro: ['Two cafés right above the lobby mean a big lunch crush on Floor 1.', 'One flight of Stairs is free Effort. Could the café crowd just walk?'],
    seed: 1001,
  },
  {
    id: 'stroller-street', label: '2', tutorial: false,
    title: 'Stroller Street', subtitle: 'Family flats with a clinic',
    rows: [
      ...rep('HHHHHHHHH......hhhhhhhhh', 5),
      'CCCCCCCCC......ccccccccc',
      'SSSSSS............EEEEEE',
    ],
    lowest: 0, budgetCap: 100000, stars: STARS, tools: FULL, density: 1.8,
    intro: ['Strollers everywhere! Lots of Wheelbound demand from homes and the clinic.', 'Ramps or Lifts? A Ramp is cheap per Floor, but six Floors is a long roll.'],
    seed: 1002,
  },
  {
    id: 'cinema-tower', label: '3', tutorial: false,
    title: 'Cinema Tower', subtitle: 'Showtime pulses',
    rows: [
      'MMMMMMMM......mmmmmmmm',
      'MMMMMMMM......mmmmmmmm',
      'RRRRRRRR......rrrrrrrr',
      ...alt('OOOOOOOO......oooooooo', 'oooooooo......OOOOOOOO', 4),
      'EEEEE............SSSSS',
    ],
    lowest: 0, budgetCap: 180000, stars: STARS, tools: FULL, density: 1.4,
    intro: ['Four screens up top. When a film ends, everyone leaves at once.', 'Escalators eat crowds; Lifts carry them far. Maybe both?'],
    seed: 1003,
  },
  {
    id: 'metro-interchange', label: '4', tutorial: false,
    title: 'Metro Interchange', subtitle: 'A crowd off every train',
    rows: [
      ...alt('OOOOOOO......ooooooo', 'ooooooo......OOOOOOO', 8),
      'RRRR............SSSS',
      'EEEE................',
      '....................',
      'UUUUUUU......UUUUUUU',
    ],
    lowest: -2, budgetCap: 210000, stars: STARS, tools: FULL,
    intro: ['The Metro Station is two Floors down, and a train arrives every few minutes.', 'Most commuters come up through B2, not the street. Plan from the bottom!'],
    seed: 1004,
  },
  {
    id: 'park-and-shop', label: '5', tutorial: false,
    title: 'Park & Shop', subtitle: 'Trolleys from the car park',
    rows: [
      'RRRRRR..........rrrrrr',
      ...alt('SSSSSSSS......ssssssss', 'ssssssss......SSSSSSSS', 3),
      'EEEE..........SSSSSSSS',
      'PPPPPPPP......pppppppp',
      'PPPPPPPP......pppppppp',
    ],
    lowest: -2, budgetCap: 140000, stars: STARS, tools: FULL, density: 1.8,
    intro: ['Drivers park below and shop above, often with trolleys. Very Wheelbound.', 'Ramps from the car park could save a lot of Lift trips.'],
    seed: 1005,
  },
  {
    id: 'pencil-tower', label: '6', tutorial: false,
    title: 'Pencil Tower', subtitle: 'Hardly any room to spare',
    rows: [
      'VVVVV..v',
      ...rep('HHHHH..h', 4),
      ...rep('OOOOO..o', 10),
      'EEE....R',
    ],
    lowest: 0, budgetCap: 220000, stars: STARS, tools: FULL, density: 1.4,
    intro: ['This tower is only 8 Cells wide, with just two free columns.', "Every column counts. There's no room for Ramps here!"],
    seed: 1006,
  },
  {
    id: 'hotel-heights', label: '7', tutorial: false,
    title: 'Hotel Heights', subtitle: 'Luggage, luggage, luggage',
    rows: [
      'RRRRRRRR......VVVVVVVV',
      ...rep('TTTTTTTT......tttttttt', 10),
      'GGGGGGGG......RRRRRRRR',
      'EEEEEE..........EEEEEE',
    ],
    lowest: 0, budgetCap: 240000, stars: STARS, tools: FULL, density: 1.4,
    intro: ['A third of the guests are pulling suitcases, so they count as Wheelbound.', "Wheelbound-Only Lifts could keep check-out time smooth."],
    seed: 1007,
  },
  {
    id: 'clinic-commons', label: '8', tutorial: false,
    title: 'Clinic Commons', subtitle: 'A medical centre',
    rows: [
      ...rep('CCCCCCCCC......ccccccccc', 4),
      'RRRRRR..............SSSS',
      'EEEEEE............EEEEEE',
      'PPPPPPPP........pppppppp',
    ],
    lowest: -1, budgetCap: 220000, stars: STARS, tools: FULL, density: 2.3,
    intro: ['Half the patients arrive on wheels, and many drive in.', "Stairs won't help most of them. Think Ramps, Freight and Wheelbound-Only."],
    seed: 1008,
  },
  {
    id: 'sky-lobby', label: '9', tutorial: false,
    title: 'Sky Lobby Supertall', subtitle: 'Thirty-two storeys',
    rows: [
      'VVVVVV..........RRRRRR',
      ...alt('OOOOOO..........oooooo', 'oooooo..........OOOOOO', 14),
      'RRRRRR..........GGGGGG',
      ...alt('OOOOOO..........oooooo', 'oooooo..........OOOOOO', 15),
      'EEEE..............EEEE',
    ],
    lowest: 0, budgetCap: 800000, stars: STARS, tools: FULL, density: 0.4,
    intro: ['Thirty-two Floors! Floor 16 is a Sky Lobby with a restaurant and a gym.', 'Express Lifts to the Sky Lobby, then local Lifts? People happily change Lifts.'],
    seed: 1009,
  },
  {
    id: 'atrium-mall', label: '10', tutorial: false,
    title: 'The Atrium Mall', subtitle: 'A grand open atrium',
    rows: [
      'MMMMMMMMM................mmmmmmmmm',
      'RRRRRRRRR................rrrrrrrrr',
      ...alt('SSSSSSSSS................sssssssss', 'sssssssss................SSSSSSSSS', 4),
      'EEEEEE......................EEEEEE',
      'PPPPPPPPPPP............ppppppppppp',
    ],
    lowest: -1, budgetCap: 230000, stars: STARS, tools: FULL, density: 1.8,
    intro: ['A huge atrium with room for anything. Shoppers love Escalators.', 'But a third of them push trolleys or strollers. Keep them moving too!'],
    seed: 1010,
  },
  {
    id: 'gym-rats', label: '11', tutorial: false,
    title: 'Gym Rats', subtitle: 'Workouts before work',
    rows: [
      'GGGGGGGG......gggggggg',
      'GGGGGGGG......gggggggg',
      ...alt('OOOOOOOO......oooooooo', 'oooooooo......OOOOOOOO', 9),
      'HHHHHHHH......hhhhhhhh',
      'EEEEEE..........RRRRRR',
    ],
    lowest: 0, budgetCap: 250000, stars: STARS, tools: FULL,
    intro: ['Two gym Floors on the roof. Everyone goes up at dawn, at lunch and after work.', 'That means traffic straight through all the offices at the worst times.'],
    seed: 1011,
  },
  {
    id: 'sunset-deck', label: '12', tutorial: false,
    title: 'Sunset Deck', subtitle: 'Everyone wants the view',
    rows: [
      'VVVVVVVVVV....vvvvvvvvvv',
      ...rep('HHHHHHHHHH....hhhhhhhhhh', 8),
      ...alt('OOOOOOOOOO....oooooooooo', 'oooooooooo....OOOOOOOOOO', 10),
      'EEEEEEE..........RRRRRRR',
    ],
    lowest: 0, budgetCap: 230000, stars: STARS, tools: FULL, density: 0.5,
    intro: ['The Observation Deck on Floor 19 gets packed at sunset.', "That's right when the offices empty. Two crowds, opposite directions!"],
    seed: 1012,
  },
  {
    id: 'split-core', label: '13', tutorial: false,
    title: 'Split Core', subtitle: 'Two thin cores, far apart',
    rows: [
      ...alt('..OOOOOOOOOOOOOOOO..', '..oooooooooooooooo..', 12),
      '..RRRRRRR...SSSSSS..',
      '..EEEE........EEEE..',
    ],
    lowest: 0, budgetCap: 220000, stars: STARS, tools: FULL, density: 0.5,
    intro: ['Free space only at the two edges, two Cells wide each.', "That's enough for Lifts or Stairs, but not Escalators or Ramps. Choose carefully."],
    seed: 1013,
  },
  {
    id: 'underground-city', label: '14', tutorial: false,
    title: 'Underground City', subtitle: 'Most of it is below ground',
    rows: [
      'RRRRRRR......EEEEEEE',
      'SSSSSSS......sssssss',
      'MMMMMMM......mmmmmmm',
      'GGGGGGG......RRRRRRR',
      'SSSSSSS......sssssss',
      'UUUUUUU......uuuuuuu',
    ],
    lowest: -5, budgetCap: 110000, stars: STARS, tools: FULL, density: 2.3,
    intro: ['The street is at the top and the Metro at the bottom, with five Floors of shops and fun between.', 'Everything here flows both ways at once.'],
    seed: 1014,
  },
  {
    id: 'twin-lobbies', label: '15', tutorial: false,
    title: 'Twin Lobbies', subtitle: 'Built into a hillside',
    rows: [
      ...alt('OOOOOOOO......oooooooo', 'oooooooo......OOOOOOOO', 6),
      'EEEEEE..........RRRRRR',
      ...rep('HHHHHHHH......hhhhhhhh', 2),
      'EEEEEE..........SSSSSS',
    ],
    lowest: 0, budgetCap: 270000, stars: STARS, tools: FULL, density: 1.8,
    intro: ['The hill street reaches Floor 3, so there are two entrances.', 'Offices sit above the upper entrance, homes below it. Who goes where?'],
    seed: 1015,
  },
  {
    id: 'night-owls', label: '16', tutorial: false,
    title: 'Night Owls', subtitle: 'Dinner and a movie',
    rows: [
      'MMMMMMMM......mmmmmmmm',
      'RRRRRRRR......rrrrrrrr',
      'RRRRRRRR......GGGGGGGG',
      ...rep('HHHHHHHH......hhhhhhhh', 6),
      'EEEEEE..........SSSSSS',
    ],
    lowest: 0, budgetCap: 200000, stars: STARS, tools: FULL, density: 1.8,
    intro: ['Quiet mornings, wild evenings. Residents head up for dinner and films.', 'Escalators run one way. Which way will your evening crowd go?'],
    seed: 1016,
  },
  {
    id: 'budget-squeeze', label: '17', tutorial: false,
    title: 'Budget Squeeze', subtitle: 'Do more with less',
    rows: [
      ...alt('OOOOOOOO......oooooooo', 'oooooooo......OOOOOOOO', 10),
      'RRRRRRRR......SSSSSSSS',
      'EEEEEE..........EEEEEE',
    ],
    lowest: 0, budgetCap: 140000, stars: STARS, tools: FULL, density: 0.9,
    intro: ['The owners are counting every yen. The Budget Cap is tight this time.', 'Sharp Strategies and clever Service Zones beat brute force.'],
    seed: 1017,
  },
  {
    id: 'hospital-hill', label: '18', tutorial: false,
    title: 'Hospital Hill', subtitle: 'A tall medical tower',
    rows: [
      'RRRRRRRR......VVVVVVVV',
      ...rep('CCCCCCCC......cccccccc', 12),
      'SSSSSSSS......RRRRRRRR',
      'EEEEEE..........EEEEEE',
      'PPPPPPPP......pppppppp',
      'PPPPPPPP......pppppppp',
    ],
    lowest: -2, budgetCap: 280000, stars: STARS, tools: FULL, density: 0.7,
    intro: ['Twelve Floors of clinics, and half the patients are Wheelbound.', 'And many of them drive. Mind the garage!'],
    seed: 1018,
  },
  {
    id: 'mixed-mega', label: '19', tutorial: false,
    title: 'Mixed-Use Mega', subtitle: 'A little of everything',
    rows: [
      'VVVVVVVVV......RRRRRRRRR',
      ...rep('HHHHHHHHH......hhhhhhhhh', 5),
      ...rep('TTTTTTTTT......ttttttttt', 4),
      'GGGGGGGGG......RRRRRRRRR',
      ...alt('OOOOOOOOO......ooooooooo', 'ooooooooo......OOOOOOOOO', 6),
      'MMMMMMMMM......SSSSSSSSS',
      'SSSSSSSSS......sssssssss',
      'EEEEEEE..........EEEEEEE',
      'UUUUUUUUU......UUUUUUUUU',
    ],
    lowest: -1, budgetCap: 270000, stars: STARS, tools: FULL, density: 0.5,
    intro: ['Shops, a cinema, offices, a hotel, homes and a view, all over a Metro Station.', 'Every Tenant wants something different. Read the demand bars!'],
    seed: 1019,
  },
  {
    id: 'grand-terminal', label: '20', tutorial: false,
    title: 'Grand Terminal', subtitle: 'The final challenge',
    rows: [
      'VVVVVVVV..........RRRRRRRR',
      ...rep('TTTTTTTT..........tttttttt', 8),
      'RRRRRRRR..........GGGGGGGG',
      ...alt('OOOOOOOO..........oooooooo', 'oooooooo..........OOOOOOOO', 16),
      'MMMMMMMM..........mmmmmmmm',
      'SSSSSSSS..........ssssssss',
      'EEEEEE..............EEEEEE',
      'PPPPPPPP..........pppppppp',
      'UUUUUUUU..........UUUUUUUU',
    ],
    lowest: -2, budgetCap: 650000, stars: STARS, tools: FULL, density: 0.5,
    intro: ['The Grand Terminal: Metro, car park, street, and thirty floors above.', "Everything you've learned, all at once. Let's go up!"],
    seed: 1020,
  },
];

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
