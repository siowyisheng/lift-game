import { floorName, type Tenant } from '../sim/building';
import { hourIndex } from '../sim/demand';
import type { Flight, Lift } from '../sim/entities';
import { FLIGHT_MODELS, LIFT_MODELS } from '../sim/models';
import { TENANTS } from '../sim/tenants';
import { FLOOR_H, floorY } from '../render/world';
import { demandBadge, forecastStrip } from './demand';
import { h, yen } from './dom';
import type { Game } from './game';

/** A small card that floats beside what it describes. */
export interface Card {
  el: HTMLElement;
  /** World point the card sits beside. */
  anchor: () => { x: number; y: number } | null;
  refresh: () => void;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function card(title: HTMLElement | string, ...body: (HTMLElement | null)[]): HTMLElement {
  return h('div', { class: 'card' }, h('div', { class: 'card-head' }, title), ...body);
}

export function liftCard(game: Game, lift: Lift): Card {
  const sim = game.sim;
  const model = LIFT_MODELS[lift.modelId];
  const tools = sim.scenario.tools;
  const status = h('div', { class: 'live-status' });
  const refresh = () => {
    const what = {
      stopped: lift.dir === 0 ? 'Idle' : 'Deciding…',
      moving: `Heading to ${lift.target === null ? '…' : floorName(lift.target)}`,
      opening: 'Doors opening',
      open: 'Boarding',
      closing: 'Doors closing',
    }[lift.state];
    status.innerHTML = `<div><b>${what}</b>${lift.selling ? ' · <span class="warn">being sold</span>' : ''}</div>
      <div>At ${floorName(Math.round(lift.pos))} · ${sim.load(lift)}/${model.capacity} places · ${lift.tripsServed} trips</div>
      <div class="hint">${lift.serviceZone.length} stops · Home ${floorName(sim.homeFloor(lift))}</div>`;
    sell.textContent = lift.selling ? 'Selling…' : `${sim.started ? 'Sell' : 'Remove'} (+${yen(sim.refundFor(lift.id))})`;
    sell.disabled = lift.selling;
  };

  const stratSelect = h('select', { onchange: () => sim.setLiftStrategy(lift.id, stratSelect.value) });
  for (const s of sim.strategies.values()) stratSelect.append(h('option', { value: s.id, selected: s.id === lift.strategyId }, s.name));
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, tip: string) =>
    h('label', { class: 'check', title: tip }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), ` ${label}`);

  const all = () => Array.from({ length: lift.top - lift.bottom + 1 }, (_, i) => lift.bottom + i);
  const sell = h('button', { class: 'danger', onclick: () => game.sell(lift.id) });

  const el = card(
    h('span', {}, h('span', { class: 'swatch', style: `background:${hex(model.color)}` }), `${model.name} Lift #${lift.id}`),
    h('p', { class: 'hint' }, `${floorName(lift.bottom)}–${floorName(lift.top)} · ${model.capacity} places · ${model.maxSpeed} fl/s · drag ▲▼ to resize`),
    status,
    tools.strategies
      ? h('div', { class: 'row' }, h('span', {}, 'Strategy'), stratSelect, h('button', { class: 'secondary small', onclick: () => game.setPanel({ kind: 'strategies', strategyId: lift.strategyId }) }, 'Edit…'))
      : null,
    tools.wheelboundOnly ? toggle('♿ Wheelbound only', lift.wheelboundOnly, (v) => sim.setWheelboundOnly(lift.id, v), 'Only Wheelbound Passengers may board') : null,
    tools.dispatcher ? toggle('🛰 Use the Dispatcher', lift.useDispatcher, (v) => sim.setUseDispatcher(lift.id, v), 'Let the Dispatcher assign this Lift its Calls') : null,
    h(
      'div',
      { class: 'row' },
      h('span', { class: 'hint' }, 'Stops'),
      h('button', { class: 'secondary small', onclick: () => sim.setServiceZone(lift.id, all()) }, 'All'),
      h('button', { class: 'secondary small', onclick: () => sim.setServiceZone(lift.id, [lift.bottom, lift.top]) }, 'Ends only'),
    ),
    sell,
  );
  refresh();
  return {
    el,
    anchor: () => (sim.lift(lift.id) ? { x: lift.x + 1.1, y: floorY(Math.min(lift.top, Math.max(lift.bottom, lift.pos))) + FLOOR_H } : null),
    refresh,
  };
}

export function flightCard(game: Game, flight: Flight): Card {
  const sim = game.sim;
  const model = FLIGHT_MODELS[flight.kind];
  const status = h('div', { class: 'live-status' });
  const sell = h('button', { class: 'danger', onclick: () => game.sell(flight.id) });
  const flip =
    flight.kind === 'escalator'
      ? h('button', { class: 'primary', onclick: () => game.flip(flight.id), title: 'Reverse this Escalator (double-click it, or press F)' }, '⇅ Flip direction')
      : null;
  const refresh = () => {
    const dir = flight.kind === 'escalator' ? (flight.dir === 1 ? '▲ Running up' : '▼ Running down') : 'Both ways';
    status.innerHTML = `<div><b>${dir}</b>${flight.selling ? ' · <span class="warn">being sold</span>' : ''}</div>
      <div>${flight.riders.length} on it · queue ↑${flight.queueUp.length} ↓${flight.queueDown.length} · ${flight.carried} carried</div>`;
    sell.textContent = flight.selling ? 'Selling…' : `${sim.started ? 'Sell' : 'Remove'} (+${yen(sim.refundFor(flight.id))})`;
    sell.disabled = flight.selling;
  };
  const el = card(
    h('span', {}, h('span', { class: 'swatch', style: `background:${hex(model.color)}` }), `${model.name} · ${floorName(flight.floor)}↔${floorName(flight.floor + 1)}`),
    h('p', { class: 'hint' }, model.blurb),
    h('p', { class: 'hint' }, `Effort ${model.effort} per Floor · one person every ${model.interval}s${model.wheelbound ? ' (wheels count double)' : ''}`),
    status,
    flip,
    sell,
  );
  refresh();
  return {
    el,
    anchor: () => (sim.flight(flight.id) ? { x: flight.x + flight.width + 0.2, y: floorY(flight.floor + 1) } : null),
    refresh,
  };
}

export function tenantCard(game: Game, tenant: Tenant): Card {
  const sim = game.sim;
  const info = TENANTS[tenant.kind];
  const profile = sim.demand[tenant.id];
  const live = h('div', {});
  let hour = -1;
  let max = 1;
  for (const d of [...profile.out, ...profile.in]) max = Math.max(max, d.wheelbound + d.flexible);
  const refresh = () => {
    const now = hourIndex(sim.clockMinute);
    if (now === hour) return;
    hour = now;
    live.replaceChildren(
      h('div', { class: 'row' }, h('span', { class: 'hint' }, `Now (${6 + now}:00)`), demandBadge(profile, now, max)),
      forecastStrip(profile, now),
    );
  };
  const el = card(
    h('span', {}, h('span', { class: 'swatch', style: `background:${hex(info.color)}` }), `${info.emoji} ${tenant.name}`),
    h('p', { class: 'hint' }, `${info.name} · ${floorName(tenant.floor)} · ${tenant.width} Cells · ${Math.round(info.wheelbound * 100)}% Wheelbound`),
    h('p', { class: 'hint' }, info.pattern),
    live,
  );
  refresh();
  return {
    el,
    anchor: () => ({ x: tenant.x + tenant.width / 2, y: floorY(tenant.floor) + FLOOR_H }),
    refresh,
  };
}
