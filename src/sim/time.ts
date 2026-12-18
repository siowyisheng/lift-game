/**
 * Two clocks (see docs/adr/0001-two-clocks.md): the Day Clock races through
 * the day while motion, Patience and Wait Time are measured in Game Seconds.
 */
export const DAY_START_MINUTE = 6 * 60;
export const DAY_END_MINUTE = 22 * 60;
export const GAME_SECONDS_PER_CLOCK_MINUTE = 1;
/** At 1× speed, Game Seconds that pass per real second (a day ≈ 8 real minutes). */
export const GAME_SECONDS_PER_REAL_SECOND = 2;
/** Fixed simulation timestep, in Game Seconds. */
export const TICK = 1 / 20;

export const DAY_LENGTH = toGameSeconds(DAY_END_MINUTE);

/** Day Clock minute-of-day → Game Seconds since the day started. */
export function toGameSeconds(clockMinute: number): number {
  return (clockMinute - DAY_START_MINUTE) * GAME_SECONDS_PER_CLOCK_MINUTE;
}

/** Game Seconds since the day started → Day Clock minute-of-day. */
export function toClockMinute(gameSeconds: number): number {
  return DAY_START_MINUTE + gameSeconds / GAME_SECONDS_PER_CLOCK_MINUTE;
}

/** Parse "HH:MM" into a minute-of-day. */
export function hm(text: string): number {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
}

export function formatClock(clockMinute: number): string {
  const m = Math.floor(clockMinute);
  const hh = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
