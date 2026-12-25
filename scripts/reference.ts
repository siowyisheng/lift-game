/**
 * For each Scenario, an automatic layout (see autobuild.ts) that earns 3 Stars
 * within its Budget Cap: proof that every Scenario can be passed. Regenerate
 * with `npm run balance` after changing Scenarios or the simulation.
 */
export const REFERENCE: Record<string, string> = {
  't1-first-lift': '2× standard',
  't2-stairs': '1× standard',
  't3-escalators': '1× standard',
  't4-ramps': '0× lift + ramp',
  't5-lift-logic': '2× standard',
  't6-dispatcher': '3× standard',
  'corner-cafe': '2× lift + stairs',
  'stroller-street': '2× standard',
  'cinema-tower': '4× standard',
  'metro-interchange': '4× standard',
  'park-and-shop': '3× standard',
  'pencil-tower': '2× express',
  'hotel-heights': 'zoned 2+3 std/std',
  'clinic-commons': '5× standard',
  'sky-lobby': 'zoned 4+4 std/exp',
  'atrium-mall': '5× standard',
  'gym-rats': 'zoned 2+3 std/std',
  'sunset-deck': 'zoned 2+2 std/std',
  'split-core': '4× standard',
  'underground-city': '2× lift + stairs',
  'twin-lobbies': 'zoned 3+3 std/std',
  'night-owls': '4× standard',
  'budget-squeeze': '3× lift + stairs',
  'hospital-hill': 'zoned 2+3 std/std',
  'mixed-mega': '4× standard',
  'grand-terminal': '8× standard',
};
