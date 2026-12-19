import { SCENARIOS, type Scenario } from '../sim/scenarios';
import type { SimResult, Simulation } from '../sim/sim';
import { h, html, stars } from './dom';
import type { Game } from './game';
import { audio } from '../audio/engine';
import { hakoChan } from './mascot';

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
  }, 32);
  return {
    /** Show the whole line; returns false if it was already complete. */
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
  const cards = SCENARIOS.map((s, i) => {
    const unlocked = game.isUnlocked(i);
    const earned = game.save.stars[s.id] ?? 0;
    return h(
      'button',
      { class: `scenario-card ${unlocked ? '' : 'locked'}`, disabled: !unlocked, onclick: () => pick(i) },
      h('div', { class: 'num' }, String(s.number)),
      h('div', { class: 'info' }, h('b', {}, s.title), h('small', {}, unlocked ? s.subtitle : 'Earn ★ on the previous building to unlock')),
      h('div', { class: 'earned' }, unlocked ? stars(earned) : '🔒'),
    );
  });
  return h(
    'div',
    { class: 'screen title-screen' },
    h(
      'div',
      { class: 'title-card' },
      h('div', { class: 'title-hero' }, html(hakoChan('cheer', 150)), h('div', {}, h('h1', {}, 'Going Up!'), h('p', { class: 'tagline' }, 'A cosy lift-logic puzzle. Get everyone where they\'re going!'))),
      h('div', { class: 'scenario-list' }, ...cards),
      h(
        'p',
        { class: 'help' },
        'Click Shaft Slots to build Lifts · Click a Lift to tune its Strategy and Service Zone · ',
        h('kbd', {}, 'Space'),
        ' pause · ',
        h('kbd', {}, '1'),
        '–',
        h('kbd', {}, '4'),
        ' speed · scroll or drag to look around',
      ),
    ),
  );
}

export function introScreen(scenario: Scenario, done: () => void): HTMLElement {
  const t = scenario.targets;
  const lines = [
    ...scenario.intro,
    `To earn ★★★ today: average wait ≤ ${t.wait[2]}s and no more than ${t.stairs[2]}% taking the stairs. ★ needs ≤ ${t.wait[0]}s and ≤ ${t.stairs[0]}%.`,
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
      html(hakoChan(i === 0 ? 'wave' : 'wave', 140)),
      h(
        'div',
        { class: 'speech' },
        h('div', { class: 'speaker' }, `Hako-chan · Scenario ${scenario.number}: ${scenario.title}`),
        text,
        h('div', { class: 'speech-actions' }, pager, h('button', { class: 'secondary', onclick: done }, 'Skip'), next),
      ),
    ),
  );
}

const QUIPS = [
  'Ah… lots of people took the stairs today. Let\'s rethink the plan together!',
  'We did it! Everyone mostly got where they needed to go.',
  'Sugoi! The tenants are really happy with the service!',
  'PERFECT! Not a single grumpy face, well, almost! You\'re a lift genius! ✨',
];

export function resultsScreen(
  sim: Simulation,
  r: SimResult,
  actions: { retry: () => void; fresh: () => void; next?: () => void; menu: () => void },
): HTMLElement {
  const t = sim.scenario.targets;
  return h(
    'div',
    { class: 'screen dialog-screen' },
    h(
      'div',
      { class: 'dialog results' },
      html(hakoChan(r.stars >= 2 ? 'cheer' : r.stars === 1 ? 'wave' : 'worried', 140)),
      h(
        'div',
        { class: 'speech' },
        h('div', { class: 'speaker' }, `End of day · ${sim.scenario.title}`),
        h('div', { class: 'big-stars' }, ...[0, 1, 2].map((k) => h('span', { class: k < r.stars ? 'on' : '', style: `animation-delay:${k * 0.25}s` }, '★'))),
        h('p', { class: 'speech-text' }, QUIPS[r.stars]),
        h(
          'table',
          { class: 'result-table' },
          row('Average wait', `${r.averageWait.toFixed(1)}s`, `★ ≤${t.wait[0]} · ★★ ≤${t.wait[1]} · ★★★ ≤${t.wait[2]}`),
          row('Stair walkers', `${r.stairPercent.toFixed(1)}% (${r.stairWalkers})`, `★ ≤${t.stairs[0]}% · ★★ ≤${t.stairs[1]}% · ★★★ ≤${t.stairs[2]}%`),
          row('Longest wait', `${r.longestWait.toFixed(0)}s`, ''),
          row('Delivered', `${r.delivered} of ${r.spawned}`, ''),
        ),
        h(
          'div',
          { class: 'speech-actions' },
          h('button', { class: 'secondary', onclick: actions.menu }, 'Menu'),
          h('button', { class: 'secondary', onclick: actions.fresh }, 'Start fresh'),
          h('button', { class: actions.next ? 'secondary' : 'primary', onclick: actions.retry, title: 'Replay the day with the same Lifts and Strategies' }, '↺ Replay with this layout'),
          actions.next ? h('button', { class: 'primary', onclick: actions.next }, 'Next building ›') : null,
        ),
      ),
    ),
  );
}

function row(label: string, value: string, note: string): HTMLElement {
  return h('tr', {}, h('th', {}, label), h('td', {}, value), h('td', { class: 'note' }, note));
}
