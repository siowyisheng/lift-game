import type { Lift } from '../sim/entities';
import { LIFT_MODELS, REFUND_RATE, shaftCost, type LiftModelId } from '../sim/models';
import type { DispatchPolicy } from '../sim/sim';
import { DEFAULT_STRATEGY, SWEEP_MODES, describeHome, type HomeFloorSetting, type Strategy } from '../sim/strategy';
import { TENANTS } from '../sim/tenants';
import { h, yen } from './dom';
import type { Game } from './game';

type Live = HTMLElement & { live?: () => void };

/** Mark `el` to be refreshed a few times a second while its panel is open. */
function live<T extends HTMLElement>(el: T, fn: (el: T) => void): T {
  el.dataset.live = '';
  (el as Live).live = () => fn(el);
  fn(el);
  return el;
}

const floorName = (f: number) => (f === 0 ? 'G (Lobby)' : `Floor ${f}`);

function statBar(label: string, value: number, max: number, text: string): HTMLElement {
  return h(
    'div',
    { class: 'statbar' },
    h('span', {}, label),
    h('div', { class: 'bar' }, h('div', { class: 'fill', style: `width:${Math.min(100, (100 * value) / max)}%` })),
    h('em', {}, text),
  );
}

// ───────────────────────────────── build ──────────────────────────────────

/** Free span of Floors in `slot` around `floor`. */
function freeRange(game: Game, slot: number, floor: number): [number, number] {
  let lo = 0;
  let hi = game.sim.floors - 1;
  for (const l of game.sim.lifts) {
    if (l.slot !== slot) continue;
    if (l.top < floor) lo = Math.max(lo, l.top + 1);
    if (l.bottom > floor) hi = Math.min(hi, l.bottom - 1);
  }
  return [lo, hi];
}

export function buildPanel(game: Game, slot: number, floor: number): HTMLElement {
  const sim = game.sim;
  const [lo, hi] = freeRange(game, slot, floor);
  let model: LiftModelId = sim.scenario.models[0];
  let bottom = lo;
  let top = hi;
  let strategyId = DEFAULT_STRATEGY.id;

  const cost = h('div', { class: 'cost' });
  const error = h('div', { class: 'error' });
  const buildBtn = h('button', { class: 'primary big' }, 'Build Lift');
  const update = () => {
    const c = shaftCost(LIFT_MODELS[model], bottom, top);
    const err = sim.canBuild(slot, model, bottom, top);
    cost.textContent = `${yen(c)}  ·  budget ${yen(sim.budget)}`;
    error.textContent = err ?? '';
    buildBtn.disabled = err !== null;
    game.sceneState.ghost = { slot, bottom, top, valid: err === null };
  };

  const floorSelect = (value: number, onchange: (v: number) => void) => {
    const sel = h('select', { onchange: () => onchange(Number(sel.value)) });
    for (let f = lo; f <= hi; f++) sel.append(h('option', { value: String(f), selected: f === value }, floorName(f)));
    return sel;
  };

  const cards = h('div', { class: 'cards' });
  const drawCards = () => {
    cards.replaceChildren(
      ...sim.scenario.models.map((id) => {
        const m = LIFT_MODELS[id];
        return h(
          'button',
          {
            class: `card ${id === model ? 'selected' : ''}`,
            style: `--accent:#${m.color.toString(16).padStart(6, '0')}`,
            onclick: () => {
              model = id;
              drawCards();
              update();
            },
          },
          h('div', { class: 'card-title' }, m.name),
          h('div', { class: 'card-blurb' }, m.blurb),
          statBar('Capacity', m.capacity, 16, `${m.capacity}`),
          statBar('Top speed', m.maxSpeed, 5, `${m.maxSpeed} fl/s`),
          statBar('Accel', m.acceleration, 2.6, `${m.acceleration}`),
          statBar('Doors', 2 - m.doorTime, 1.5, `${m.doorTime}s`),
          h('div', { class: 'card-cost' }, `${yen(m.baseCost)} + ${yen(m.costPerFloor)}/floor`),
        );
      }),
    );
  };
  drawCards();

  const stratSelect = h('select', { onchange: () => (strategyId = stratSelect.value) });
  for (const s of sim.strategies.values()) stratSelect.append(h('option', { value: s.id }, s.name));

  buildBtn.onclick = () => {
    const lift = sim.build(slot, model, bottom, top, strategyId);
    game.toast(`Built ${LIFT_MODELS[model].name} Lift #${lift.id}!`);
    game.setPanel({ kind: 'lift', liftId: lift.id });
  };

  const panel = h(
    'div',
    { class: 'panel-body' },
    h('h2', {}, `New Shaft · Slot ${slot + 1}`),
    h('p', { class: 'hint' }, 'Pick a Lift Model and how far the Shaft reaches. Taller Shafts cost more.'),
    cards,
    h(
      'div',
      { class: 'row' },
      h('label', {}, 'From ', floorSelect(bottom, (v) => { bottom = v; update(); })),
      h('label', {}, 'To ', floorSelect(top, (v) => { top = v; update(); })),
    ),
    h('label', { class: 'row' }, 'Strategy ', stratSelect),
    cost,
    error,
    buildBtn,
  );
  update();
  return panel;
}

// ───────────────────────────────── lift ───────────────────────────────────

export function liftPanel(game: Game, lift: Lift): HTMLElement {
  const sim = game.sim;
  const model = LIFT_MODELS[lift.modelId];

  const status = live(h('div', { class: 'live-status' }), (status) => {
    const what = {
      stopped: lift.dir === 0 ? 'Idle' : 'Deciding…',
      moving: `Heading to ${lift.target === null ? '…' : floorName(lift.target)}`,
      opening: 'Doors opening',
      open: 'Boarding',
      closing: 'Doors closing',
    }[lift.state];
    status.innerHTML = `
      <div><b>${what}</b>${lift.selling ? ' · <span class="warn">being sold</span>' : ''}</div>
      <div>At ${floorName(Math.round(lift.pos))} · ${lift.passengerIds.length}/${model.capacity} aboard · speed ${Math.abs(lift.vel).toFixed(1)} fl/s</div>
      <div>Trips served ${lift.tripsServed} · Home ${floorName(sim.homeFloor(lift))}</div>`;
  });

  const stratSelect = h('select', {
    onchange: () => {
      sim.setLiftStrategy(lift.id, stratSelect.value);
    },
  });
  for (const s of sim.strategies.values()) stratSelect.append(h('option', { value: s.id, selected: s.id === lift.strategyId }, s.name));

  const zone = h('div', { class: 'zone' });
  const drawZone = () => {
    zone.replaceChildren();
    for (let f = lift.top; f >= lift.bottom; f--) {
      const on = lift.serviceZone.includes(f);
      zone.append(
        h(
          'button',
          {
            class: `floor-toggle ${on ? 'on' : ''}`,
            title: `${floorName(f)} · ${TENANTS[sim.scenario.tenants[f]].name}`,
            onclick: () => {
              const next = on ? lift.serviceZone.filter((x) => x !== f) : [...lift.serviceZone, f];
              if (next.length < 2) {
                game.toast('A Lift needs at least two stops.');
                return;
              }
              sim.setServiceZone(lift.id, next);
              drawZone();
            },
          },
          h('span', { class: 'fnum' }, f === 0 ? 'G' : String(f)),
          h('span', { class: `tenant t-${sim.scenario.tenants[f]}` }, TENANTS[sim.scenario.tenants[f]].name),
        ),
      );
    }
  };
  drawZone();
  const allFloors = () => Array.from({ length: lift.top - lift.bottom + 1 }, (_, i) => lift.bottom + i);

  const dispatch = sim.scenario.dispatcher
    ? h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: lift.useDispatcher,
          onchange: (e: Event) => sim.setUseDispatcher(lift.id, (e.target as HTMLInputElement).checked),
        }),
        ' Controlled by the Dispatcher',
      )
    : null;

  const refund = Math.round(lift.cost * REFUND_RATE);
  return h(
    'div',
    { class: 'panel-body' },
    h('h2', {}, h('span', { class: 'swatch', style: `background:#${model.color.toString(16)}` }), `Lift #${lift.id} · ${model.name}`),
    h('p', { class: 'hint' }, `Shaft from ${floorName(lift.bottom)} to ${floorName(lift.top)}`),
    status,
    h('h3', {}, 'Strategy'),
    h(
      'div',
      { class: 'row' },
      stratSelect,
      h('button', { class: 'secondary', onclick: () => game.setPanel({ kind: 'strategies', strategyId: lift.strategyId }) }, 'Edit…'),
    ),
    dispatch && lift.useDispatcher ? h('p', { class: 'hint' }, 'While dispatched, the Dispatcher picks Calls; Sweep Mode is ignored.') : null,
    dispatch,
    h('h3', {}, 'Service Zone'),
    h('p', { class: 'hint' }, 'Tap floors to choose where this Lift stops.'),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'secondary', onclick: () => { sim.setServiceZone(lift.id, allFloors()); drawZone(); } }, 'All floors'),
      h('button', { class: 'secondary', onclick: () => { sim.setServiceZone(lift.id, [lift.bottom, lift.top]); drawZone(); } }, 'Ends only'),
    ),
    zone,
    h(
      'button',
      {
        class: 'danger',
        disabled: lift.selling,
        onclick: () => {
          sim.sell(lift.id);
          game.toast(`Lift #${lift.id} will be sold once it's empty (+${yen(refund)}).`);
          game.setPanel({ kind: 'lift', liftId: lift.id });
        },
      },
      lift.selling ? 'Selling…' : `Sell for ${yen(refund)}`,
    ),
  );
}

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
  for (const [k, label] of [['lobby', 'Lobby (bottom of zone)'], ['middle', 'Middle of zone'], ['stay', 'Stay where it stopped'], ['floor', 'A specific floor…']] as const) {
    homeKind.append(h('option', { value: k, selected: strategy.home.kind === k }, label));
  }
  const homeFloor = h('input', {
    type: 'number',
    min: '0',
    max: String(sim.floors - 1),
    value: String(strategy.home.kind === 'floor' ? strategy.home.floor : 0),
    disabled: isDefault || strategy.home.kind !== 'floor',
  });
  const setHome = () => {
    const kind = homeKind.value as HomeFloorSetting['kind'];
    homeFloor.disabled = kind !== 'floor';
    const home: HomeFloorSetting = kind === 'floor' ? { kind, floor: Math.max(0, Math.min(sim.floors - 1, Number(homeFloor.value) || 0)) } : { kind };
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
    h('h3', {}, 'Rush Hour'),
    h(
      'label',
      { class: 'check' },
      h('input', {
        type: 'checkbox',
        checked: sim.dispatcher.morningLobbyParking,
        onchange: (e: Event) => (sim.dispatcher.morningLobbyParking = (e.target as HTMLInputElement).checked),
      }),
      ' Morning Lobby parking (07:30–10:00): idle dispatched Lifts wait at the bottom of their zone',
    ),
    h('h3', {}, 'Lifts'),
    sim.lifts.length === 0 ? h('p', { class: 'hint' }, 'No Lifts yet.') : null,
    ...sim.lifts.map((l) =>
      h(
        'label',
        { class: 'check' },
        h('input', { type: 'checkbox', checked: l.useDispatcher, onchange: (e: Event) => sim.setUseDispatcher(l.id, (e.target as HTMLInputElement).checked) }),
        ` Lift #${l.id} (${LIFT_MODELS[l.modelId].name}, ${l.bottom === 0 ? 'G' : l.bottom}–${l.top})`,
      ),
    ),
  );
}
