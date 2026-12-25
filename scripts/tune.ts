import { SCENARIOS } from '../src/sim/scenarios';
import { autoLayouts, runAuto } from './autobuild';

/**
 * Sweep Traffic density for Scenarios and print the cheapest automatic
 * layout per Star at each density. Usage: vite-node scripts/tune.ts <id> [densities…]
 */
const argv = (globalThis as unknown as { process: { argv: string[] } }).process.argv.slice(2);
const ids = argv[0].split(',');
const densities = argv.length > 1 ? argv.slice(1).map(Number) : [0.6, 0.8, 1, 1.3, 1.7];
for (const id of ids) {
  const base = SCENARIOS.find((s) => s.id === id)!;
  for (const d of densities) {
    const s = { ...base, density: d, budgetCap: 1e9 };
    const results = autoLayouts(s).map((l) => runAuto(s, l)).filter((r) => r !== null);
    const cheapest = [1, 2, 3].map((n) => results.filter((r) => r.stars >= n).sort((a, b) => a.spend - b.spend)[0]);
    const best = [...results].sort((a, b) => a.frustration - b.frustration)[0];
    console.log(
      `${id.padEnd(18)} d=${d.toFixed(2)}  ` +
        cheapest.map((r, i) => `${i + 1}★ ${r ? `¥${(r.spend / 1000).toFixed(0)}k ${r.name}` : '—'}`.padEnd(34)).join('') +
        `  best F ${best.frustration.toFixed(1)} (${best.name})`,
    );
  }
}
