import { describe, expect, it } from 'vitest';
import { BARS_PER_CHORUS, chord, chordAt, composeBar, phraseOf, sectionAt, type Section } from './composer';
import { hm } from '../sim/time';

const bar = (n: number, section: Section, tension = 0, minorTurn = false) =>
  composeBar(n, { section, tension, minorTurn }).events;
const of = (events: ReturnType<typeof bar>, instrument: string) => events.filter((e) => e.instrument === instrument);

describe('harmony', () => {
  it('voices chords as rootless voicings in the Rhodes range', () => {
    const c = chord('Fmaj9');
    expect(c.voicing.map((n) => n % 12).sort((a, b) => a - b)).toEqual([0, 4, 7, 9]); // C E G A
    for (const n of c.voicing) expect(n).toBeGreaterThanOrEqual(52);
    for (const n of c.voicing) expect(n).toBeLessThanOrEqual(72);
    expect(c.root % 12).toBe(5);
  });

  it('follows AABA form', () => {
    expect([0, 8, 16, 24].map(phraseOf)).toEqual(['A', 'A', 'B', 'A']);
    expect(chordAt(16, false).name).toBe('Bbmaj7');
    expect(chordAt(0, true).name).toBe('Dm9');
  });
});

describe('arrangement', () => {
  it('keeps every event inside its bar', () => {
    for (let b = 0; b < BARS_PER_CHORUS; b++) {
      for (const e of bar(b, 'lunch', 1)) {
        expect(e.step).toBeGreaterThanOrEqual(0);
        expect(e.step).toBeLessThan(16);
        expect(e.velocity).toBeGreaterThan(0);
        expect(e.velocity).toBeLessThanOrEqual(1);
      }
    }
  });

  it('plays only chord tones on the Rhodes and roots or fifths in the bass', () => {
    for (let b = 0; b < BARS_PER_CHORUS; b++) {
      const { chord: c, events } = composeBar(b, { section: 'day', tension: 0, minorTurn: false });
      for (const e of of(events, 'rhodes')) expect(c.voicing).toContain(e.midi);
      for (const e of of(events, 'bass')) expect([c.root, c.root + 7]).toContain(e.midi);
    }
  });

  it('strips the title theme down to Rhodes and bass', () => {
    const kinds = new Set(bar(0, 'title').map((e) => e.instrument));
    expect([...kinds].sort()).toEqual(['bass', 'rhodes']);
  });

  it('drops percussion at night and adds a kick for lunch', () => {
    expect(of(bar(0, 'night'), 'shaker')).toHaveLength(0);
    expect(of(bar(0, 'lunch'), 'kick').length).toBeGreaterThan(0);
    expect(of(bar(0, 'day'), 'kick')).toHaveLength(0);
  });

  it('brings in hi-hats as Tension rises, and drops the melody in the minor turn', () => {
    expect(of(bar(0, 'day', 0), 'hat')).toHaveLength(0);
    expect(of(bar(0, 'day', 0.8), 'hat')).toHaveLength(16);
    expect(of(bar(0, 'day', 0, false), 'vibes').length).toBeGreaterThan(0);
    expect(of(bar(0, 'day', 0.8, true), 'vibes')).toHaveLength(0);
  });
});

describe('sections', () => {
  it('maps the Day Clock to sections', () => {
    expect(sectionAt(hm('06:30'))).toBe('dawn');
    expect(sectionAt(hm('10:00'))).toBe('day');
    expect(sectionAt(hm('12:00'))).toBe('lunch');
    expect(sectionAt(hm('15:00'))).toBe('day');
    expect(sectionAt(hm('20:00'))).toBe('night');
  });
});
