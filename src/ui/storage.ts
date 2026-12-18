import { DEFAULT_STRATEGY, type Strategy } from '../sim/strategy';

const KEY = 'going-up:v1';

export interface SaveData {
  stars: Record<string, number>;
  strategies: Strategy[];
  seenIntro: Record<string, boolean>;
}

export function loadSave(): SaveData {
  const fresh: SaveData = { stars: {}, strategies: [structuredClone(DEFAULT_STRATEGY)], seenIntro: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const data = JSON.parse(raw) as Partial<SaveData>;
    const strategies = Array.isArray(data.strategies) && data.strategies.length > 0 ? data.strategies : fresh.strategies;
    if (!strategies.some((s) => s.id === DEFAULT_STRATEGY.id)) strategies.unshift(structuredClone(DEFAULT_STRATEGY));
    return { stars: data.stars ?? {}, strategies, seenIntro: data.seenIntro ?? {} };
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
