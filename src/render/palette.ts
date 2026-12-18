export const INK = 0x4a3b52;
export const OUTLINE = 0x5b4a63;
export const SKIN = [0xffe0cc, 0xffd3b5, 0xf3c09c, 0xe2a882];
export const HAIR = [0x2b2433, 0x5a3a2e, 0xf4d27a, 0xf59ac1, 0x7fb4f0, 0xc9c3d6, 0x9a6bd1, 0xe36b4f];

export const TENANT_COLORS: Record<string, { wall: number; floor: number; accent: number; label: string }> = {
  lobby: { wall: 0xfff3e6, floor: 0xe8d6c8, accent: 0xf6a5c0, label: 'LOBBY' },
  skylobby: { wall: 0xe9f6ff, floor: 0xcfe4f2, accent: 0x8fd3ff, label: 'SKY LOBBY' },
  office: { wall: 0xe7eef8, floor: 0xc9d3e3, accent: 0x7b9ccf, label: 'OFFICE' },
  residential: { wall: 0xfff1dc, floor: 0xe9cfae, accent: 0xf0a868, label: 'HOMES' },
  restaurant: { wall: 0xffe4dc, floor: 0xd9a48f, accent: 0xe0524f, label: 'RAMEN' },
  hotel: { wall: 0xf1e8ff, floor: 0xd7c6ef, accent: 0xa98be0, label: 'HOTEL' },
};

export function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/** Cheap deterministic hash → [0, 1). */
export function hash01(n: number): number {
  let x = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return ((x >>> 0) % 100000) / 100000;
}
