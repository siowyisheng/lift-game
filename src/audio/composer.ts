/**
 * The soundtrack as pure data: a bossa-nova "elevator music" tune in F,
 * arranged per Section and Tension. No Web Audio here, so it is testable.
 *
 * Time unit: a "step" is one 16th note; a bar is 16 steps.
 */

export type Instrument = 'rhodes' | 'bass' | 'vibes' | 'shaker' | 'hat' | 'rim' | 'kick';

export interface NoteEvent {
  step: number;
  instrument: Instrument;
  /** MIDI note number; unused for unpitched percussion. */
  midi: number;
  /** Length in steps. */
  length: number;
  /** 0–1 */
  velocity: number;
}

/** Arrangement, chosen from the Day Clock (or the title screen). */
export type Section = 'title' | 'dawn' | 'day' | 'lunch' | 'night';

export interface BarContext {
  section: Section;
  /** 0–1: how stressed the building is. */
  tension: number;
  /** Play the minor-key variant of the A section. */
  minorTurn: boolean;
}

export const STEPS_PER_BAR = 16;
export const BARS_PER_CHORUS = 32;
export const PHRASE_BARS = 8;

export function tempoFor(section: Section): number {
  return section === 'title' ? 100 : section === 'night' ? 108 : 116;
}

// ───────────────────────────────── harmony ─────────────────────────────────

const QUALITY: Record<string, number[]> = {
  maj9: [4, 7, 11, 14],
  maj7: [4, 7, 11],
  m9: [3, 7, 10, 14],
  m7: [3, 7, 10],
  m6: [3, 7, 9],
  '13': [4, 10, 14, 21],
  '9': [4, 10, 14],
  '7': [4, 7, 10],
  '7b9': [4, 10, 13],
};

const NOTE: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };

export interface Chord {
  name: string;
  /** Bass root, MIDI around E1–E2. */
  root: number;
  /** Rootless voicing for the Rhodes, kept between E3 and C5. */
  voicing: number[];
}

export function chord(name: string): Chord {
  const m = /^([A-G]b?)(.*)$/.exec(name);
  if (!m) throw new Error(`Bad chord ${name}`);
  const pc = NOTE[m[1]];
  const intervals = QUALITY[m[2]];
  if (!intervals) throw new Error(`Unknown chord quality ${m[2]}`);
  const root = 36 + ((pc + 4) % 12) - 4; // E1..Eb2
  const voicing = intervals
    .map((i) => {
      let n = 48 + pc + i;
      while (n < 52) n += 12;
      while (n > 72) n -= 12;
      return n;
    })
    .sort((a, b) => a - b);
  return { name, root, voicing };
}

const A = ['Fmaj9', 'Fmaj9', 'Gm9', 'C13', 'Am7', 'D7b9', 'Gm9', 'C7b9'];
const A_MINOR = ['Dm9', 'Dm9', 'Bbmaj7', 'A7b9', 'Dm9', 'G9', 'Gm9', 'C7b9'];
const B = ['Bbmaj7', 'Bbm6', 'Am7', 'D7', 'Gm7', 'C7', 'Fmaj7', 'C7'];

/** Chorus form AABA, 8 bars per phrase. */
export function phraseOf(bar: number): 'A' | 'B' {
  return Math.floor((bar % BARS_PER_CHORUS) / PHRASE_BARS) === 2 ? 'B' : 'A';
}

export function chordAt(bar: number, minorTurn: boolean): Chord {
  const within = bar % PHRASE_BARS;
  const list = phraseOf(bar) === 'B' ? B : minorTurn ? A_MINOR : A;
  return chord(list[within]);
}

// ───────────────────────────────── melody ──────────────────────────────────

type Mel = [step: number, midi: number, length: number][];

const MELODY_A: Mel[] = [
  [[0, 69, 4], [4, 72, 2], [6, 76, 6], [14, 74, 2]],
  [[0, 72, 6], [8, 69, 4], [12, 67, 4]],
  [[0, 70, 4], [4, 74, 2], [6, 77, 6], [14, 76, 2]],
  [[0, 74, 6], [8, 69, 8]],
  [[0, 72, 4], [4, 76, 2], [6, 79, 6], [14, 76, 2]],
  [[0, 69, 4], [4, 72, 2], [6, 75, 6], [14, 74, 2]],
  [[0, 74, 4], [4, 70, 4], [8, 69, 4], [12, 67, 4]],
  [[0, 64, 6], [6, 67, 2], [8, 70, 8]],
];

const MELODY_B: Mel[] = [
  [[0, 74, 6], [6, 72, 2], [8, 69, 8]],
  [[0, 73, 6], [6, 72, 2], [8, 70, 8]],
  [[0, 72, 4], [4, 76, 4], [8, 79, 8]],
  [[0, 78, 6], [8, 74, 8]],
  [[0, 70, 4], [4, 74, 4], [8, 77, 8]],
  [[0, 76, 6], [8, 72, 4], [12, 70, 4]],
  [[0, 69, 12], [12, 72, 4]],
  [[0, 67, 8], [8, 64, 8]],
];

// ───────────────────────────────── rhythm ──────────────────────────────────

/** Bossa comping: the classic two-bar syncopation. */
const COMP: [number, number][][] = [
  [[0, 3], [3, 2], [6, 4], [10, 2], [12, 3]],
  [[2, 3], [6, 2], [8, 3], [11, 2], [14, 2]],
];

/** Compose one bar. `bar` counts from the start of the music. */
export function composeBar(bar: number, ctx: BarContext): { chord: Chord; events: NoteEvent[] } {
  const c = chordAt(bar, ctx.minorTurn);
  const events: NoteEvent[] = [];
  const { section, tension } = ctx;
  const night = section === 'night';
  const title = section === 'title';
  const phrase = phraseOf(bar);
  const within = bar % PHRASE_BARS;

  // Rhodes comping
  const comp = COMP[bar % 2];
  comp.forEach(([step, length], i) => {
    if ((night || title) && i % 2 === 1) return; // sparser at night and on the title screen
    const vel = (i === 0 ? 0.55 : 0.4) * (night ? 0.7 : 1);
    for (const midi of c.voicing) events.push({ step, instrument: 'rhodes', midi, length, velocity: vel });
  });

  // Bass: root, fifth, fifth, root (approach)
  const fifth = c.root + 7;
  const bassLine: [number, number, number][] = [
    [0, c.root, 6],
    [6, fifth, 2],
    [8, fifth, 6],
    [14, c.root, 2],
  ];
  for (const [step, midi, length] of bassLine) {
    if (night && step === 6) continue;
    events.push({ step, instrument: 'bass', midi, length, velocity: step % 8 === 0 ? 0.8 : 0.55 });
  }

  // Percussion
  const perc = section === 'day' || section === 'lunch' || section === 'dawn';
  if (perc) {
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      const accent = s % 4 === 0 ? 0.5 : s % 2 === 0 ? 0.32 : 0.22;
      events.push({ step: s, instrument: 'shaker', midi: 0, length: 1, velocity: accent * (section === 'dawn' ? 0.6 : 1) });
    }
  }
  if (section === 'day' || section === 'lunch') {
    const clave = bar % 2 === 0 ? [0, 3, 6, 10, 12] : [2, 6, 10];
    for (const s of clave) events.push({ step: s, instrument: 'rim', midi: 0, length: 1, velocity: 0.35 });
  }
  if (section === 'lunch') {
    for (const s of [0, 6, 8, 14]) events.push({ step: s, instrument: 'kick', midi: 0, length: 2, velocity: s % 8 === 0 ? 0.6 : 0.35 });
  }

  // Tension layer: busy hi-hats, and the kick pushes in
  if (tension > 0.05 && !title) {
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      const v = (s % 2 === 0 ? 0.45 : 0.25) * tension;
      events.push({ step: s, instrument: 'hat', midi: 0, length: 1, velocity: v });
    }
    if (tension > 0.5 && section !== 'lunch') {
      for (const s of [0, 8]) events.push({ step: s, instrument: 'kick', midi: 0, length: 2, velocity: 0.4 * tension });
    }
  }

  // Melody on vibes: day and lunch every chorus, night every other chorus
  const chorus = Math.floor(bar / BARS_PER_CHORUS);
  const melodyOn = !ctx.minorTurn && (section === 'day' || section === 'lunch' || (night && chorus % 2 === 1));
  if (melodyOn) {
    const mel = (phrase === 'B' ? MELODY_B : MELODY_A)[within];
    const lift = section === 'lunch' ? 12 : 0;
    for (const [step, midi, length] of mel) {
      events.push({ step, instrument: 'vibes', midi: midi + lift, length, velocity: night ? 0.35 : 0.5 });
    }
  }

  return { chord: c, events };
}

/** Which Section the music plays at a Day Clock minute. */
/** The music's Section for a time of day; lunchtime gets its own bouncier groove. */
export function sectionAt(clockMinute: number): Section {
  if (clockMinute < 7 * 60 + 30) return 'dawn';
  if (clockMinute >= 19 * 60 + 30) return 'night';
  if (clockMinute >= 11 * 60 + 45 && clockMinute < 13 * 60 + 30) return 'lunch';
  return 'day';
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
