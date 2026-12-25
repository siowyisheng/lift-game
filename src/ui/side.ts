import { floorName } from '../sim/building';
import { LIFT_MODELS } from '../sim/models';
import type { DispatchPolicy } from '../sim/sim';
import { DEFAULT_STRATEGY, SWEEP_MODES, describeHome, type HomeFloorSetting, type Strategy } from '../sim/strategy';
import { h } from './dom';
import type { Game } from './game';

// ─────────────────────────────── strategies ───────────────────────────────

let strategyCounter = 1;

export function strategiesPanel(game: Game, selectedId: string): HTMLElement {
  const sim = game.sim;
  const strategy = sim.strategies.get(selectedId) ?? sim.strategies.get(DEFAULT_STRATEGY.id)!;
  const edit = (patch: Partial<Strategy>) => {
    Object.assign(strategy, patch);
    game.saveStrategy(strategy);
  };
  const users = (id: string) => sim.lifts.filter((l) => l.strategyId === id).length;

  const list = h(
    'div',
    { class: 'strategy-list' },
    ...[...sim.strategies.values()].map((s) =>
      h(
        'button',
        { class: `strategy-item ${s.id === strategy.id ? 'selected' : ''}`, onclick: () => game.setPanel({ kind: 'strategies', strategyId: s.id }) },
        h('b', {}, s.name),
        h('small', {}, `${SWEEP_MODES.find((m) => m.id === s.sweep)!.name} · home ${describeHome(s.home)} · ${users(s.id)} lift${users(s.id) === 1 ? '' : 's'}`),
      ),
    ),
  );

  const create = (base: Strategy) => {
    const id = `s${Date.now().toString(36)}${strategyCounter++}`;
    const s: Strategy = { ...structuredClone(base), id, name: base.id === DEFAULT_STRATEGY.id ? `My Strategy ${sim.strategies.size}` : `${base.name} copy` };
    game.saveStrategy(s);
    game.setPanel({ kind: 'strategies', strategyId: id });
  };

  const isDefault = strategy.id === DEFAULT_STRATEGY.id;
  const name = h('input', {
    type: 'text',
    value: strategy.name,
    disabled: isDefault,
    oninput: () => edit({ name: name.value || 'Untitled' }),
  });

  const sweep = h(
    'div',
    { class: 'radio-cards' },
    ...SWEEP_MODES.map((m) =>
      h(
        'label',
        { class: `radio-card ${strategy.sweep === m.id ? 'selected' : ''}` },
        h('input', { type: 'radio', name: 'sweep', checked: strategy.sweep === m.id, disabled: isDefault, onchange: () => { edit({ sweep: m.id }); game.setPanel({ kind: 'strategies', strategyId: strategy.id }); } }),
        h('b', {}, m.name),
        h('small', {}, m.blurb),
      ),
    ),
  );

  const homeKind = h('select', { disabled: isDefault });
  for (const [k, label] of [['lobby', 'Lobby (or bottom of zone)'], ['middle', 'Middle of zone'], ['stay', 'Stay where it stopped'], ['floor', 'A specific floor…']] as const) {
    homeKind.append(h('option', { value: k, selected: strategy.home.kind === k }, label));
  }
  const homeFloor = h('input', {
    type: 'number',
    min: String(sim.lowest),
    max: String(sim.highest),
    value: String(strategy.home.kind === 'floor' ? strategy.home.floor : 0),
    disabled: isDefault || strategy.home.kind !== 'floor',
  });
  const setHome = () => {
    const kind = homeKind.value as HomeFloorSetting['kind'];
    homeFloor.disabled = kind !== 'floor';
    const home: HomeFloorSetting = kind === 'floor' ? { kind, floor: Math.max(sim.lowest, Math.min(sim.highest, Number(homeFloor.value) || 0)) } : { kind };
    edit({ home });
  };
  homeKind.onchange = setHome;
  homeFloor.oninput = setHome;

  const slider = (label: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onchange: (v: number) => void) => {
    const out = h('em', {}, fmt(value));
    const input = h('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      disabled: isDefault,
      oninput: () => {
        out.textContent = fmt(Number(input.value));
        onchange(Number(input.value));
      },
    });
    return h('label', { class: 'slider' }, h('span', {}, label), input, out);
  };

  return h(
    'div',
    { class: 'panel-body' },
    h('h2', {}, 'Strategy Library'),
    h('p', { class: 'hint' }, 'A Strategy is a reusable rulebook. Give the same one to many Lifts, and edits apply to all of them live.'),
    list,
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'secondary', onclick: () => create(DEFAULT_STRATEGY) }, '+ New'),
      h('button', { class: 'secondary', onclick: () => create(strategy) }, 'Duplicate'),
      h(
        'button',
        {
          class: 'secondary',
          disabled: isDefault,
          onclick: () => {
            game.deleteStrategy(strategy.id);
            game.setPanel({ kind: 'strategies', strategyId: DEFAULT_STRATEGY.id });
          },
        },
        'Delete',
      ),
    ),
    isDefault ? h('p', { class: 'hint warn' }, 'The Classic Collective is read-only. Duplicate it to make your own!') : null,
    h('h3', {}, 'Name'),
    name,
    h('h3', {}, 'Sweep Mode'),
    sweep,
    h('h3', {}, 'Home Floor'),
    h('div', { class: 'row' }, homeKind, homeFloor),
    h('h3', {}, 'Tuning'),
    slider('Full Threshold', 0.3, 1, 0.05, strategy.fullThreshold, (v) => `${Math.round(v * 100)}%`, (v) => edit({ fullThreshold: v })),
    h('p', { class: 'hint' }, 'At this load the Lift stops answering Calls and just drops people off.'),
    slider('Door Dwell', 0.3, 5, 0.1, strategy.doorDwell, (v) => `${v.toFixed(1)}s`, (v) => edit({ doorDwell: v })),
    h('p', { class: 'hint' }, 'How long doors wait for stragglers after the last person boards.'),
  );
}

// ─────────────────────────────── dispatcher ───────────────────────────────

const POLICIES: { id: DispatchPolicy; name: string; blurb: string }[] = [
  { id: 'nearest', name: 'Nearest Lift', blurb: 'Send whichever Lift is physically closest. Simple, but ignores how busy it is.' },
  { id: 'leastLoaded', name: 'Least Loaded', blurb: 'Spread the work: prefer Lifts with fewer riders and fewer assigned Calls.' },
  { id: 'eta', name: 'Best Estimated Arrival', blurb: 'Predict which Lift can actually get there first, counting its other stops.' },
  { id: 'zoned', name: 'Zoned', blurb: 'Split floors into bands, one band per Lift, so Lifts stay spread out.' },
];

export function dispatcherPanel(game: Game): HTMLElement {
  const sim = game.sim;
  return h(
    'div',
    { class: 'panel-body' },
    h('h2', {}, 'Dispatcher'),
    h('p', { class: 'hint' }, 'The Dispatcher hands each Call to exactly one Lift, so Lifts stop racing each other.'),
    h('h3', {}, 'Dispatch Policy'),
    h(
      'div',
      { class: 'radio-cards' },
      ...POLICIES.map((p) =>
        h(
          'label',
          { class: `radio-card ${sim.dispatcher.policy === p.id ? 'selected' : ''}` },
          h('input', { type: 'radio', name: 'policy', checked: sim.dispatcher.policy === p.id, onchange: () => { sim.dispatcher.policy = p.id; game.setPanel({ kind: 'dispatcher' }); } }),
          h('b', {}, p.name),
          h('small', {}, p.blurb),
        ),
      ),
    ),
    h('h3', {}, 'Lifts'),
    sim.lifts.length === 0 ? h('p', { class: 'hint' }, 'No Lifts yet.') : null,
    ...sim.lifts.map((l) =>
      h(
        'label',
        { class: 'check' },
        h('input', { type: 'checkbox', checked: l.useDispatcher, onchange: (e: Event) => sim.setUseDispatcher(l.id, (e.target as HTMLInputElement).checked) }),
        ` Lift #${l.id} (${LIFT_MODELS[l.modelId].name}, ${floorName(l.bottom)}–${floorName(l.top)})`,
      ),
    ),
  );
}
