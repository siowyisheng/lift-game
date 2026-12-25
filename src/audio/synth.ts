import type { LiftModelId } from '../sim/models';
import { midiToHz, type Instrument } from './composer';

/**
 * Every sound in the game, synthesized from oscillators and noise.
 * Works on any BaseAudioContext, so it can render offline for tests.
 */
export class Synth {
  private noise: AudioBuffer;

  constructor(
    readonly ctx: BaseAudioContext,
    private music: AudioNode,
    private sfx: AudioNode,
  ) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
  }

  // ────────────────────────────── building blocks ──────────────────────────

  private gain(value: number, out: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    g.connect(out);
    return g;
  }

  private panned(pan: number, out: AudioNode): AudioNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(out);
    return p;
  }

  /** Percussive envelope on a gain param. */
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private osc(type: OscillatorType, freq: number, t: number, stop: number, out: AudioNode): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(out);
    o.start(t);
    o.stop(stop);
    return o;
  }

  private noiseBurst(t: number, length: number, out: AudioNode): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.connect(out);
    src.start(t, Math.random() * 0.5, length + 0.05);
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q: number, out: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(out);
    return f;
  }

  /** A struck bell: inharmonic partials with a long decay. */
  private bell(freq: number, t: number, peak: number, decay: number, out: AudioNode): void {
    const partials: [number, number][] = [[1, 1], [2.76, 0.28], [5.4, 0.1], [2, 0.18]];
    for (const [ratio, amp] of partials) {
      const g = this.gain(0, out);
      this.env(g, t, peak * amp, 0.004, decay / (ratio > 1 ? 1.8 : 1));
      this.osc('sine', freq * ratio, t, t + decay + 0.1, g);
    }
  }

  // ───────────────────────────────── music ─────────────────────────────────

  /** Play one note of the soundtrack at time `t` lasting `dur` seconds. */
  play(instrument: Instrument, midi: number, t: number, dur: number, velocity: number, out: AudioNode = this.music): void {
    const f = midiToHz(midi);
    switch (instrument) {
      case 'rhodes': {
        // Two-operator FM electric piano with a bell-ish attack.
        const amp = this.gain(0, this.filter('lowpass', 2600, 0.5, out));
        const v = 0.11 * velocity;
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(v, t + 0.006);
        amp.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.6);
        amp.gain.setValueAtTime(v * 0.35, t + Math.max(0.61, dur));
        amp.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.61, dur) + 0.35);
        const end = t + Math.max(0.61, dur) + 0.4;
        const carrier = this.osc('sine', f, t, end, amp);
        const modGain = this.ctx.createGain();
        modGain.gain.setValueAtTime(f * 1.6, t);
        modGain.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.5);
        modGain.connect(carrier.frequency);
        this.osc('sine', f, t, end, modGain);
        const tine = this.gain(0, amp);
        this.env(tine, t, 0.25, 0.002, 0.25);
        this.osc('sine', f * 4, t, t + 0.3, tine);
        break;
      }
      case 'bass': {
        const amp = this.gain(0, this.filter('lowpass', 700, 0.7, out));
        const v = 0.32 * velocity;
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(v, t + 0.012);
        amp.gain.exponentialRampToValueAtTime(v * 0.45, t + 0.25);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
        this.osc('triangle', f, t, t + dur + 0.15, amp);
        const sub = this.gain(0.6, amp);
        this.osc('sine', f, t, t + dur + 0.15, sub);
        break;
      }
      case 'vibes': {
        const trem = this.ctx.createGain();
        trem.gain.value = 0.75;
        trem.connect(out);
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 5.2;
        lfoGain.gain.value = 0.25;
        lfo.connect(lfoGain).connect(trem.gain);
        lfo.start(t);
        lfo.stop(t + dur + 1.6);
        const amp = this.gain(0, trem);
        this.env(amp, t, 0.12 * velocity, 0.004, Math.max(0.8, dur * 1.4));
        this.osc('sine', f, t, t + dur + 1.6, amp);
        const metal = this.gain(0, amp);
        this.env(metal, t, 0.12, 0.002, 0.2);
        this.osc('sine', f * 4, t, t + 0.3, metal);
        break;
      }
      case 'shaker': {
        const g = this.gain(0, this.filter('bandpass', 6500, 1.2, out));
        this.env(g, t, 0.09 * velocity, 0.006, 0.05);
        this.noiseBurst(t, 0.08, g);
        break;
      }
      case 'hat': {
        const g = this.gain(0, this.filter('highpass', 8000, 0.7, out));
        this.env(g, t, 0.08 * velocity, 0.002, 0.03);
        this.noiseBurst(t, 0.05, g);
        break;
      }
      case 'rim': {
        const g = this.gain(0, out);
        this.env(g, t, 0.12 * velocity, 0.001, 0.035);
        this.osc('triangle', 1750, t, t + 0.06, g);
        const n = this.gain(0, this.filter('bandpass', 3000, 2, out));
        this.env(n, t, 0.05 * velocity, 0.001, 0.02);
        this.noiseBurst(t, 0.03, n);
        break;
      }
      case 'kick': {
        const g = this.gain(0, out);
        this.env(g, t, 0.35 * velocity, 0.004, 0.22);
        const o = this.osc('sine', 110, t, t + 0.3, g);
        o.frequency.exponentialRampToValueAtTime(48, t + 0.15);
        break;
      }
    }
  }

  // ──────────────────────────────── effects ────────────────────────────────

  /** The arrival chime: one ding going up, ding-dong going down. */
  ding(model: LiftModelId, dir: -1 | 0 | 1, pan: number, volume: number, t = this.ctx.currentTime): void {
    const base = model === 'express' ? 93 : model === 'freight' ? 76 : 84; // A6, E5, C6
    const out = this.gain(volume, this.panned(pan, this.sfx));
    if (dir === -1) {
      this.bell(midiToHz(base + 4), t, 0.22, 1.1, out);
      this.bell(midiToHz(base), t + 0.28, 0.22, 1.4, out);
    } else {
      this.bell(midiToHz(base + 4), t, 0.24, 1.4, out);
    }
  }

  /** Doors sliding: a soft filtered whoosh. */
  whoosh(opening: boolean, pan: number, volume: number, t = this.ctx.currentTime): void {
    const f = this.filter('bandpass', opening ? 700 : 2200, 1.4, this.gain(volume, this.panned(pan, this.sfx)));
    f.frequency.setValueAtTime(opening ? 700 : 2200, t);
    f.frequency.exponentialRampToValueAtTime(opening ? 2200 : 700, t + 0.35);
    const g = this.gain(0, f);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    this.noiseBurst(t, 0.45, g);
  }

  /** Someone stepping in (up) or out (down). */
  blip(stepIn: boolean, index: number, pan: number, volume: number, t = this.ctx.currentTime): void {
    const g = this.gain(0, this.gain(volume, this.panned(pan, this.sfx)));
    this.env(g, t, 0.06, 0.003, 0.06);
    const f = (stepIn ? 660 : 880) * Math.pow(2, ((stepIn ? 1 : -1) * (index % 5) * 2) / 12);
    this.osc('triangle', f, t, t + 0.09, g);
  }

  /** A frustrated Passenger's grumpy "hmph". */
  grumble(pan: number, volume: number, t = this.ctx.currentTime): void {
    const out = this.filter('lowpass', 1100, 1, this.gain(volume, this.panned(pan, this.sfx)));
    const formant = this.filter('bandpass', 700, 3, out);
    const g = this.gain(0, formant);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.03);
    g.gain.setValueAtTime(0.3, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    const o = this.osc('sawtooth', 260, t, t + 0.35, g);
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(330, t + 0.06);
    o.frequency.exponentialRampToValueAtTime(170, t + 0.3);
  }

  /** Construction clunk, then a sparkle. */
  build(t = this.ctx.currentTime): void {
    const out = this.gain(0.9, this.sfx);
    const thump = this.gain(0, out);
    this.env(thump, t, 0.5, 0.004, 0.18);
    const o = this.osc('sine', 150, t, t + 0.25, thump);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    const clank = this.gain(0, this.filter('bandpass', 1800, 5, out));
    this.env(clank, t + 0.02, 0.25, 0.002, 0.12);
    this.noiseBurst(t + 0.02, 0.15, clank);
    [84, 88, 91, 96].forEach((m, i) => this.bell(midiToHz(m), t + 0.18 + i * 0.07, 0.08, 0.6, out));
  }

  /** Cha-ching for selling a Lift. */
  coin(t = this.ctx.currentTime): void {
    const out = this.gain(0.8, this.sfx);
    const a = this.gain(0, out);
    a.gain.setValueAtTime(0.09, t);
    a.gain.setValueAtTime(0.0001, t + 0.07);
    this.osc('square', midiToHz(83), t, t + 0.08, this.filter('lowpass', 3000, 0.5, a));
    const b = this.gain(0, this.filter('lowpass', 3000, 0.5, out));
    this.env(b, t + 0.07, 0.09, 0.002, 0.4);
    this.osc('square', midiToHz(88), t + 0.07, t + 0.5, b);
  }

  click(t = this.ctx.currentTime): void {
    const g = this.gain(0, this.sfx);
    this.env(g, t, 0.07, 0.002, 0.04);
    this.osc('sine', 1300, t, t + 0.06, g);
  }

  toggle(on: boolean, t = this.ctx.currentTime): void {
    const g = this.gain(0, this.sfx);
    this.env(g, t, 0.06, 0.002, 0.12);
    const o = this.osc('triangle', on ? 700 : 1000, t, t + 0.14, g);
    o.frequency.setValueAtTime(on ? 700 : 1000, t);
    o.frequency.setValueAtTime(on ? 1000 : 700, t + 0.05);
  }

  /** Hako-chan's voice: one cheerful syllable. */
  babble(seed: number, t = this.ctx.currentTime): void {
    const pitch = 520 + ((seed * 37) % 7) * 34;
    const vowel = [900, 1300, 1700, 2300, 1100][seed % 5];
    const out = this.filter('bandpass', vowel, 2.2, this.gain(0.9, this.sfx));
    const g = this.gain(0, out);
    this.env(g, t, 0.35, 0.008, 0.07);
    const o = this.osc('triangle', pitch, t, t + 0.1, g);
    o.frequency.exponentialRampToValueAtTime(pitch * 1.12, t + 0.08);
    const body = this.gain(0, this.sfx);
    this.env(body, t, 0.03, 0.008, 0.06);
    this.osc('sine', pitch, t, t + 0.1, body);
  }

  /** A soft footstep on Stairs or a Ramp. */
  footstep(pan: number, volume: number, t = this.ctx.currentTime): void {
    const out = this.filter('lowpass', 900, 0.7, this.gain(volume, this.panned(pan, this.sfx)));
    const g = this.gain(0, out);
    this.env(g, t, 0.16, 0.002, 0.05);
    this.noiseBurst(t, 0.07, g);
    const knock = this.gain(0, out);
    this.env(knock, t, 0.08, 0.002, 0.04);
    this.osc('sine', 170 + Math.random() * 40, t, t + 0.06, knock);
  }

  private hum: { gain: GainNode; pan: StereoPannerNode } | null = null;

  /** The low, steady hum of Escalators in view; level 0 silences it. */
  setHum(level: number, pan: number): void {
    if (!this.hum) {
      const pan2 = this.ctx.createStereoPanner();
      pan2.connect(this.sfx);
      const gain = this.gain(0, pan2);
      const lp = this.filter('lowpass', 320, 0.8, gain);
      for (const [f, a] of [[58, 1], [116, 0.45], [174, 0.15]] as const) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const g = this.gain(a, lp);
        o.connect(g);
        o.start();
      }
      this.hum = { gain, pan: pan2 };
    }
    const now = this.ctx.currentTime;
    this.hum.gain.gain.setTargetAtTime(Math.min(0.06, level * 0.03), now, 0.3);
    this.hum.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, pan)), now, 0.3);
  }

  /** End-of-day fanfare with one chime per star (or a sad little fall). */
  fanfare(stars: number, t = this.ctx.currentTime): void {
    const out = this.gain(1, this.sfx);
    if (stars === 0) {
      [[71, 0], [70, 0.3], [69, 0.6]].forEach(([m, dt]) => {
        const g = this.gain(0, this.filter('lowpass', 1200, 1, out));
        this.env(g, t + dt, 0.3, 0.02, dt === 0.6 ? 0.9 : 0.3);
        this.osc('triangle', midiToHz(m), t + dt, t + dt + 1.2, g);
      });
      return;
    }
    [65, 69, 72, 77].forEach((m, i) => this.bell(midiToHz(m), t + i * 0.09, 0.09, 0.9, out));
    for (let i = 0; i < stars; i++) {
      this.bell(midiToHz([84, 88, 91][i]), t + 0.6 + i * 0.25, 0.16, 1.5, out);
    }
    const chordT = t + 0.6 + stars * 0.25;
    for (const m of [53, 65, 69, 72, 76]) this.play('rhodes', m, chordT, 1.2, 0.8, out);
  }
}
