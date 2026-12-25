import { floorName } from '../sim/building';
import { DEMAND_HOURS, floorDemand, hourIndex, type DemandCount, type DemandProfile } from '../sim/demand';
import type { Simulation } from '../sim/sim';
import type { Scene } from '../render/scene';
import { FLOOR_H, floorY } from '../render/world';
import { h } from './dom';

export const WHEEL_CSS = '#7b6cf0';
export const FLEX_CSS = '#35b89a';

const total = (c: DemandCount) => c.wheelbound + c.flexible;

/** One stacked bar: Wheelbound then Flexible, scaled against `max`. */
function bar(c: DemandCount, max: number, arrow: string, title: string): HTMLElement {
  const scale = (n: number) => `${max === 0 ? 0 : Math.min(100, (100 * n) / max)}%`;
  return h(
    'div',
    { class: 'dbar', title },
    h('span', { class: 'arrow' }, arrow),
    h(
      'span',
      { class: 'track' },
      h('span', { class: 'seg wheel', style: `width:${scale(c.wheelbound)}` }),
      h('span', { class: 'seg flex', style: `width:${scale(c.flexible)}` }),
    ),
    h('span', { class: 'num' }, String(total(c))),
  );
}

/** Live Traffic Demand: people per hour leaving (↑) and arriving (↓). */
export function demandBadge(profile: DemandProfile, hour: number, max: number): HTMLElement {
  const out = profile.out[hour];
  const inn = profile.in[hour];
  const desc = (c: DemandCount) => `${c.wheelbound} Wheelbound, ${c.flexible} Flexible`;
  return h(
    'div',
    { class: 'demand-badge' },
    bar(out, max, '↑', `Leaving this hour: ${desc(out)}`),
    bar(inn, max, '↓', `Arriving this hour: ${desc(inn)}`),
  );
}

/** The day's Traffic Demand, hour by hour: leaving above the line, arriving below. */
export function forecastStrip(profile: DemandProfile, currentHour: number): HTMLElement {
  let max = 1;
  for (let i = 0; i < DEMAND_HOURS; i++) max = Math.max(max, total(profile.out[i]), total(profile.in[i]));
  const cols = Array.from({ length: DEMAND_HOURS }, (_, i) => {
    const o = profile.out[i];
    const n = profile.in[i];
    const pct = (v: number) => `${(100 * v) / max}%`;
    return h(
      'div',
      { class: `fcol ${i === currentHour ? 'now' : ''}`, title: `${6 + i}:00 · leaving ${total(o)} · arriving ${total(n)}` },
      h('div', { class: 'up' }, h('span', { class: 'seg flex', style: `height:${pct(o.flexible)}` }), h('span', { class: 'seg wheel', style: `height:${pct(o.wheelbound)}` })),
      h('div', { class: 'down' }, h('span', { class: 'seg wheel', style: `height:${pct(n.wheelbound)}` }), h('span', { class: 'seg flex', style: `height:${pct(n.flexible)}` })),
    );
  });
  return h(
    'div',
    { class: 'forecast' },
    h('div', { class: 'fgrid' }, ...cols),
    h('div', { class: 'fticks' }, ...['6', '9', '12', '15', '18', '21'].map((t) => h('span', {}, t))),
    h('div', { class: 'flegend' }, h('span', {}, '▲ leaving'), h('span', {}, '▼ arriving'), h('i', { class: 'sw wheel' }), 'Wheelbound', h('i', { class: 'sw flex' }), 'Flexible'),
  );
}

/** Per-Floor demand badges along the left of the Building, kept in place as the camera moves. */
export class DemandOverlay {
  readonly el = h('div', { id: 'floor-badges' });
  private rows: { floor: number; el: HTMLElement; badge: HTMLElement }[] = [];
  private floors: DemandProfile[] = [];
  private max = 1;
  private hour = -1;
  private cam = -1;
  private sim: Simulation | null = null;

  load(sim: Simulation): void {
    this.sim = sim;
    this.el.replaceChildren();
    this.rows = [];
    this.floors = [];
    this.max = 1;
    for (let f = sim.lowest; f <= sim.highest; f++) {
      const d = floorDemand(sim.building, sim.demand, f);
      this.floors.push(d);
      for (let i = 0; i < DEMAND_HOURS; i++) this.max = Math.max(this.max, total(d.out[i]), total(d.in[i]));
      const badge = h('div', { class: 'badge-slot' });
      const el = h('div', { class: 'floor-row' }, badge, h('b', { class: 'floor-name' }, floorName(f)));
      this.el.append(el);
      this.rows.push({ floor: f, el, badge });
    }
    this.hour = -1;
    this.cam = -1;
  }

  update(scene: Scene): void {
    const sim = this.sim;
    if (!sim) return;
    const hour = hourIndex(sim.clockMinute);
    if (hour !== this.hour) {
      this.hour = hour;
      this.rows.forEach((r, i) => r.badge.replaceChildren(demandBadge(this.floors[i], hour, this.max)));
    }
    if (scene.cameraVersion === this.cam) return;
    this.cam = scene.cameraVersion;
    const px = FLOOR_H * scene.scale;
    this.el.classList.toggle('compact', px < 46);
    this.el.classList.toggle('hidden', px < 14);
    for (const r of this.rows) {
      const p = scene.project(-0.4, floorY(r.floor) + FLOOR_H / 2);
      r.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    }
  }
}
