import {
  BARS_PER_CHORUS,
  PHRASE_BARS,
  STEPS_PER_BAR,
  composeBar,
  tempoFor,
  type Section,
} from './composer';
import { Synth } from './synth';

export interface AudioSettings {
  music: number;
  sfx: number;
  muted: boolean;
}

const KEY = 'going-up:audio';
const LOOKAHEAD = 0.35;

/** What the music should be doing right now; set every frame by the director. */
export interface MusicState {
  section: Section;
  tension: number;
  paused: boolean;
}

/**
 * Owns the AudioContext, the mix, and the music scheduler. Created lazily on
 * the first user gesture, because browsers block audio until then.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  synth: Synth | null = null;
  settings: AudioSettings = loadSettings();
  state: MusicState = { section: 'title', tension: 0, paused: false };

  private master!: GainNode;
  private musicGain!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private sfxGain!: GainNode;
  private nextBarTime = 0;
  private bar = 0;
  private minorTurn = false;
  private timer: number | null = null;
  private hidden = false;

  /** Call from any user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.buildGraph(this.ctx);
      this.nextBarTime = this.ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), 50);
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.hidden;
        if (this.hidden) void this.ctx?.suspend();
        else void this.ctx?.resume();
      });
    }
    if (this.ctx.state === 'suspended' && !this.hidden) void this.ctx.resume();
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  private buildGraph(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);

    // A lush lobby reverb shared by music and effects.
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 2.2);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.28;
    reverb.connect(reverbReturn).connect(this.master);

    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 18000;
    this.musicGain = ctx.createGain();
    this.musicFilter.connect(this.musicGain).connect(this.master);
    const musicIn = ctx.createGain();
    musicIn.connect(this.musicFilter);
    musicIn.connect(reverb);

    this.sfxGain = ctx.createGain();
    this.sfxGain.connect(this.master);
    const sfxIn = ctx.createGain();
    sfxIn.connect(this.sfxGain);
    const sfxSend = ctx.createGain();
    sfxSend.gain.value = 0.5;
    sfxIn.connect(sfxSend).connect(reverb);

    this.synth = new Synth(ctx, musicIn, sfxIn);
    this.applySettings();
  }

  setSettings(patch: Partial<AudioSettings>): void {
    Object.assign(this.settings, patch);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
    this.applySettings();
  }

  private applySettings(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const { music, sfx, muted } = this.settings;
    this.master.gain.setTargetAtTime(muted ? 0 : 1.8, t, 0.05);
    this.musicGain.gain.setTargetAtTime(music * music * (this.state.paused ? 0.55 : 1), t, 0.1);
    this.sfxGain.gain.setTargetAtTime(sfx * sfx, t, 0.05);
  }

  setState(next: MusicState): void {
    const pausedChanged = next.paused !== this.state.paused;
    this.state = next;
    if (!this.ctx) return;
    if (pausedChanged) {
      const t = this.ctx.currentTime;
      this.musicFilter.frequency.setTargetAtTime(next.paused ? 650 : 18000, t, 0.15);
      this.applySettings();
    }
  }

  /** Lookahead scheduler: compose and queue whole bars slightly ahead of time. */
  private schedule(): void {
    const ctx = this.ctx;
    const synth = this.synth;
    if (!ctx || !synth || ctx.state !== 'running') return;
    if (this.nextBarTime < ctx.currentTime - 0.5) this.nextBarTime = ctx.currentTime + 0.05; // after a suspend
    while (this.nextBarTime < ctx.currentTime + LOOKAHEAD) {
      const { section, tension } = this.state;
      if (this.bar % PHRASE_BARS === 0) this.minorTurn = tension > 0.55 && section !== 'title';
      const step = 60 / tempoFor(section) / 4;
      const { events } = composeBar(this.bar, { section, tension, minorTurn: this.minorTurn });
      for (const e of events) {
        // A gentle swing on off-beat 16ths.
        const swing = e.step % 2 === 1 ? step * 0.12 : 0;
        synth.play(e.instrument, e.midi, this.nextBarTime + e.step * step + swing, e.length * step, e.velocity);
      }
      this.nextBarTime += STEPS_PER_BAR * step;
      this.bar = (this.bar + 1) % (BARS_PER_CHORUS * 2);
    }
  }

  /** Restart the tune from the top (e.g. entering a Scenario). */
  restartMusic(): void {
    this.bar = 0;
    if (this.ctx) this.nextBarTime = Math.max(this.nextBarTime, this.ctx.currentTime + 0.05);
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    void this.ctx?.close();
  }
}

function loadSettings(): AudioSettings {
  const fallback: AudioSettings = { music: 0.6, sfx: 0.8, muted: false };
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<AudioSettings>) } : fallback;
  } catch {
    return fallback;
  }
}

/** A synthetic room impulse: decaying stereo noise. */
export function impulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let seed = 99 + ch * 7;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = ((seed / 4294967296) * 2 - 1) * Math.pow(1 - i / length, 3);
    }
  }
  return buf;
}

export const audio = new AudioEngine();
