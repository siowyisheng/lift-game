import { audio } from '../audio/engine';
import { PATIENCE } from '../sim/effort';
import type { SavedLayout } from '../sim/layout';
import { SCENARIOS, type Scenario } from '../sim/scenarios';
import type { SimResult } from '../sim/sim';
import { h, html, stars, yen } from './dom';
import type { Game } from './game';
import { hakoChan } from './mascot';
import type { BestRun, ScenarioRecord } from './storage';

/** Reveal `line` a few letters at a time while Hako-chan babbles. */
function typewriter(el: HTMLElement, line: string): { finish: () => boolean } {
  let shown = 0;
  el.textContent = '';
  const timer = window.setInterval(() => {
    if (!el.isConnected) return window.clearInterval(timer);
    shown = Math.min(line.length, shown + 2);
    el.textContent = line.slice(0, shown);
    const ch = line.charCodeAt(shown - 1);
    if (shown % 4 === 2 && /[a-z0-9]/i.test(line[shown - 1] ?? '')) audio.synth?.babble(ch);
    if (shown >= line.length) window.clearInterval(timer);
  }, 28);
  return {
    finish: () => {
      if (shown >= line.length) return false;
      shown = line.length;
      el.textContent = line;
      window.clearInterval(timer);
      return true;
    },
  };
}

export function titleScreen(game: Game, pick: (index: number) => void): HTMLElement {
  const card = (s: Scenario) => {
    const i = SCENARIOS.indexOf(s);
    const unlocked = game.isUnlocked(i);
    const rec = game.record(s.id);
    const cheapest = [...rec.cheapest].reverse().find((r) => r !== null);
    return h(
      'button',
      { class: `scenario-card ${unlocked ? '' : 'locked'} ${s.tutorial ? 'tutorial' : ''}`, disabled: !unlocked, onclick: () => pick(i) },
      h('div', { class: 'num' }, s.label),
      h('div', { class: 'info' }, h('b', {}, s.title), h('small', {}, unlocked ? s.subtitle : 'Pass the previous building to unlock')),
      h('div', { class: 'earned' }, unlocked ? stars(rec.stars) : '🔒', cheapest ? h('small', {}, `best ${yen(cheapest.spend)}`) : null),
    );
  };
  return h(
    'div',
    { class: 'screen title-screen' },
    h(
      'div',
      { class: 'title-card' },
      h(
        'div',
        { class: 'title-hero' },
        html(hakoChan('cheer', 140)),
        h('div', {}, h('h1', {}, 'Going Up!'), h('p', { class: 'tagline' }, 'Lifts, stairs, escalators and ramps. Get everyone where they\'re going, wheels and all!')),
      ),
      h('h3', {}, 'Tutorials'),
      h('div', { class: 'scenario-list tutorials' }, ...SCENARIOS.filter((s) => s.tutorial).map(card)),
      h('h3', {}, 'Buildings'),
      h('div', { class: 'scenario-list' }, ...SCENARIOS.filter((s) => !s.tutorial).map(card)),
      h(
        'p',
        { class: 'help' },
        'Pick a tool, then click and drag up the Building to build · Click lamps beside a Lift to choose its stops · ',
        h('kbd', {}, 'Space'), ' pause · ', h('kbd', {}, '1'), '–', h('kbd', {}, '4'), ' speed · ', h('kbd', {}, 'Ctrl+Z'), ' undo · scroll to zoom, drag to pan',
      ),
    ),
  );
}

function bestButtons(rec: ScenarioRecord, load: (l: SavedLayout) => void): HTMLElement | null {
  const runs: [string, BestRun][] = [];
  rec.cheapest.forEach((r, i) => r && runs.push([`Cheapest ${'★'.repeat(i + 1)} · ${yen(r.spend)}`, r]));
  if (rec.fastest) runs.push([`Quickest ★★★ · ${rec.fastest.wait.toFixed(1)}s wait`, rec.fastest]);
  if (runs.length === 0) return null;
  return h('div', { class: 'bests' }, h('small', {}, 'Load a personal best:'), ...runs.map(([label, r]) => h('button', { class: 'secondary small', onclick: () => load(r.layout) }, label)));
}

export function introScreen(game: Game, scenario: Scenario, done: (layout?: SavedLayout) => void): HTMLElement {
  const t = scenario.stars;
  const lines = [
    ...scenario.intro,
    `Stars depend only on average Frustration: ★ ≤ ${t[0]}, ★★ ≤ ${t[1]}, ★★★ ≤ ${t[2]}. Waiting more than ${PATIENCE}s in a Journey, and long climbs, both add Frustration.`,
    `The Budget Cap is ${yen(scenario.budgetCap)}. You may build past it to experiment, but a layout over the Cap can't pass. Can you also find the cheapest way to each Star?`,
  ];
  let i = 0;
  const text = h('p', { class: 'speech-text' });
  const next = h('button', { class: 'primary' });
  const pager = h('div', { class: 'pager' });
  let typing = { finish: () => false };
  const show = () => {
    typing = typewriter(text, lines[i]);
    next.textContent = i === lines.length - 1 ? "Let's go! ▶" : 'Next ›';
    pager.textContent = `${i + 1} / ${lines.length}`;
  };
  next.onclick = () => {
    if (typing.finish()) return;
    if (i < lines.length - 1) {
      i++;
      show();
    } else done();
  };
  show();
  return h(
    'div',
    { class: 'screen dialog-screen' },
    h(
      'div',
      { class: 'dialog' },
      html(hakoChan('wave', 130)),
      h(
        'div',
        { class: 'speech' },
        h('div', { class: 'speaker' }, `Hako-chan · ${scenario.tutorial ? 'Tutorial' : 'Building'} ${scenario.label}: ${scenario.title}`),
        text,
        bestButtons(game.record(scenario.id), (l) => done(l)),
        h('div', { class: 'speech-actions' }, pager, h('button', { class: 'secondary', onclick: () => done() }, 'Skip'), next),
      ),
    ),
  );
}

const QUIPS = [
  "Hmm… that was a rough day. Let's rethink the plan together!",
  'We did it! Most people got where they needed to go.',
  'Sugoi! The tenants are really happy with the service!',
  "PERFECT! Hardly a grumpy face in the building. You're a genius! ✨",
];

export function resultsScreen(
  game: Game,
  r: SimResult,
  rec: ScenarioRecord,
  fresh: { cheapest: number[]; fastest: boolean },
  actions: { retry: () => void; fresh: () => void; load: (l: SavedLayout) => void; next?: () => void; menu: () => void },
): HTMLElement {
  const scenario = game.sim.scenario;
  const t = scenario.stars;
  const quip = r.overBudget
    ? `Oh no, we went ${yen(r.spend - r.budgetCap)} over the Budget Cap! That would have been ${stars(r.serviceStars)}, but over-budget layouts can't pass.`
    : QUIPS[r.stars];
  const bestRows = [0, 1, 2].map((i) => {
    const b = rec.cheapest[i];
    return row(
      `Cheapest ${'★'.repeat(i + 1)}`,
      b ? `${yen(b.spend)}${fresh.cheapest.includes(i + 1) ? ' 🎉 new!' : ''}` : '—',
      b ? `Frustration ${b.frustration.toFixed(1)}` : 'not yet earned',
    );
  });
  return h(
    'div',
    { class: 'screen dialog-screen' },
    h(
      'div',
      { class: 'dialog results' },
      html(hakoChan(r.stars >= 2 ? 'cheer' : r.stars === 1 ? 'wave' : 'worried', 130)),
      h(
        'div',
        { class: 'speech' },
        h('div', { class: 'speaker' }, `End of day · ${scenario.title}`),
        h(
          'div',
          { class: 'big-stars' },
          ...[0, 1, 2].map((k) => h('span', { class: k < r.stars ? 'on' : '', style: `animation-delay:${k * 0.25}s` }, '★')),
          r.overBudget ? h('span', { class: 'stamp' }, 'OVER BUDGET') : null,
        ),
        h('p', { class: 'speech-text' }, quip),
        h(
          'table',
          { class: 'result-table' },
          row('Avg Frustration', r.averageFrustration.toFixed(1), `★ ≤${t[0]} · ★★ ≤${t[1]} · ★★★ ≤${t[2]}`),
          row('Spend', yen(r.spend), `${r.overBudget ? 'over' : 'within'} the ${yen(r.budgetCap)} cap`),
          row('Avg wait', `${r.averageWait.toFixed(1)}s`, `longest ${r.longestWait.toFixed(0)}s`),
          row('Journeys', `${r.finished} done`, r.stranded > 0 ? `${r.stranded} Stranded (counted at max Frustration)` : 'nobody Stranded'),
          h('tr', { class: 'divider' }, h('td', { colSpan: 3 }, 'Your personal bests')),
          ...bestRows,
          row('Quickest ★★★', rec.fastest ? `${rec.fastest.wait.toFixed(1)}s avg wait${fresh.fastest ? ' 🎉 new!' : ''}` : '—', rec.fastest ? yen(rec.fastest.spend) : ''),
        ),
        bestButtons(rec, actions.load),
        h(
          'div',
          { class: 'speech-actions' },
          h('button', { class: 'secondary', onclick: actions.menu }, 'Menu'),
          h('button', { class: 'secondary', onclick: actions.fresh }, 'Start fresh'),
          h('button', { class: actions.next ? 'secondary' : 'primary', onclick: actions.retry, title: 'Replay the day with this layout' }, '↺ Replay with this layout'),
          actions.next ? h('button', { class: 'primary', onclick: actions.next }, 'Next ›') : null,
        ),
      ),
    ),
  );
}

function row(label: string, value: string, note: string): HTMLElement {
  return h('tr', {}, h('th', {}, label), h('td', {}, value), h('td', { class: 'note' }, note));
}
