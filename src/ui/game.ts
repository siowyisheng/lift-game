import { AudioDirector } from '../audio/director';
import { audio } from '../audio/engine';
import { Scene, type SceneState } from '../render/scene';
import { rushHourAt } from '../sim/rush';
import type { SimEvent } from '../sim/sim';
import { SCENARIOS, type Scenario } from '../sim/scenarios';
import { Simulation } from '../sim/sim';
import type { Strategy } from '../sim/strategy';
import { DAY_LENGTH, GAME_SECONDS_PER_REAL_SECOND, TICK, formatClock } from '../sim/time';
import { h, stars, yen } from './dom';
import { buildPanel, dispatcherPanel, liftPanel, strategiesPanel } from './panels';
import { introScreen, resultsScreen, titleScreen } from './screens';
import { loadSave, writeSave, type SaveData } from './storage';

export type PanelState =
  | { kind: 'none' }
  | { kind: 'build'; slot: number; floor: number }
  | { kind: 'lift'; liftId: number }
  | { kind: 'strategies'; strategyId: string }
  | { kind: 'dispatcher' };

const SPEEDS = [1, 2, 4, 8];
const MAX_TICKS_PER_FRAME = 400;

/** Owns the Simulation, the Scene and all DOM around them. */
export class Game {
  readonly scene = new Scene();
  sim!: Simulation;
  save: SaveData = loadSave();
  panel: PanelState = { kind: 'none' };
  sceneState: SceneState = { selectedLiftId: null, ghost: null, hoverSlot: null };
  paused = true;
  speed = 1;
  private accumulator = 0;
  private finished = false;
  private onTitle = true;
  readonly director = new AudioDirector(audio);
  private panelRefresh = 0;
  private root: HTMLElement;
  private els!: {
    stage: HTMLElement;
    top: HTMLElement;
    clock: HTMLElement;
    progress: HTMLElement;
    budget: HTMLElement;
    speeds: HTMLButtonElement[];
    play: HTMLButtonElement;
    dispatcherBtn: HTMLButtonElement;
    rushBadge: HTMLElement;
    audioPanel: HTMLElement;
    title: HTMLElement;
    stats: HTMLElement;
    panel: HTMLElement;
    overlay: HTMLElement;
    toasts: HTMLElement;
  };

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async start(): Promise<void> {
    this.buildShell();
    await this.scene.init(this.els.stage);
    this.scene.onClick = (x, y) => this.clickWorld(x, y);
    this.scene.onHover = (x, y) => {
      const hit = this.scene.geometry?.hit(x, y);
      this.sceneState.hoverSlot = hit && hit.slot >= 0 ? hit : null;
    };
    this.scene.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
    window.addEventListener('keydown', (e) => this.key(e));
    this.bindAudio();
    window.addEventListener('resize', () => this.scene.fit());
    this.loadScenario(SCENARIOS[0], false);
    this.showTitle();
  }

  // ───────────────────────────── scenario flow ─────────────────────────────

  loadScenario(scenario: Scenario, withIntro = true, keepLayout = false): void {
    const old = keepLayout ? this.sim : null;
    this.sim = new Simulation(scenario, this.save.strategies);
    this.sim.dispatcher = old ? { ...old.dispatcher } : { policy: 'nearest', morningLobbyParking: false };
    if (old) {
      // Rebuild the same Lifts at full price, so a replay is a fair rerun of the day.
      for (const l of [...old.lifts].sort((a, b) => a.id - b.id)) {
        if (l.selling || this.sim.canBuild(l.slot, l.modelId, l.bottom, l.top)) continue;
        const lift = this.sim.build(l.slot, l.modelId, l.bottom, l.top, l.strategyId);
        this.sim.setServiceZone(lift.id, l.serviceZone);
        this.sim.setUseDispatcher(lift.id, l.useDispatcher);
      }
      this.sim.events.length = 0;
    }
    this.scene.load(this.sim);
    this.director.reset(this.sim);
    this.onTitle = false;
    audio.restartMusic();
    this.paused = true;
    this.finished = false;
    this.accumulator = 0;
    this.speed = 1;
    this.setPanel({ kind: 'none' });
    this.els.title.textContent = `${scenario.number}. ${scenario.title}`;
    this.els.dispatcherBtn.hidden = !scenario.dispatcher;
    this.els.overlay.replaceChildren();
    if (withIntro) this.showIntro();
  }

  isUnlocked(index: number): boolean {
    return index === 0 || (this.save.stars[SCENARIOS[index - 1].id] ?? 0) >= 1;
  }

  showTitle(): void {
    this.paused = true;
    this.onTitle = true;
    this.overlay(titleScreen(this, (i) => this.loadScenario(SCENARIOS[i])));
  }

  private showIntro(): void {
    this.overlay(introScreen(this.sim.scenario, () => {
      this.els.overlay.replaceChildren();
      this.toast('Click an empty Shaft Slot to build your first Lift!');
    }));
  }

  private finish(): void {
    this.finished = true;
    this.paused = true;
    const result = this.sim.result();
    const id = this.sim.scenario.id;
    this.save.stars[id] = Math.max(this.save.stars[id] ?? 0, result.stars);
    writeSave(this.save);
    window.setTimeout(() => audio.synth?.fanfare(result.stars), 350);
    const index = SCENARIOS.indexOf(this.sim.scenario);
    const next = SCENARIOS[index + 1];
    this.overlay(
      resultsScreen(this.sim, result, {
        retry: () => this.loadScenario(this.sim.scenario, false, true),
        fresh: () => this.loadScenario(this.sim.scenario, false),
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

  private frame(realDt: number): void {
    if (!this.sim) return;
    const dt = Math.min(realDt, 0.1);
    if (!this.paused && !this.finished) {
      this.accumulator += dt * this.speed * GAME_SECONDS_PER_REAL_SECOND;
      let ticks = 0;
      while (this.accumulator >= TICK && ticks < MAX_TICKS_PER_FRAME) {
        this.sim.tick();
        this.accumulator -= TICK;
        ticks++;
      }
      if (ticks === MAX_TICKS_PER_FRAME) this.accumulator = 0;
      if (this.sim.isOver) this.finish();
    }
    const events = this.drainEvents();
    this.scene.render(this.sim, this.sceneState, dt);
    if (this.onTitle) this.director.title();
    else this.director.frame(this.sim, this.scene, { paused: this.paused || this.finished, speed: this.speed, realDt: dt }, events);
    this.updateHud();
    this.panelRefresh -= dt;
    if (this.panelRefresh <= 0) {
      this.panelRefresh = 0.25;
      this.refreshPanelLive();
    }
  }

  private drainEvents(): SimEvent[] {
    const events = this.sim.events.splice(0);
    for (const e of events) {
      if (e.kind === 'sold') this.toast(`Lift #${e.liftId} sold. Refunded ${yen(e.refund)}.`);
    }
    return events;
  }

  // ───────────────────────────────── audio ─────────────────────────────────

  private bindAudio(): void {
    // Browsers only allow sound after a user gesture.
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
    this.director.onRushHour = (r) => this.toast(`${r.emoji} ${r.name} begins!`);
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

  // ─────────────────────────────── controls ────────────────────────────────

  togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
  }

  setSpeed(s: number): void {
    this.speed = s;
    if (!this.finished) this.paused = false;
  }

  private key(e: KeyboardEvent): void {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (this.els.overlay.childElementCount > 0) return;
    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.key >= '1' && e.key <= '4') {
      this.setSpeed(SPEEDS[Number(e.key) - 1]);
    } else if (e.key === 'Escape') {
      this.setPanel({ kind: 'none' });
    }
  }

  private clickWorld(x: number, y: number): void {
    const hit = this.scene.geometry.hit(x, y);
    if (hit.slot < 0 || hit.floor < 0 || hit.floor >= this.sim.floors) {
      this.setPanel({ kind: 'none' });
      return;
    }
    const lift = this.sim.lifts.find((l) => l.slot === hit.slot && hit.floor >= l.bottom && hit.floor <= l.top);
    if (lift) this.setPanel({ kind: 'lift', liftId: lift.id });
    else this.setPanel({ kind: 'build', slot: hit.slot, floor: hit.floor });
  }

  setPanel(p: PanelState): void {
    this.panel = p;
    this.sceneState.selectedLiftId = p.kind === 'lift' ? p.liftId : null;
    this.sceneState.ghost = null;
    const el = this.els.panel;
    el.replaceChildren();
    let content: HTMLElement | null = null;
    switch (p.kind) {
      case 'build':
        content = buildPanel(this, p.slot, p.floor);
        break;
      case 'lift': {
        const lift = this.sim.lift(p.liftId);
        if (lift) content = liftPanel(this, lift);
        break;
      }
      case 'strategies':
        content = strategiesPanel(this, p.strategyId);
        break;
      case 'dispatcher':
        content = dispatcherPanel(this);
        break;
    }
    el.classList.toggle('open', content !== null);
    if (content) {
      el.append(h('button', { class: 'close', title: 'Close (Esc)', onclick: () => this.setPanel({ kind: 'none' }) }, '×'), content);
    }
  }

  private refreshPanelLive(): void {
    for (const el of this.els.panel.querySelectorAll<HTMLElement>('[data-live]')) {
      const fn = (el as HTMLElement & { live?: () => void }).live;
      fn?.();
    }
    if (this.panel.kind === 'lift' && !this.sim.lift(this.panel.liftId)) this.setPanel({ kind: 'none' });
  }

  toast(text: string): void {
    const t = h('div', { class: 'toast' }, text);
    this.els.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3800);
  }

  // ─────────────────────────────────── DOM ───────────────────────────────────

  private buildShell(): void {
    const stage = h('div', { id: 'stage' });
    const clock = h('div', { class: 'clock' }, '06:00');
    const progress = h('div', { class: 'progress-fill' });
    const budget = h('div', { class: 'budget' });
    const play = h('button', { class: 'ctl play', title: 'Play / pause (Space)', onclick: () => this.togglePause() }, '▶');
    const speeds = SPEEDS.map((s, i) =>
      h('button', { class: 'ctl speed', title: `${s}× speed (${i + 1})`, onclick: () => this.setSpeed(s) }, `${s}×`),
    );
    const dispatcherBtn = h('button', { class: 'pill', onclick: () => this.setPanel({ kind: 'dispatcher' }) }, '🛰 Dispatcher');
    const rushBadge = h('div', { class: 'rush-badge', hidden: true });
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
    const top = h(
      'header',
      { id: 'topbar' },
      h('button', { class: 'logo', title: 'Menu', onclick: () => this.showTitle() }, 'Going Up!'),
      title,
      h('div', { class: 'spacer' }),
      h('div', { class: 'clock-box' }, clock, h('div', { class: 'progress' }, progress)),
      budget,
      h('div', { class: 'controls' }, play, ...speeds),
      rushBadge,
      h('div', { class: 'spacer' }),
      h('button', { class: 'pill', onclick: () => this.setPanel({ kind: 'strategies', strategyId: this.save.strategies[0].id }) }, '📋 Strategies'),
      dispatcherBtn,
      this.audioButton,
      h('button', { class: 'pill', title: 'Re-centre the view', onclick: () => this.scene.fit() }, '⌂'),
    );
    const stats = h('div', { id: 'stats' });
    const panel = h('aside', { id: 'panel' });
    const overlay = h('div', { id: 'overlay' });
    const toasts = h('div', { id: 'toasts' });
    this.root.append(stage, top, audioPanel, stats, panel, toasts, overlay);
    this.els = { stage, top, clock, progress, budget, speeds, play, dispatcherBtn, rushBadge, audioPanel, title, stats, panel, overlay, toasts };
  }

  private lastHud = '';

  private updateHud(): void {
    const sim = this.sim;
    const r = sim.result();
    const waiting = [...sim.passengers.values()].filter((p) => p.state === 'waiting').length;
    const t = sim.scenario.targets;
    const key = [formatClock(sim.clockMinute), Math.round(sim.budget), this.paused, this.speed, r.averageWait.toFixed(1), r.stairPercent.toFixed(1), waiting, r.delivered, r.stars].join('|');
    if (key === this.lastHud) return;
    this.lastHud = key;
    this.els.clock.textContent = formatClock(sim.clockMinute);
    const rush = rushHourAt(sim.clockMinute);
    this.els.rushBadge.hidden = !rush;
    if (rush) this.els.rushBadge.textContent = `${rush.emoji} ${rush.name}!`;
    this.els.progress.style.width = `${(100 * sim.time) / DAY_LENGTH}%`;
    this.els.budget.textContent = yen(sim.budget);
    this.els.play.textContent = this.paused ? '▶' : '⏸';
    this.els.play.classList.toggle('pulse', this.paused && sim.time === 0 && sim.lifts.length > 0);
    this.els.speeds.forEach((b, i) => b.classList.toggle('active', !this.paused && SPEEDS[i] === this.speed));
    const tier = (value: number, limits: number[]) => limits.map((l, i) => `<span class="${value <= l ? 'met' : ''}">${'★'.repeat(i + 1)} ≤${l}</span>`).join('');
    this.els.stats.innerHTML = `
      <div class="stat"><label>Avg wait</label><b>${r.averageWait.toFixed(1)}s</b><div class="tiers">${tier(r.averageWait, t.wait)}</div></div>
      <div class="stat"><label>Stair walkers</label><b>${r.stairPercent.toFixed(1)}%</b><div class="tiers">${tier(r.stairPercent, t.stairs)}</div></div>
      <div class="stat small"><label>Waiting</label><b>${waiting}</b></div>
      <div class="stat small"><label>Delivered</label><b>${r.delivered}</b></div>
      <div class="stat stars"><label>On track for</label><b>${stars(r.stars)}</b></div>`;
  }
}
