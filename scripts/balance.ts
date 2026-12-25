import { SCENARIOS } from '../src/sim/scenarios';
import { autoLayouts, runAuto } from './autobuild';

/**
 * Plays every Scenario with a range of automatic layouts and prints how
 * they score: a quick check that Budget Caps and Star thresholds are fair.
 * Usage: npm run balance [scenario-id-substring]
 */
const filter = (globalThis as unknown as { process: { argv: string[] } }).process.argv[2];
const proofs: string[] = [];
for (const s of SCENARIOS) {
  if (filter && !s.id.includes(filter)) continue;
  const results = autoLayouts(s)
    .map((l) => runAuto(s, l))
    .filter((r) => r !== null)
    .sort((a, b) => a.frustration - b.frustration);
  console.log(`\n${s.label} ${s.title}  cap ¥${s.budgetCap.toLocaleString()}  ★ ≤${s.stars.join('/')}`);
  const bestPerStar = [1, 2, 3].map((n) => results.filter((r) => r.stars >= n).sort((a, b) => a.spend - b.spend)[0]);
  for (const r of results.slice(0, 6)) {
    console.log(`  ${r.name.padEnd(30)} ¥${String(r.spend).padStart(7)}  F ${r.frustration.toFixed(1).padStart(5)}  wait ${r.wait.toFixed(1).padStart(5)}  stranded ${String(r.stranded).padStart(3)}  ${'★'.repeat(r.stars).padEnd(3)} ${r.ms.toFixed(0)}ms`);
  }
  console.log('  cheapest per ★:', bestPerStar.map((r, i) => `${i + 1}★ ${r ? `¥${r.spend} (${r.name})` : '—'}`).join(' · '));
  if (bestPerStar[2]) proofs.push(`  '${s.id}': '${bestPerStar[2].name}',`);
  else console.log('  ⚠ no automatic layout earns 3★ within the cap');
}
console.log('\nReference layouts (scripts/reference.ts):');
console.log(proofs.join('\n'));
