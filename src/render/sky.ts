import { Container, Graphics } from 'pixi.js';
import { hash01, lerpColor } from './palette';

type Key = [minute: number, top: number, bottom: number];

const KEYS: Key[] = [
  [0, 0x141838, 0x2c2f63],
  [330, 0x1b1f4a, 0x3b3f7a],
  [400, 0x6a7bd1, 0xffb6a3],
  [480, 0x7ec8f5, 0xd8f1ff],
  [720, 0x5fb8f0, 0xcdeeff],
  [990, 0x79b6ea, 0xffe2b8],
  [1110, 0x5a5aa8, 0xff9a8b],
  [1185, 0x2b2d6b, 0x8a5a9e],
  [1260, 0x141838, 0x2c2f63],
  [1440, 0x141838, 0x2c2f63],
];

export function skyColors(minute: number): { top: number; bottom: number } {
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [m0, t0, b0] = KEYS[i];
    const [m1, t1, b1] = KEYS[i + 1];
    if (minute >= m0 && minute <= m1) {
      const t = (minute - m0) / (m1 - m0);
      return { top: lerpColor(t0, t1, t), bottom: lerpColor(b0, b1, t) };
    }
  }
  return { top: KEYS[0][1], bottom: KEYS[0][2] };
}

/** 0 by day, 1 at night. */
export function nightness(minute: number): number {
  if (minute < 360) return 1;
  if (minute < 450) return 1 - (minute - 360) / 90;
  if (minute < 1110) return 0;
  if (minute < 1230) return (minute - 1110) / 120;
  return 1;
}

/** Screen-space backdrop: gradient sky, sun/moon, stars, clouds and a skyline. */
export class Sky {
  readonly view = new Container();
  private gradient = new Graphics();
  private bodies = new Graphics();
  private clouds = new Graphics();
  private far = new Graphics();
  private near = new Graphics();

  constructor() {
    this.view.addChild(this.gradient, this.bodies, this.clouds, this.far, this.near);
  }

  draw(width: number, height: number, minute: number, realTime: number, groundScreenY: number): void {
    const { top, bottom } = skyColors(minute);
    const night = nightness(minute);
    const g = this.gradient.clear();
    const bands = 24;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (height * i) / bands, width, height / bands + 1).fill(lerpColor(top, bottom, i / (bands - 1)));
    }

    const b = this.bodies.clear();
    if (night > 0.05) {
      for (let i = 0; i < 90; i++) {
        const x = hash01(i * 7 + 1) * width;
        const y = hash01(i * 13 + 5) * height * 0.7;
        const tw = 0.5 + 0.5 * Math.sin(realTime * 2 + i);
        b.circle(x, y, 1 + hash01(i) * 1.2).fill({ color: 0xfff8e1, alpha: night * (0.4 + 0.6 * tw) });
      }
    }
    // Sun arcs from 06:00 to 19:00; moon from 18:30 onward.
    const arc = (t: number) => ({ x: width * (0.1 + 0.8 * t), y: height * (0.75 - 0.6 * Math.sin(Math.PI * t)) });
    if (minute > 330 && minute < 1170) {
      const p = arc((minute - 330) / 840);
      b.circle(p.x, p.y, 46).fill({ color: 0xfff3b0, alpha: 0.25 });
      b.circle(p.x, p.y, 30).fill(lerpColor(0xffe066, 0xff9e6b, Math.max(0, (minute - 1000) / 170)));
    }
    if (minute > 1110 || minute < 360) {
      const t = minute > 1110 ? (minute - 1110) / 600 : (minute + 330) / 600;
      const p = arc(Math.min(1, t));
      b.circle(p.x, p.y, 22).fill({ color: 0xfffbe8, alpha: Math.max(night, 0.3) });
      b.circle(p.x + 9, p.y - 6, 18).fill(lerpColor(top, bottom, 0.3));
    }

    const c = this.clouds.clear();
    const cloudColor = lerpColor(0xffffff, 0x6b6c9e, night);
    for (let i = 0; i < 7; i++) {
      const speed = 6 + hash01(i * 3) * 10;
      const x = ((hash01(i * 11) * (width + 300) + realTime * speed) % (width + 300)) - 150;
      const y = height * (0.08 + hash01(i * 17) * 0.4);
      const s = 0.7 + hash01(i * 5) * 0.8;
      for (const [dx, dy, r] of [[0, 0, 22], [24, -10, 26], [50, 0, 20], [24, 6, 22]]) {
        c.circle(x + dx * s, y + dy * s, r * s).fill({ color: cloudColor, alpha: 0.85 });
      }
    }

    this.skyline(this.far, width, groundScreenY, 1, night, 0.55);
    this.skyline(this.near, width, groundScreenY, 2, night, 0.85);
  }

  private skyline(g: Graphics, width: number, groundY: number, layer: number, night: number, alpha: number): void {
    g.clear();
    const day = layer === 1 ? 0xb9c7ea : 0x9fb0dc;
    const dark = layer === 1 ? 0x2a2d5c : 0x1f2149;
    const color = lerpColor(day, dark, night);
    let x = -20;
    let i = layer * 100;
    while (x < width) {
      const w = 40 + hash01(i) * 70;
      const h = (layer === 1 ? 120 : 70) + hash01(i + 1) * (layer === 1 ? 220 : 150);
      g.rect(x, groundY - h, w, h + 400).fill({ color, alpha });
      if (night > 0.2) {
        for (let wy = groundY - h + 10; wy < groundY - 6; wy += 14) {
          for (let wx = x + 6; wx < x + w - 8; wx += 12) {
            if (hash01(wx * 31 + wy * 7) > 0.55) g.rect(wx, wy, 5, 6).fill({ color: 0xffe9a8, alpha: night * 0.8 });
          }
        }
      }
      x += w + 6 + hash01(i + 2) * 20;
      i += 3;
    }
  }
}
