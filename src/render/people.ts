import type { Graphics } from 'pixi.js';
import type { TenantId } from '../sim/tenants';
import { HAIR, SKIN, hash01 } from './palette';

export type Mood = 'happy' | 'calm' | 'sweaty' | 'angry';

export interface ChibiOptions {
  look: number;
  tenant: TenantId;
  scale?: number;
  /** Walk cycle phase in radians; undefined when standing still. */
  walk?: number;
  facing?: 1 | -1;
  mood?: Mood;
  alpha?: number;
}

/** Draw a chibi Passenger standing on `baseY`, centred on `x`. */
export function drawChibi(g: Graphics, x: number, baseY: number, o: ChibiOptions): void {
  const s = o.scale ?? 1;
  const a = o.alpha ?? 1;
  const face = o.facing ?? 1;
  const r = (k: number) => hash01(o.look * 7 + k);
  const skin = SKIN[Math.floor(r(1) * SKIN.length)];
  const hair = HAIR[Math.floor(r(2) * HAIR.length)];
  const outfit = outfitFor(o.tenant, r);
  const bob = o.walk !== undefined ? Math.abs(Math.sin(o.walk)) * 1.5 * s : 0;
  const y = baseY - bob;
  const fill = (color: number) => ({ color, alpha: a });

  // Legs
  const step = o.walk !== undefined ? Math.sin(o.walk) * 2.5 * s : 0;
  g.roundRect(x - 4 * s + step, y - 7 * s, 3 * s, 7 * s, 1).fill(fill(0x4a3b52));
  g.roundRect(x + 1 * s - step, y - 7 * s, 3 * s, 7 * s, 1).fill(fill(0x4a3b52));

  // Long hair falls behind the body
  const style = Math.floor(r(3) * 4);
  if (style === 1) g.roundRect(x - 8 * s, y - 30 * s, 16 * s, 16 * s, 5 * s).fill(fill(hair));

  // Body
  g.roundRect(x - 6.5 * s, y - 18 * s, 13 * s, 12 * s, 4 * s).fill(fill(outfit.body));
  if (outfit.collar !== undefined) {
    g.poly([x - 3 * s, y - 18 * s, x + 3 * s, y - 18 * s, x, y - 14 * s]).fill(fill(outfit.collar));
  }
  if (outfit.tie !== undefined) g.rect(x - 0.8 * s, y - 16 * s, 1.6 * s, 6 * s).fill(fill(outfit.tie));
  if (outfit.pattern !== undefined) {
    g.circle(x - 2.5 * s, y - 13 * s, 1.4 * s).fill(fill(outfit.pattern));
    g.circle(x + 3 * s, y - 10 * s, 1.4 * s).fill(fill(outfit.pattern));
  }
  // Arms
  g.roundRect(x - 8.5 * s, y - 17 * s - step * 0.3, 3 * s, 8 * s, 1.5 * s).fill(fill(outfit.body));
  g.roundRect(x + 5.5 * s, y - 17 * s + step * 0.3, 3 * s, 8 * s, 1.5 * s).fill(fill(outfit.body));

  // Head
  const hy = y - 26 * s;
  g.circle(x, hy, 8.5 * s).fill(fill(skin));
  // Hair cap and bangs
  g.ellipse(x, hy - 3.5 * s, 9 * s, 6 * s).fill(fill(hair));
  g.poly([
    x - 8.5 * s, hy - 2 * s,
    x - 5 * s, hy + 2 * s,
    x - 2 * s, hy - 1 * s,
    x + 1 * s, hy + 2.5 * s,
    x + 4 * s, hy - 1 * s,
    x + 8.5 * s, hy + 1 * s,
    x + 8.5 * s, hy - 4 * s,
    x - 8.5 * s, hy - 4 * s,
  ]).fill(fill(hair));
  if (style === 2) g.circle(x - face * 9 * s, hy - 2 * s, 3.5 * s).fill(fill(hair)); // ponytail
  if (style === 3) {
    for (const dx of [-6, -1, 4]) g.poly([x + (dx - 2) * s, hy - 7 * s, x + dx * s, hy - 12 * s, x + (dx + 3) * s, hy - 7 * s]).fill(fill(hair));
  }
  if (outfit.hat !== undefined) {
    g.roundRect(x - 6 * s, hy - 16 * s, 12 * s, 8 * s, 3 * s).fill(fill(outfit.hat));
    g.ellipse(x, hy - 8 * s, 8 * s, 2 * s).fill(fill(outfit.hat));
  }

  // Face
  const mood = o.mood ?? 'calm';
  const ex = face * 1.2 * s;
  for (const side of [-1, 1]) {
    const cx = x + ex + side * 3.4 * s;
    if (mood === 'happy') {
      g.moveTo(cx - 1.6 * s, hy + 1.5 * s).lineTo(cx, hy + 0.2 * s).lineTo(cx + 1.6 * s, hy + 1.5 * s).stroke({ width: 1.1 * s, color: 0x2b2433, alpha: a });
    } else {
      g.ellipse(cx, hy + 1.2 * s, 1.5 * s, 2.2 * s).fill(fill(0x2b2433));
      g.circle(cx + 0.5 * s, hy + 0.4 * s, 0.6 * s).fill(fill(0xffffff));
    }
    if (mood === 'angry') {
      g.moveTo(cx - 2 * s * side, hy - 2.6 * s).lineTo(cx + 1.5 * s * side, hy - 1.4 * s).stroke({ width: 1 * s, color: 0x2b2433, alpha: a });
    }
    g.circle(x + ex + side * 5.4 * s, hy + 4 * s, 1.4 * s).fill({ color: 0xff8fab, alpha: 0.45 * a });
  }
  const my = hy + 5 * s;
  if (mood === 'angry' || mood === 'sweaty') {
    g.moveTo(x + ex - 1.5 * s, my + 0.8 * s).quadraticCurveTo(x + ex, my - 0.6 * s, x + ex + 1.5 * s, my + 0.8 * s).stroke({ width: 0.9 * s, color: 0x2b2433, alpha: a });
  } else {
    g.moveTo(x + ex - 1.5 * s, my).quadraticCurveTo(x + ex, my + 1.4 * s, x + ex + 1.5 * s, my).stroke({ width: 0.9 * s, color: 0x2b2433, alpha: a });
  }

  // Manga mood marks
  if (mood === 'sweaty' || mood === 'angry') {
    const dx = x - face * 9 * s;
    g.poly([dx, hy - 6 * s, dx - 2.2 * s, hy - 1.5 * s, dx + 2.2 * s, hy - 1.5 * s]).fill({ color: 0x8fd3ff, alpha: a });
    g.circle(dx, hy - 1.2 * s, 2.3 * s).fill({ color: 0x8fd3ff, alpha: a });
  }
  if (mood === 'angry') angerMark(g, x + face * 8 * s, hy - 10 * s, s, a);
}

/** The classic 💢 cross-vein mark. */
function angerMark(g: Graphics, x: number, y: number, s: number, a: number): void {
  const k = 3.2 * s;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.moveTo(x + sx * k * 0.3, y + sy * k)
      .quadraticCurveTo(x + sx * k * 0.3, y + sy * k * 0.3, x + sx * k, y + sy * k * 0.3)
      .stroke({ width: 1.6 * s, color: 0xe0384f, alpha: a });
  }
}

interface Outfit {
  body: number;
  collar?: number;
  tie?: number;
  pattern?: number;
  hat?: number;
}

function outfitFor(tenant: TenantId, r: (k: number) => number): Outfit {
  switch (tenant) {
    case 'office':
      return r(4) < 0.65
        ? { body: [0x3f4a7a, 0x4b4f63, 0x2f3b5c][Math.floor(r(5) * 3)], collar: 0xffffff, tie: [0xe0524f, 0x7fb4f0, 0xf4d27a][Math.floor(r(6) * 3)] }
        : { body: [0xf6a5c0, 0xa98be0, 0x8fd3ff][Math.floor(r(5) * 3)], collar: 0xffffff };
    case 'residential':
      return { body: [0xffd37a, 0x9fd9c4, 0xf0a868, 0xf6a5c0, 0xbfa6e8][Math.floor(r(5) * 5)] };
    case 'hotel':
      return { body: [0x5fc6c0, 0xff9a8b, 0xffd37a][Math.floor(r(5) * 3)], pattern: 0xffffff, hat: r(6) < 0.4 ? 0xf6e3b4 : undefined };
    case 'restaurant':
      return r(4) < 0.3 ? { body: 0xffffff, collar: 0xe0524f, hat: 0xffffff } : { body: [0x8fd3ff, 0xf6a5c0, 0x9fd9c4][Math.floor(r(5) * 3)] };
    default:
      return { body: 0xf6a5c0 };
  }
}
