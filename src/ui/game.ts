import { AudioDirector } from '../audio/director';
import { audio } from '../audio/engine';
import { Scene, type SceneState } from '../render/scene';
import { CAR_W, FLOOR_H, RAIL_X, floorY } from '../render/world';
import { floorName, type Tenant } from '../sim/building';
import { applyLayout, captureLayout, type SavedLayout } from '../sim/layout';
import { FLIGHT_MODELS, LIFT_MODELS, liftCost, type FlightKind, type LiftModelId } from '../sim/models';
import { SCENARIOS, type Scenario } from '../sim/scenarios';
import { Simulation, type SimEvent } from '../sim/sim';
import type { Strategy } from '../sim/strategy';
import { DAY_LENGTH, GAME_SECONDS_PER_REAL_SECOND, TICK, formatClock } from '../sim/time';
import { flightCard, liftCard, tenantCard, type Card } from './cards';
import { DemandOverlay } from './demand';
import { h, stars, yen } from './dom';
import { introScreen, resultsScreen, titleScreen } from './screens';
import { dispatcherPanel, strategiesPanel } from './side';
import { emptyRecord, loadSave, recordRun, writeSave, type SaveData } from './storage';

export type Tool = { kind: 'select' } | { kind: 'lift'; model: LiftModelId } | { kind: 'flight'; flight: FlightKind };

export type Selection = { kind: 'lift' | 'flight'; id: number } | { kind: 'tenant'; id: number } | null;

export type PanelState = { kind: 'none' } | { kind: 'strategies'; strategyId: string } | { kind: 'dispatcher' };

type Drag =
  | { kind: 'pan'; x: number; y: number; moved: boolean; downX: number; downY: number }
  | { kind: 'lift'; model: LiftModelId; x: number; start: number; end: number }
  | { kind: 'flight'; flight: FlightKind; x: number; start: number; end: number }
  | { kind: 'paint'; liftId: number; on: boolean; touched: Set<number> }
  | { kind: 'resize'; liftId: number; end: 'top' | 'bottom'; floor: number };

interface Hit {
  x: number;
  y: number;
  /** Cell column and Floor under the pointer (may be outside the Building). */
  cell: number;
  floor: number;
  inside: boolean;
  lamp: { liftId: number; floor: number } | null;
  handle: { liftId: number; end: 'top' | 'bottom' } | null;
  transportId: number | null;
  tenant: Tenant | null;
}

const SPEEDS = [1, 2, 4, 8];
const MAX_TICKS_PER_FRAME = 400;
const UNSET = -9999;

/** Owns the Simulation, the Scene and all the DOM around them. */
export class Game {
  scene!: Scene;
  sim!: Simulation;
  save: SaveData = loadSave();
  tool: Tool = { kind: 'select' };
  selection: Selection = null;
  panel: PanelState = { kind: 'none' };
  paused = true;
  speed = 1;
  readonly director = new AudioDirector(audio);
  private sceneState: SceneState = { selectedId: null, hoverLamp: null, ghost: null };
  private drag: Drag | null = null;
  private lastPointer = { x: 0, y: 0 };
  private card: Card | null = null;
  private undo: number[] = [];
  private accumulator = 0;
  private finished = false;
  private onTitle = true;
  private overlayFloors = new DemandOverlay();
  private liveRefresh = 0;
  private keys = new Set<string>();
  private lastTime = performance.now();
  private root: HTMLElement;
  private els!: {
    stage: HTMLElement;
    clock: HTMLElement;
    progress: HTMLElement;
    spend: HTMLElement;
    frustration: HTMLElement;
    speeds: HTMLButtonElement[];
    play: HTMLButtonElement;
    title: HTMLElement;
    strategiesBtn: HTMLButtonElement;
    dispatcherBtn: HTMLButtonElement;
    toolbar: HTMLElement;
    tip: HTMLElement;
    cards: HTMLElement;
    panel: HTMLElement;
    overlay: HTMLElement;
    toasts: HTMLElement;
    audioPanel: HTMLElement;
  };

  constructor(root: HTMLElement) {
    this.root = root;
  }

  start(): void {
    this.buildShell();
    this.scene = new Scene(this.els.stage);
    this.els.stage.append(this.overlayFloors.el, this.els.cards, this.els.tip);
    this.bindInput();
    this.bindAudio();
    this.loadScenario(SCENARIOS[0], { intro: false });
    this.showTitle();
    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ───────────────────────────── scenario flow ─────────────────────────────

  loadScenario(scenario: Scenario, opts: { intro?: boolean; layout?: SavedLayout } = {}): void {
    this.sim = new Simulation(scenario, this.save.strategies);
    if (opts.layout) applyLayout(this.sim, opts.layout);
    this.scene.load(this.sim);
    this.overlayFloors.load(this.sim);
    this.director.reset();
    this.onTitle = false;
    audio.restartMusic();
    this.paused = true;
    this.finished = false;
    this.accumulator = 0;
    this.speed = 1;
    this.undo = [];
    this.drag = null;
    this.select(null);
    this.setPanel({ kind: 'none' });
    this.tool = { kind: 'select' };
    this.els.title.textContent = `${scenario.label}. ${scenario.title}`;
    const t = scenario.tools;
    this.els.strategiesBtn.hidden = !t.strategies;
    this.els.dispatcherBtn.hidden = !t.dispatcher;
    this.buildToolbar();
    this.els.overlay.replaceChildren();
    this.lastHud = '';
    if (opts.intro ?? true) this.showIntro();
  }

  isUnlocked(index: number): boolean {
    const s = SCENARIOS[index];
    if (s.tutorial) return true;
    const main = SCENARIOS.filter((x) => !x.tutorial);
    const i = main.indexOf(s);
    return i === 0 || (this.save.records[main[i - 1].id]?.stars ?? 0) >= 1;
  }

  record(id: string) {
    return this.save.records[id] ?? emptyRecord();
  }

  showTitle(): void {
    this.paused = true;
    this.onTitle = true;
    this.select(null);
    this.overlay(titleScreen(this, (i) => this.loadScenario(SCENARIOS[i])));
  }

  private showIntro(): void {
    this.overlay(
      introScreen(this, this.sim.scenario, (layout) => {
        this.els.overlay.replaceChildren();
        if (layout) this.loadScenario(this.sim.scenario, { intro: false, layout });
        const first = this.sim.scenario.tools.lifts[0];
        if (this.sim.lifts.length === 0 && this.sim.flights.length === 0 && first) this.setTool({ kind: 'lift', model: first });
        this.toast('Pick a tool below, then click and drag up the Building to build.');
      }),
    );
  }

  private finish(): void {
    this.finished = true;
    this.paused = true;
    const result = this.sim.result();
    const id = this.sim.scenario.id;
    const rec = this.record(id);
    const layout = captureLayout(this.sim);
    const run = { spend: result.spend, frustration: result.averageFrustration, wait: result.averageWait, layout };
    const newRecords = recordRun(rec, result.stars, run);
    this.save.records[id] = rec;
    writeSave(this.save);
    window.setTimeout(() => audio.synth?.fanfare(result.stars), 350);
    const index = SCENARIOS.indexOf(this.sim.scenario);
    const next = SCENARIOS[index + 1];
    const scenario = this.sim.scenario;
    this.overlay(
      resultsScreen(this, result, rec, newRecords, {
        retry: () => this.loadScenario(scenario, { intro: false, layout }),
        fresh: () => this.loadScenario(scenario, { intro: false }),
        load: (l) => this.loadScenario(scenario, { intro: false, layout: l }),
        next: next && this.isUnlocked(index + 1) ? () => this.loadScenario(next) : undefined,
        menu: () => this.showTitle(),
      }),
    );
  }

  overlay(el: HTMLElement): void {
    this.els.overlay.replaceChildren(el);
  }

  // ─────────────────────────────── strategies ──────────────────────────────

  saveStrategy(s: Strategy): void {
    this.sim.upsertStrategy(s);
    const i = this.save.strategies.findIndex((x) => x.id === s.id);
    if (i >= 0) this.save.strategies[i] = structuredClone(s);
    else this.save.strategies.push(structuredClone(s));
    writeSave(this.save);
  }

  deleteStrategy(id: string): void {
    this.sim.deleteStrategy(id);
    this.save.strategies = this.save.strategies.filter((s) => s.id !== id);
    writeSave(this.save);
  }

  // ───────────────────────────────── loop ──────────────────────────────────

  private frame(dt: number): void {
    if (!this.sim) return;
    if (!this.paused && !this.finished) {
      this.accumulator += dt * this.speed * GAME_SECONDS_PER_REAL_SECOND;
      let ticks = 0;
      while (this.accumulator >= TICK && ticks < MAX_TICKS_PER_FRAME) {
        this.sim.tick();
        this.accumulator -= TICK;
        ticks++;
      }
      if (ticks === MAX_TICKS_PER_FRAME) this.accumulator = 0;
      if (this.sim.started) this.undo = [];
      if (this.sim.isOver) this.finish();
    }
    this.keyPan(dt);
    const events = this.drainEvents();
    this.sceneState.selectedId = this.selection && this.selection.kind !== 'tenant' ? this.selection.id : null;
    this.scene.render(this.sim, this.sceneState, dt);
    this.overlayFloors.update(this.scene);
    if (this.onTitle) this.director.title();
    else this.director.frame(this.sim, this.scene, { paused: this.paused || this.finished, speed: this.speed, realDt: dt }, events);
    this.updateHud();
    this.placeCard();
    this.liveRefresh -= dt;
    if (this.liveRefresh <= 0) {
      this.liveRefresh = 0.25;
      this.card?.refresh();
      for (const el of this.els.panel.querySelectorAll<HTMLElement>('[data-live]')) (el as HTMLElement & { live?: () => void }).live?.();
    }
  }

  private drainEvents(): SimEvent[] {
    const events = this.sim.events.splice(0);
    for (const e of events) {
      if (e.kind === 'sold') {
        if (this.selection && this.selection.kind !== 'tenant' && this.selection.id === e.id) this.select(null);
      } else if (e.kind === 'stranded') {
        this.strandedToast(e.floor);
      }
    }
    return events;
  }

  private lastStrandedToast = 0;

  private strandedToast(floor: number): void {
    const now = performance.now();
    if (now - this.lastStrandedToast < 6000) return;
    this.lastStrandedToast = now;
    this.toast(`😣 Someone is Stranded on ${floorName(floor)}: there's no Route they can use!`, 'bad');
  }

  // ─────────────────────────────── actions ──────────────────────────────────

  setTool(tool: Tool): void {
    this.tool = tool;
    this.sceneState.ghost = null;
    this.els.tip.hidden = true;
    for (const b of this.els.toolbar.querySelectorAll<HTMLElement>('[data-tool]')) {
      b.classList.toggle('active', b.dataset.tool === toolKey(tool));
    }
    this.els.stage.dataset.tool = tool.kind;
  }

  select(sel: Selection): void {
    this.selection = sel;
    this.card?.el.remove();
    this.card = null;
    if (!sel || !this.sim) return;
    if (sel.kind === 'lift') {
      const lift = this.sim.lift(sel.id);
      if (lift) this.card = liftCard(this, lift);
    } else if (sel.kind === 'flight') {
      const flight = this.sim.flight(sel.id);
      if (flight) this.card = flightCard(this, flight);
    } else {
      const tenant = this.sim.building.tenants[sel.id];
      if (tenant) this.card = tenantCard(this, tenant);
    }
    if (this.card) {
      this.card.el.prepend(h('button', { class: 'close', title: 'Close (Esc)', onclick: () => this.select(null) }, '×'));
      this.els.cards.append(this.card.el);
      this.placeCard();
    }
  }

  private placeCard(): void {
    if (!this.card) return;
    const a = this.card.anchor();
    if (!a) {
      this.select(null);
      return;
    }
    const p = this.scene.project(a.x, a.y);
    const el = this.card.el;
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    const stage = this.els.stage;
    let left = p.x + 14;
    if (left + w > stage.clientWidth - 8) left = p.x - w - 60;
    const top = Math.max(64, Math.min(stage.clientHeight - hgt - 96, p.y - 20));
    el.style.transform = `translate(${Math.round(Math.max(8, left))}px, ${Math.round(top)}px)`;
  }

  sell(id: number): void {
    const refund = this.sim.refundFor(id);
    const started = this.sim.started;
    this.sim.sell(id);
    this.undo = this.undo.filter((u) => u !== id);
    const gone = !this.sim.lift(id) && !this.sim.flight(id);
    this.toast(gone ? `${started ? 'Sold' : 'Removed'}. Refunded ${yen(refund)}.` : `Selling… you'll get back ${yen(refund)} once it's empty.`);
    if (gone) this.select(null);
  }

  flip(id: number): void {
    this.sim.flipEscalator(id);
    audio.synth?.toggle(true);
    if (this.selection?.kind === 'flight' && this.selection.id === id) this.select(this.selection);
  }

  private undoLast(): void {
    if (this.sim.started) {
      this.toast('Undo only works before the day starts. You can still sell things.');
      return;
    }
    while (this.undo.length > 0) {
      const id = this.undo.pop()!;
      if (this.sim.lift(id) || this.sim.flight(id)) {
        this.sim.sell(id);
        this.toast('Undone, with a full refund.');
        if (this.selection && this.selection.kind !== 'tenant' && this.selection.id === id) this.select(null);
        return;
      }
    }
    this.toast('Nothing to undo.');
  }

  togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
  }

  setSpeed(s: number): void {
    this.speed = s;
    if (!this.finished) this.paused = false;
  }

  setPanel(p: PanelState): void {
    this.panel = p;
    const el = this.els.panel;
    el.replaceChildren();
    let content: HTMLElement | null = null;
    if (p.kind === 'strategies') content = strategiesPanel(this, p.strategyId);
    else if (p.kind === 'dispatcher') content = dispatcherPanel(this);
    el.classList.toggle('open', content !== null);
    if (content) el.append(h('button', { class: 'close', title: 'Close (Esc)', onclick: () => this.setPanel({ kind: 'none' }) }, '×'), content);
  }

  toast(text: string, tone: 'info' | 'bad' = 'info'): void {
    const t = h('div', { class: `toast ${tone}` }, text);
    this.els.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 3400);
    setTimeout(() => t.remove(), 4000);
  }

  // ─────────────────────────────── input ────────────────────────────────

  private bindInput(): void {
    const canvas = this.scene.renderer.domElement;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.pointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.pointerMove(e));
    canvas.addEventListener('pointerup', (e) => this.pointerUp(e));
    canvas.addEventListener('pointerleave', () => {
      if (this.drag) return;
      this.sceneState.hoverLamp = null;
      this.sceneState.ghost = null;
      this.els.tip.hidden = true;
    });
    canvas.addEventListener('dblclick', (e) => {
      const hit = this.hit(e.clientX, e.clientY);
      const f = hit.transportId !== null ? this.sim.flight(hit.transportId) : undefined;
      if (f?.kind === 'escalator') this.flip(f.id);
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.scene.zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0012));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /** What's under the pointer. */
  private hit(clientX: number, clientY: number): Hit {
    const p = this.scene.pick(clientX, clientY) ?? { x: -999, y: -999 };
    const sim = this.sim;
    const cell = Math.floor(p.x);
    const floor = Math.floor(p.y / FLOOR_H);
    const inside = cell >= 0 && cell < sim.building.width && floor >= sim.lowest && floor <= sim.highest;
    let handle: Hit['handle'] = null;
    // The selected Lift's resize handles sit just beyond the ends of its Shaft.
    if (this.selection?.kind === 'lift') {
      const l = sim.lift(this.selection.id);
      if (l) {
        const cx = l.x + CAR_W / 2 + 0.06;
        if (Math.abs(p.x - cx) < 0.45) {
          if (Math.abs(p.y - (floorY(l.top + 1) + 0.25)) < 0.4) handle = { liftId: l.id, end: 'top' };
          else if (Math.abs(p.y - (floorY(l.bottom) - 0.4)) < 0.4) handle = { liftId: l.id, end: 'bottom' };
        }
      }
    }
    const t = inside ? sim.transportAt(floor, cell) : null;
    const lamp = t?.kind === 'lift' && p.x - cell > RAIL_X - 0.2 ? { liftId: t.lift.id, floor } : null;
    const id = sim.building.cells[floor - sim.lowest]?.[cell];
    const tenant = inside && id !== undefined && id >= 0 ? sim.building.tenants[id] : null;
    return {
      x: p.x,
      y: p.y,
      cell,
      floor,
      inside,
      lamp,
      handle,
      transportId: t ? (t.kind === 'lift' ? t.lift.id : t.flight.id) : null,
      tenant,
    };
  }

  private pointerDown(e: PointerEvent): void {
    if (this.onTitle) return;
    audio.unlock();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (e.button === 1 || e.button === 2) {
      if (this.drag && this.drag.kind !== 'pan') {
        // Right-click cancels a build drag.
        this.drag = null;
        this.sceneState.ghost = null;
        this.els.tip.hidden = true;
        return;
      }
      this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, moved: true, downX: e.clientX, downY: e.clientY };
      return;
    }
    if (e.button !== 0) return;
    const hit = this.hit(e.clientX, e.clientY);
    if (hit.handle) {
      this.drag = { kind: 'resize', liftId: hit.handle.liftId, end: hit.handle.end, floor: UNSET };
      return;
    }
    if (hit.lamp) {
      const lift = this.sim.lift(hit.lamp.liftId)!;
      const on = !lift.serviceZone.includes(hit.lamp.floor);
      this.drag = { kind: 'paint', liftId: lift.id, on, touched: new Set() };
      this.paintAt(hit.lamp.floor);
      return;
    }
    const tool = this.tool;
    if (tool.kind === 'lift' && hit.inside && hit.transportId === null) {
      this.drag = { kind: 'lift', model: tool.model, x: hit.cell, start: hit.floor, end: hit.floor };
      this.updateBuildGhost();
      return;
    }
    if (tool.kind === 'flight' && hit.inside && hit.transportId === null) {
      this.drag = { kind: 'flight', flight: tool.flight, x: hit.cell, start: hit.floor, end: hit.floor };
      this.updateBuildGhost();
      return;
    }
    if (hit.transportId !== null) {
      const kind = this.sim.lift(hit.transportId) ? 'lift' : 'flight';
      this.select({ kind, id: hit.transportId });
      return;
    }
    this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false, downX: e.clientX, downY: e.clientY };
  }

  private pointerMove(e: PointerEvent): void {
    this.lastPointer = { x: e.clientX, y: e.clientY };
    const d = this.drag;
    if (d?.kind === 'pan') {
      this.scene.panBy(e.clientX - d.x, e.clientY - d.y);
      d.x = e.clientX;
      d.y = e.clientY;
      if (Math.hypot(e.clientX - d.downX, e.clientY - d.downY) > 4) d.moved = true;
      return;
    }
    const hit = this.hit(e.clientX, e.clientY);
    const clampFloor = (f: number) => Math.max(this.sim.lowest, Math.min(this.sim.highest, f));
    if (d?.kind === 'paint') {
      const lift = this.sim.lift(d.liftId);
      const f = Math.floor(hit.y / FLOOR_H);
      if (lift && f >= lift.bottom && f <= lift.top) this.paintAt(f);
      return;
    }
    if (d?.kind === 'lift' || d?.kind === 'flight') {
      d.end = clampFloor(hit.floor);
      this.updateBuildGhost();
      return;
    }
    if (d?.kind === 'resize') {
      d.floor = clampFloor(Math.round(hit.y / FLOOR_H) + (d.end === 'top' ? -1 : 0));
      this.updateResizeGhost();
      return;
    }
    // Hover feedback.
    this.sceneState.hoverLamp = hit.lamp;
    const canvas = this.scene.renderer.domElement;
    const pointy = hit.lamp || hit.handle || hit.transportId !== null || hit.tenant;
    canvas.style.cursor = this.tool.kind !== 'select' && hit.inside && hit.transportId === null ? 'crosshair' : pointy ? 'pointer' : 'grab';
    if (this.tool.kind !== 'select' && hit.inside && !hit.lamp && hit.transportId === null) {
      if (this.tool.kind === 'lift') {
        this.previewLift(this.tool.model, hit.cell, hit.floor, hit.floor, true);
      } else this.previewFlights(this.tool.flight, hit.cell, hit.floor, hit.floor + 1, true);
    } else {
      this.sceneState.ghost = null;
      this.els.tip.hidden = true;
    }
  }

  private pointerUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.kind === 'pan') {
      if (!d.moved) {
        const hit = this.hit(e.clientX, e.clientY);
        if (hit.tenant) this.select({ kind: 'tenant', id: hit.tenant.id });
        else this.select(null);
      }
      return;
    }
    if (d.kind === 'paint') {
      if (d.touched.size > 0) audio.synth?.toggle(d.on);
      return;
    }
    if (d.kind === 'lift') this.finishLift(d);
    else if (d.kind === 'flight') this.finishFlights(d);
    else if (d.kind === 'resize') this.finishResize(d);
    this.sceneState.ghost = null;
    this.els.tip.hidden = true;
  }

  private paintAt(floor: number): void {
    const d = this.drag;
    if (d?.kind !== 'paint' || d.touched.has(floor)) return;
    const lift = this.sim.lift(d.liftId);
    if (!lift) return;
    d.touched.add(floor);
    const zone = new Set(lift.serviceZone);
    if (d.on) zone.add(floor);
    else zone.delete(floor);
    if (zone.size < 2) {
      this.toast('A Lift needs at least two stops.');
      return;
    }
    this.sim.setServiceZone(lift.id, [...zone]);
    audio.synth?.blip(d.on, d.touched.size, 0, 0.5);
  }

  private liftSpan(start: number, end: number): [number, number] {
    if (start !== end) return [Math.min(start, end), Math.max(start, end)];
    return start < this.sim.highest ? [start, start + 1] : [start - 1, start];
  }

  private updateBuildGhost(): void {
    const d = this.drag;
    if (d?.kind === 'lift') this.previewLift(d.model, d.x, d.start, d.end, false);
    else if (d?.kind === 'flight') this.previewFlights(d.flight, d.x, d.start, d.end === d.start ? d.start + 1 : d.end, false);
  }

  private previewLift(model: LiftModelId, x: number, start: number, end: number, hover: boolean): void {
    const [bottom, top] = this.liftSpan(start, end);
    const err = this.sim.canBuildLift(model, x, bottom, top);
    this.sceneState.ghost = { kind: 'lift', model, x, bottom, top, ok: !err };
    const cost = liftCost(LIFT_MODELS[model], bottom, top);
    this.showTip(
      err ?? `${LIFT_MODELS[model].name} Lift · ${floorName(bottom)}–${floorName(top)} · ${yen(cost)}`,
      err ? 0 : cost,
      hover ? 'Press and drag up or down to set how far the Shaft reaches' : null,
    );
  }

  /** Flights stacked between Floors `a` and `b`, placed over Cell `x` where they fit. */
  private planFlights(kind: FlightKind, x: number, a: number, b: number): { floor: number; x: number; flip: boolean; ok: boolean }[] {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const pieces: { floor: number; x: number; flip: boolean; ok: boolean }[] = [];
    const w = FLIGHT_MODELS[kind].width;
    let column: number | null = null;
    for (let f = lo; f < hi; f++) {
      // Keep a stack in one column when possible, so it reads as one staircase.
      let px: number | null = column !== null && this.sim.canBuildFlight(kind, f, column) === null ? column : this.sim.fitFlight(kind, f, x);
      if (px !== null && this.sim.canBuildFlight(kind, f, px) !== null) px = null;
      if (column === null && px !== null) column = px;
      pieces.push({ floor: f, x: px ?? Math.max(0, x - w + 1), flip: kind === 'ramp' && (f - lo) % 2 === 1, ok: px !== null });
    }
    return pieces;
  }

  private previewFlights(kind: FlightKind, x: number, a: number, b: number, hover: boolean): void {
    const pieces = this.planFlights(kind, x, a, Math.max(this.sim.lowest, Math.min(this.sim.highest, b)));
    const dir = kind === 'escalator' ? (b < a ? -1 : 1) : 0;
    this.sceneState.ghost = { kind: 'flights', flight: kind, pieces, dir };
    const ok = pieces.filter((p) => p.ok);
    const model = FLIGHT_MODELS[kind];
    const cost = ok.length * model.cost;
    const what = kind === 'escalator' ? `${dir === -1 ? '▼ Down' : '▲ Up'} Escalator` : model.name;
    const err =
      pieces.length === 0 ? 'No Floor above to connect to.' : ok.length === 0 ? (this.sim.canBuildFlight(kind, pieces[0].floor, pieces[0].x) ?? 'No room here.') : null;
    const hint = hover ? (kind === 'escalator' ? 'Drag up for an up Escalator, down for a down one' : 'Click for one Floor, or drag to stack several') : null;
    const skipped = pieces.length - ok.length;
    this.showTip(
      err ?? `${what} × ${ok.length} Floor${ok.length === 1 ? '' : 's'}${skipped ? ` (${skipped} won't fit)` : ''} · ${yen(cost)}`,
      err ? 0 : cost,
      hint,
    );
  }

  private updateResizeGhost(): void {
    const d = this.drag;
    if (d?.kind !== 'resize') return;
    const lift = this.sim.lift(d.liftId);
    if (!lift) return;
    const [bottom, top] = this.resizeSpan(lift.bottom, lift.top, d);
    const err = bottom === lift.bottom && top === lift.top ? null : this.sim.canResizeLift(lift.id, bottom, top);
    this.sceneState.ghost = { kind: 'lift', model: lift.modelId, x: lift.x, bottom, top, ok: !err };
    const delta = liftCost(LIFT_MODELS[lift.modelId], bottom, top) - lift.cost;
    this.showTip(err ?? `Shaft ${floorName(bottom)}–${floorName(top)} · ${delta >= 0 ? '+' : '−'}${yen(Math.abs(delta))}`, err ? 0 : Math.max(0, delta), null);
  }

  private resizeSpan(bottom: number, top: number, d: Extract<Drag, { kind: 'resize' }>): [number, number] {
    if (d.floor === UNSET) return [bottom, top];
    if (d.end === 'top') return [bottom, Math.max(bottom + 1, d.floor)];
    return [Math.min(top - 1, d.floor), top];
  }

  private showTip(text: string, cost: number, hint: string | null): void {
    const tip = this.els.tip;
    const after = this.sim.spend + cost;
    const cap = this.sim.scenario.budgetCap;
    const over = cost > 0 && after > cap;
    const lines: HTMLElement[] = [h('div', { class: 'tip-main' }, text)];
    if (cost > 0) {
      lines.push(
        h('div', { class: over ? 'warn' : 'hint' }, over ? `Spend would be ${yen(after)}, over the ${yen(cap)} Budget Cap: you can't pass like this.` : `Spend after: ${yen(after)} of ${yen(cap)}`),
      );
    }
    if (hint) lines.push(h('div', { class: 'hint' }, hint));
    tip.replaceChildren(...lines);
    tip.hidden = false;
    const rect = this.els.stage.getBoundingClientRect();
    tip.style.transform = `translate(${Math.round(this.lastPointer.x - rect.left + 18)}px, ${Math.round(this.lastPointer.y - rect.top + 18)}px)`;
  }

  private finishLift(d: Extract<Drag, { kind: 'lift' }>): void {
    if (d.start === d.end) {
      this.toast('Drag up or down to set how far the Shaft reaches.');
      return;
    }
    const [bottom, top] = this.liftSpan(d.start, d.end);
    const err = this.sim.canBuildLift(d.model, d.x, bottom, top);
    if (err) {
      this.toast(err, 'bad');
      return;
    }
    const lift = this.sim.buildLift(d.model, d.x, bottom, top);
    if (!this.sim.started) this.undo.push(lift.id);
    this.overBudgetNudge();
    this.select({ kind: 'lift', id: lift.id });
  }

  private finishFlights(d: Extract<Drag, { kind: 'flight' }>): void {
    const end = d.end === d.start ? d.start + 1 : d.end;
    const pieces = this.planFlights(d.flight, d.x, d.start, Math.min(this.sim.highest, end)).filter((p) => p.ok);
    if (pieces.length === 0) {
      this.toast(this.sim.canBuildFlight(d.flight, Math.min(d.start, end), d.x) ?? 'There is no room for that here.', 'bad');
      return;
    }
    const dir = d.flight === 'escalator' ? (end < d.start ? -1 : 1) : 0;
    let last = 0;
    for (const p of pieces) {
      if (this.sim.canBuildFlight(d.flight, p.floor, p.x)) continue;
      const f = this.sim.buildFlight(d.flight, p.floor, p.x, dir, p.flip);
      if (!this.sim.started) this.undo.push(f.id);
      last = f.id;
    }
    this.overBudgetNudge();
    if (last) this.select({ kind: 'flight', id: last });
  }

  private finishResize(d: Extract<Drag, { kind: 'resize' }>): void {
    const lift = this.sim.lift(d.liftId);
    if (!lift) return;
    const [bottom, top] = this.resizeSpan(lift.bottom, lift.top, d);
    if (bottom === lift.bottom && top === lift.top) return;
    const err = this.sim.canResizeLift(lift.id, bottom, top);
    if (err) {
      this.toast(err, 'bad');
      return;
    }
    this.sim.resizeLift(lift.id, bottom, top);
    audio.synth?.build();
    this.overBudgetNudge();
    this.select({ kind: 'lift', id: lift.id });
  }

  private overBudgetNudge(): void {
    const sim = this.sim;
    if (sim.spend > sim.scenario.budgetCap) {
      this.toast(`Over the Budget Cap by ${yen(sim.spend - sim.scenario.budgetCap)}. Fine for experimenting, but you can't pass like this.`, 'bad');
    }
  }

  private key(e: KeyboardEvent): void {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (this.els.overlay.childElementCount > 0) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') {
      e.preventDefault();
      this.undoLast();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['w', 'a', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.key >= '1' && e.key <= '4') {
      this.setSpeed(SPEEDS[Number(e.key) - 1]);
    } else if (k === 'escape') {
      if (this.drag) {
        this.drag = null;
        this.sceneState.ghost = null;
        this.els.tip.hidden = true;
      } else if (this.selection) this.select(null);
      else if (this.panel.kind !== 'none') this.setPanel({ kind: 'none' });
      else this.setTool({ kind: 'select' });
    } else if (k === 'v') {
      this.setTool({ kind: 'select' });
    } else if (k === 'l') {
      const models = this.sim.scenario.tools.lifts;
      if (models.length === 0) return;
      const i = this.tool.kind === 'lift' ? (models.indexOf(this.tool.model) + 1) % models.length : 0;
      this.setTool({ kind: 'lift', model: models[i] });
    } else if (k === 's' || k === 'e' || k === 'r') {
      const kind: FlightKind = k === 's' ? 'stairs' : k === 'e' ? 'escalator' : 'ramp';
      if (this.sim.scenario.tools.flights.includes(kind)) this.setTool({ kind: 'flight', flight: kind });
    } else if (k === 'f' && this.selection?.kind === 'flight') {
      this.flip(this.selection.id);
    } else if ((k === 'delete' || k === 'backspace') && this.selection && this.selection.kind !== 'tenant') {
      this.sell(this.selection.id);
    }
  }

  private keyPan(dt: number): void {
    if (this.keys.size === 0) return;
    const v = 700 * dt;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx += v;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx -= v;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy += v;
    if (this.keys.has('arrowdown')) dy -= v;
    if (dx || dy) this.scene.panBy(dx, dy);
  }

  // ───────────────────────────────── audio ─────────────────────────────────

  private bindAudio(): void {
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener(
      'click',
      (e) => {
        const button = (e.target as HTMLElement).closest('button');
        if (button && !button.disabled) audio.synth?.click();
      },
      true,
    );
    document.addEventListener(
      'change',
      (e) => {
        const input = e.target as HTMLInputElement;
        if (input.type === 'checkbox' || input.type === 'radio') audio.synth?.toggle(input.type === 'radio' || input.checked);
      },
      true,
    );
  }

  private audioControls(): HTMLElement {
    const s = audio.settings;
    const slider = (label: string, key: 'music' | 'sfx') => {
      const input = h('input', {
        type: 'range',
        min: '0',
        max: '1',
        step: '0.05',
        value: String(s[key]),
        oninput: () => {
          audio.setSettings({ [key]: Number(input.value) });
          if (key === 'sfx') audio.synth?.click();
        },
      });
      return h('label', { class: 'slider' }, h('span', {}, label), input);
    };
    return h(
      'div',
      { class: 'audio-panel', hidden: true },
      h('b', {}, 'Sound'),
      slider('🎵 Music', 'music'),
      slider('🔔 Effects', 'sfx'),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: s.muted,
          onchange: (e: Event) => {
            audio.setSettings({ muted: (e.target as HTMLInputElement).checked });
            this.updateAudioButton();
          },
        }),
        ' Mute everything',
      ),
    );
  }

  private audioButton!: HTMLButtonElement;

  private updateAudioButton(): void {
    this.audioButton.textContent = audio.settings.muted ? '🔇' : '🔊';
  }

  // ─────────────────────────────────── DOM ───────────────────────────────────

  private buildShell(): void {
    const stage = h('div', { id: 'stage' });
    const clock = h('div', { class: 'clock' }, '06:00');
    const progress = h('div', { class: 'progress-fill' });
    const play = h('button', { class: 'ctl play', title: 'Play / pause (Space)', onclick: () => this.togglePause() }, '▶');
    const speeds = SPEEDS.map((s, i) => h('button', { class: 'ctl speed', title: `${s}× speed (${i + 1})`, onclick: () => this.setSpeed(s) }, `${s}×`));
    const strategiesBtn = h('button', { class: 'pill', onclick: () => this.setPanel({ kind: 'strategies', strategyId: this.save.strategies[0].id }) }, '📋 Strategies');
    const dispatcherBtn = h('button', { class: 'pill', onclick: () => this.setPanel({ kind: 'dispatcher' }) }, '🛰 Dispatcher');
    const audioPanel = this.audioControls();
    this.audioButton = h('button', {
      class: 'pill',
      title: 'Sound settings',
      onclick: () => {
        audio.unlock();
        audioPanel.hidden = !audioPanel.hidden;
      },
    });
    this.updateAudioButton();
    const title = h('div', { class: 'scenario-title' });
    const spend = h('div', { class: 'meter spend', title: 'Total build cost. Stay within the Budget Cap to pass.' });
    const frustration = h('div', { class: 'meter frustration', title: 'Average Frustration of every Journey today. Stars depend only on this.' });
    const top = h(
      'header',
      { id: 'topbar' },
      h('button', { class: 'logo', title: 'Menu', onclick: () => this.showTitle() }, 'Going Up!'),
      title,
      h('div', { class: 'spacer' }),
      h('div', { class: 'clock-box' }, clock, h('div', { class: 'progress' }, progress)),
      h('div', { class: 'controls' }, play, ...speeds),
      spend,
      frustration,
      h('div', { class: 'spacer' }),
      strategiesBtn,
      dispatcherBtn,
      this.audioButton,
      h('button', { class: 'pill', title: 'Re-centre the view', onclick: () => this.scene.fit() }, '⌂'),
    );
    const toolbar = h('footer', { id: 'toolbar' });
    const tip = h('div', { id: 'build-tip', hidden: true });
    const cards = h('div', { id: 'cards' });
    const panel = h('aside', { id: 'panel' });
    const overlay = h('div', { id: 'overlay' });
    const toasts = h('div', { id: 'toasts' });
    this.root.append(stage, top, audioPanel, toolbar, panel, toasts, overlay);
    this.els = { stage, clock, progress, spend, frustration, speeds, play, title, strategiesBtn, dispatcherBtn, toolbar, tip, cards, panel, overlay, toasts, audioPanel };
  }

  private buildToolbar(): void {
    const t = this.sim.scenario.tools;
    const tb = this.els.toolbar;
    tb.replaceChildren();
    const btn = (tool: Tool, icon: string, label: string, sub: string, keyHint: string) =>
      h(
        'button',
        { class: 'tool', 'data-tool': toolKey(tool), title: `${label} (${keyHint})`, onclick: () => this.setTool(tool) },
        h('span', { class: 'ticon' }, icon),
        h('span', { class: 'tlabel' }, label),
        h('small', {}, sub),
      );
    tb.append(btn({ kind: 'select' }, '👆', 'Select', 'click · drag to pan', 'V'));
    tb.append(h('div', { class: 'tsep' }));
    for (const m of t.lifts) {
      const model = LIFT_MODELS[m];
      tb.append(btn({ kind: 'lift', model: m }, '🛗', `${model.name} Lift`, `${yen(model.baseCost)} + ${yen(model.costPerFloor)}/fl`, 'L'));
    }
    if (t.flights.length) tb.append(h('div', { class: 'tsep' }));
    const icons: Record<FlightKind, string> = { stairs: '🪜', escalator: '↗️', ramp: '♿' };
    const keys: Record<FlightKind, string> = { stairs: 'S', escalator: 'E', ramp: 'R' };
    for (const k of t.flights) {
      const model = FLIGHT_MODELS[k];
      tb.append(btn({ kind: 'flight', flight: k }, icons[k], model.name, `${yen(model.cost)}/fl · ${model.width} wide`, keys[k]));
    }
    tb.append(h('div', { class: 'spacer' }));
    tb.append(
      h(
        'button',
        { class: 'tool undo', title: 'Undo the last build with a full refund (Ctrl+Z). Only before the day starts.', onclick: () => this.undoLast() },
        h('span', { class: 'ticon' }, '↶'),
        h('span', { class: 'tlabel' }, 'Undo'),
        h('small', {}, 'before ▶'),
      ),
    );
    this.setTool(this.tool);
  }

  private lastHud = '';

  private updateHud(): void {
    const sim = this.sim;
    const r = sim.result();
    const key = [formatClock(sim.clockMinute), Math.round(sim.spend), this.paused, this.speed, r.averageFrustration.toFixed(1), r.stranded, r.serviceStars].join('|');
    if (key === this.lastHud) return;
    this.lastHud = key;
    this.els.clock.textContent = formatClock(sim.clockMinute);
    this.els.progress.style.width = `${(100 * sim.time) / DAY_LENGTH}%`;
    this.els.play.textContent = this.paused ? '▶' : '⏸';
    this.els.play.classList.toggle('pulse', this.paused && !sim.started && sim.lifts.length + sim.flights.length > 0);
    this.els.speeds.forEach((b, i) => b.classList.toggle('active', !this.paused && SPEEDS[i] === this.speed));
    const cap = sim.scenario.budgetCap;
    const over = sim.spend > cap;
    this.els.spend.classList.toggle('over', over);
    this.els.spend.innerHTML = `<label>Spend</label><b>${yen(sim.spend)}</b><div class="bar"><div class="fill" style="width:${Math.min(100, (100 * sim.spend) / cap)}%"></div></div><small>${over ? 'OVER the' : 'of'} ${yen(cap)} cap</small>`;
    const t = sim.scenario.stars;
    const tiers = [0, 1, 2].map((i) => `<span class="${r.averageFrustration <= t[i] ? 'met' : ''}">${'★'.repeat(i + 1)}≤${t[i]}</span>`).join('');
    const strandedNote = r.stranded > 0 ? `<span class="warn">${r.stranded} Stranded</span> · ` : '';
    this.els.frustration.innerHTML = `<label>Avg Frustration</label><b>${r.averageFrustration.toFixed(1)}</b><div class="tiers">${tiers}</div><small>${strandedNote}on track ${stars(r.serviceStars)}</small>`;
  }
}

function toolKey(t: Tool): string {
  return t.kind === 'select' ? 'select' : t.kind === 'lift' ? `lift:${t.model}` : `flight:${t.flight}`;
}
