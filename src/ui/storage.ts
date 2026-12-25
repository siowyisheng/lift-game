import type { SavedLayout } from '../sim/layout';
import { DEFAULT_STRATEGY, type Strategy } from '../sim/strategy';

const KEY = 'going-up:v2';

/** One personal-best run, with the layout that achieved it. */
export interface BestRun {
  spend: number;
  frustration: number;
  wait: number;
  layout: SavedLayout;
}

export interface ScenarioRecord {
  /** Most Stars earned within the Budget Cap. */
  stars: number;
  /** Lowest-Spend run reaching at least 1★, 2★, 3★. */
  cheapest: [BestRun | null, BestRun | null, BestRun | null];
  /** Lowest average Wait Time among 3★ runs. */
  fastest: BestRun | null;
}

export interface SaveData {
  records: Record<string, ScenarioRecord>;
  strategies: Strategy[];
  seenIntro: Record<string, boolean>;
}

export function emptyRecord(): ScenarioRecord {
  return { stars: 0, cheapest: [null, null, null], fastest: null };
}

export function loadSave(): SaveData {
  const fresh: SaveData = { records: {}, strategies: [structuredClone(DEFAULT_STRATEGY)], seenIntro: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const data = JSON.parse(raw) as Partial<SaveData>;
    const strategies = Array.isArray(data.strategies) && data.strategies.length > 0 ? data.strategies : fresh.strategies;
    if (!strategies.some((s) => s.id === DEFAULT_STRATEGY.id)) strategies.unshift(structuredClone(DEFAULT_STRATEGY));
    return { records: data.records ?? {}, strategies, seenIntro: data.seenIntro ?? {} };
  } catch {
    return fresh;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode); progress just won't persist.
  }
}

/** Fold a finished day into a Scenario's records. Returns which records it set. */
export function recordRun(rec: ScenarioRecord, stars: number, run: BestRun): { cheapest: number[]; fastest: boolean } {
  rec.stars = Math.max(rec.stars, stars);
  const cheapest: number[] = [];
  for (let i = 0; i < stars; i++) {
    const best = rec.cheapest[i];
    if (!best || run.spend < best.spend || (run.spend === best.spend && run.frustration < best.frustration)) {
      rec.cheapest[i] = run;
      cheapest.push(i + 1);
    }
  }
  let fastest = false;
  if (stars === 3 && (!rec.fastest || run.wait < rec.fastest.wait)) {
    rec.fastest = run;
    fastest = true;
  }
  return { cheapest, fastest };
}
