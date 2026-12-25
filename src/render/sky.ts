/** Sky gradient and light level (0 night – 1 noon) for a Day Clock minute. */
export function skyColors(minute: number): { top: number; bottom: number; light: number } {
  const h = minute / 60;
  const keys: [number, number, number, number][] = [
    // hour, top, bottom, light
    [5.5, 0x2a2f5e, 0x6a5a8e, 0.25],
    [6.5, 0x7fa7e0, 0xffc6a8, 0.6],
    [8, 0x8fc8f5, 0xe8f6ff, 1],
    [16, 0x8fc8f5, 0xe8f6ff, 1],
    [18, 0x7e8fd8, 0xffb08a, 0.75],
    [19.3, 0x4a4a8e, 0xff8fab, 0.5],
    [20.5, 0x1f2550, 0x4a3b72, 0.25],
    [23, 0x141838, 0x2a2f5e, 0.2],
  ];
  let i = 0;
  while (i < keys.length - 2 && h > keys[i + 1][0]) i++;
  const [h0, t0, b0, l0] = keys[i];
  const [h1, t1, b1, l1] = keys[i + 1];
  const t = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
  return { top: mix(t0, t1, t), bottom: mix(b0, b1, t), light: l0 + (l1 - l0) * t };
}

function mix(a: number, b: number, t: number): number {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s;
  return m(16) | m(8) | m(0);
}
