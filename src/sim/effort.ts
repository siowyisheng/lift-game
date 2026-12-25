/**
 * Effort: each Floor on Stairs or a Ramp is 2, each on an Escalator is 1.
 * A Journey's total Effort becomes Frustration through one curve, so a
 * Journey gets either one free flight of Stairs/Ramp or two free Escalator
 * Floors, never both, and an extra flight always costs at least an
 * Escalator Floor at the same point.
 */
const STEPS = [0, 0, 0, 2, 3, 5, 8, 13, 21, 34, 55, 89];

/** Most Effort worth tracking: beyond it, Frustration is at its cap anyway. */
export const MAX_EFFORT = STEPS.length - 1;

export const MAX_FRUSTRATION = 100;

/** Game Seconds of waiting per Journey before waiting adds Frustration. */
export const PATIENCE = 45;

const TOTALS = STEPS.map((_, i) => STEPS.slice(0, i + 1).reduce((a, b) => a + b, 0));

/** Frustration from a Journey's total Effort. */
export function effortFrustration(effort: number): number {
  const e = Math.max(0, Math.min(MAX_EFFORT, Math.round(effort)));
  return Math.min(MAX_FRUSTRATION, TOTALS[e]);
}

/** Frustration from a Journey's total Wait Time. */
export function waitFrustration(wait: number): number {
  return Math.max(0, wait - PATIENCE);
}

export function journeyFrustration(effort: number, wait: number): number {
  return Math.min(MAX_FRUSTRATION, effortFrustration(effort) + waitFrustration(wait));
}
