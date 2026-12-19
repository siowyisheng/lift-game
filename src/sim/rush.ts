import { hm } from './time';

export type RushHourId = 'morning' | 'lunch' | 'evening';

/** A fixed, named window of heavy traffic, shared by every Scenario. */
export interface RushHour {
  id: RushHourId;
  name: string;
  emoji: string;
  /** Day Clock minutes. */
  start: number;
  end: number;
}

export const RUSH_HOURS: readonly RushHour[] = [
  { id: 'morning', name: 'Morning Rush', emoji: '🌅', start: hm('07:30'), end: hm('10:00') },
  { id: 'lunch', name: 'Lunch Rush', emoji: '🍙', start: hm('11:45'), end: hm('13:30') },
  { id: 'evening', name: 'Evening Rush', emoji: '🌇', start: hm('17:00'), end: hm('19:00') },
];

export function rushHourAt(clockMinute: number): RushHour | null {
  return RUSH_HOURS.find((r) => clockMinute >= r.start && clockMinute < r.end) ?? null;
}
