import { Container, Graphics, Text } from 'pixi.js';
import type { TenantId } from '../sim/tenants';
import { FLOOR_H, Layout, ROOF_H, ROOM_LEFT_W, ROOM_RIGHT_W, SLOT_W, STAIR_W, STREET_H, WAIT_W } from './layout';
import { INK, OUTLINE, TENANT_COLORS, hash01 } from './palette';

const FONT = '"M PLUS Rounded 1c", "Nunito", system-ui, sans-serif';

/** The static parts of the Building, drawn once per Scenario. */
export class BuildingView {
  readonly view = new Container();
  /** Window glow overlay, faded in at night. */
  readonly nightLights = new Graphics();
  private layout: Layout;
  private tenants: TenantId[];

  constructor(layout: Layout, tenants: TenantId[], title: string) {
    this.layout = layout;
    this.tenants = tenants;
    const g = new Graphics();
    this.view.addChild(g);
    this.drawStreet(g);
    tenants.forEach((t, f) => this.drawFloor(g, f, t));
    this.drawRoof(g, title);
    this.view.addChild(this.nightLights);
    this.drawNightLights();
    this.drawLabels();
  }

  setNight(night: number): void {
    this.nightLights.alpha = night;
  }

  private drawStreet(g: Graphics): void {
    const L = this.layout;
    g.rect(-2000, 0, L.width + 4000, STREET_H + 2000).fill(0x8f8fa8);
    g.rect(-2000, 0, L.width + 4000, 16).fill(0xd8d2e0);
    for (let x = -2000; x < L.width + 2000; x += 60) g.rect(x, 50, 30, 5).fill(0xf4f0e0);
    // Trees and lamp posts along the sidewalk.
    for (const x of [-180, -90, L.width + 70, L.width + 170]) {
      g.rect(x - 3, -40, 6, 42).fill(0x8b6b5a);
      g.circle(x, -48, 22).fill(0x8fd19e);
      g.circle(x - 12, -38, 14).fill(0x7cc48c);
      g.circle(x + 12, -40, 15).fill(0x9ddbab);
    }
    for (const x of [-260, L.width + 250]) {
      g.rect(x - 2, -70, 4, 72).fill(0x6b6880);
      g.roundRect(x - 9, -80, 18, 12, 5).fill(0xffe9a8);
    }
  }

  private drawFloor(g: Graphics, f: number, tenant: TenantId): void {
    const L = this.layout;
    const y = L.floorY(f + 1);
    const c = TENANT_COLORS[tenant];
    // Outer shell
    g.rect(0, y, L.width, FLOOR_H).fill(c.wall);
    g.rect(0, y + FLOOR_H - 6, L.width, 6).fill(c.floor);
    g.rect(0, y, L.width, 3).fill(0xffffff);
    // Stairwell
    g.rect(L.stairX, y, STAIR_W, FLOOR_H).fill(0xdcd3e6);
    for (let i = 0; i < 6; i++) {
      g.rect(L.stairX + 6 + i * 6, y + FLOOR_H - 8 - i * 8, 10, 3).fill(0xb8acc8);
    }
    g.rect(L.stairX + STAIR_W - 2, y, 2, FLOOR_H).fill(0xc5bad3);
    // Waiting hall
    g.rect(L.waitX, y, WAIT_W, FLOOR_H).fill(lighten(c.wall));
    g.rect(L.waitX, y + FLOOR_H - 6, WAIT_W, 6).fill(c.floor);
    // A little poster and a bench in the waiting hall
    const px = L.waitX + 16 + (f % 3) * 6;
    g.roundRect(px, y + 12, 22, 28, 3).fill(0xffffff);
    g.roundRect(px + 2, y + 14, 18, 16, 2).fill([0xf6a5c0, 0x8fd3ff, 0x9fd9c4, 0xffd37a][f % 4]);
    g.circle(px + 11, y + 21, 4).fill(0xffffff);
    g.rect(px + 4, y + 33, 14, 2).fill(0xcfc4da);
    g.rect(L.waitX + 52, y + FLOOR_H - 16, 3, 10).fill(0xb8acc8);
    g.rect(L.waitX + 82, y + FLOOR_H - 16, 3, 10).fill(0xb8acc8);
    // Elevator core backdrop
    g.rect(L.coreX, y, L.slots * SLOT_W, FLOOR_H).fill(0xe4dcea);
    for (let s = 0; s < L.slots; s++) {
      const x = L.slotX(s);
      g.rect(x + 4, y + 6, SLOT_W - 8, FLOOR_H - 12).fill({ color: 0xcfc4da, alpha: 0.6 });
    }
    this.drawRoom(g, L.roomLeftX, y, ROOM_LEFT_W, tenant, f, 'left');
    this.drawRoom(g, L.roomRightX, y, ROOM_RIGHT_W, tenant, f, 'right');
    // Outlines
    g.rect(0, y + FLOOR_H - 1, L.width, 1).fill(OUTLINE);
    g.rect(L.waitX - 1, y, 2, FLOOR_H).fill({ color: OUTLINE, alpha: 0.25 });
    g.rect(L.roomRightX - 1, y, 2, FLOOR_H).fill({ color: OUTLINE, alpha: 0.25 });
  }

  private drawRoom(g: Graphics, x: number, y: number, w: number, tenant: TenantId, f: number, side: 'left' | 'right'): void {
    const c = TENANT_COLORS[tenant];
    const base = y + FLOOR_H - 6;
    const win = (wx: number, ww: number) => {
      g.roundRect(wx, y + 10, ww, 22, 3).fill(0xbfe3ff);
      g.rect(wx + ww / 2 - 1, y + 10, 2, 22).fill(0xffffff);
      g.rect(wx, y + 20, ww, 2).fill({ color: 0xffffff, alpha: 0.7 });
    };
    switch (tenant) {
      case 'lobby': {
        if (side === 'left') {
          // Glass entrance
          g.rect(x + 6, y + 8, 70, FLOOR_H - 14).fill({ color: 0xbfe3ff, alpha: 0.9 });
          g.rect(x + 40, y + 8, 2, FLOOR_H - 14).fill(0xffffff);
          // Reception desk
          g.roundRect(x + 140, base - 20, 110, 20, 4).fill(c.accent);
          g.rect(x + 140, base - 22, 110, 4).fill(0xffffff);
          plant(g, x + 104, base);
        } else {
          plant(g, x + 30, base);
          g.roundRect(x + 70, base - 14, 70, 14, 5).fill(0xf6c9d8);
          g.roundRect(x + 70, base - 22, 70, 10, 5).fill(0xf6a5c0);
          plant(g, x + 190, base);
        }
        break;
      }
      case 'skylobby': {
        for (let wx = x + 10; wx < x + w - 40; wx += 60) win(wx, 46);
        g.roundRect(x + 40, base - 10, 60, 10, 4).fill(0x8fd3ff);
        plant(g, x + w - 20, base);
        break;
      }
      case 'office': {
        for (let wx = x + 12; wx < x + w - 30; wx += 70) win(wx, 40);
        const desks = Math.floor((w - 20) / 70);
        for (let i = 0; i < desks; i++) {
          const dx = x + 20 + i * 70;
          g.rect(dx, base - 14, 44, 4).fill(0xa98c74);
          g.rect(dx + 4, base - 10, 3, 10).fill(0x8b6b5a);
          g.rect(dx + 37, base - 10, 3, 10).fill(0x8b6b5a);
          g.roundRect(dx + 12, base - 28, 18, 13, 2).fill(0x5b6b8a);
          g.rect(dx + 14, base - 26, 14, 9).fill(hash01(f * 31 + i) > 0.5 ? 0x9fe6d0 : 0xbfd8ff);
        }
        if (side === 'right') plant(g, x + w - 18, base);
        break;
      }
      case 'residential': {
        win(x + 18, 50);
        if (side === 'left') {
          // Sofa and lamp
          g.roundRect(x + 100, base - 16, 70, 16, 6).fill(0xf0a868);
          g.roundRect(x + 100, base - 26, 70, 12, 6).fill(0xf6c08f);
          g.rect(x + 200, base - 34, 3, 34).fill(0x8b6b5a);
          g.ellipse(x + 201, base - 38, 12, 8).fill(0xffe39a);
          g.roundRect(x + 236, y + 12, 26, 20, 2).fill(0xf6a5c0);
        } else {
          g.roundRect(x + 90, base - 18, 60, 18, 4).fill(0x9fd9c4);
          g.circle(x + 120, base - 26, 7).fill(0xffd37a);
          plant(g, x + 190, base);
        }
        break;
      }
      case 'restaurant': {
        // Noren curtains and lanterns
        const n = Math.floor(w / 26);
        for (let i = 0; i < n; i++) g.rect(x + 8 + i * 26, y + 6, 22, 16).fill(i % 2 ? 0x3f4a7a : 0x4b5a94);
        g.rect(x + 6, y + 4, w - 12, 3).fill(0x8b6b5a);
        for (let i = 0; i < 3; i++) {
          const lx = x + 40 + i * (w / 3);
          g.ellipse(lx, y + 30, 7, 9).fill(0xe0524f);
          g.rect(lx - 5, y + 23, 10, 2).fill(0x2b2433);
        }
        g.roundRect(x + 20, base - 16, w - 40, 16, 3).fill(0xc58b6c);
        g.rect(x + 20, base - 18, w - 40, 3).fill(0xe8c4a8);
        for (let i = 0; i < 4; i++) g.ellipse(x + 50 + i * 50, base - 21, 9, 4).fill(0xfff1dc);
        break;
      }
      case 'hotel': {
        win(x + 14, 40);
        g.roundRect(x + 90, base - 14, 90, 14, 4).fill(0xffffff);
        g.roundRect(x + 90, base - 20, 24, 8, 4).fill(0xd7c6ef);
        g.roundRect(x + 112, base - 14, 68, 9, 3).fill(0xa98be0);
        g.rect(x + 84, base - 30, 6, 30).fill(0x8b6b5a);
        if (side === 'left') {
          g.rect(x + 214, base - 26, 3, 26).fill(0x8b6b5a);
          g.ellipse(x + 215, base - 30, 10, 7).fill(0xffe39a);
        }
        break;
      }
    }
  }

  private drawRoof(g: Graphics, title: string): void {
    const L = this.layout;
    const y = L.floorY(L.floors) - ROOF_H;
    g.rect(-6, y + ROOF_H - 10, L.width + 12, 10).fill(0x9c8fb0);
    g.rect(-6, y + ROOF_H - 14, L.width + 12, 4).fill(0xc9bdd9);
    // Water tank and antenna
    g.rect(40, y + 20, 50, 36).fill(0xc8b8a8);
    g.rect(36, y + 16, 58, 6).fill(0xa8988a);
    g.rect(L.width - 60, y - 20, 4, 76).fill(0x8a7f9a);
    g.circle(L.width - 58, y - 22, 5).fill(0xff6b8a);
    // Sign
    const w = 260;
    const sx = L.width / 2 - w / 2;
    g.roundRect(sx, y + 6, w, 44, 14).fill(0xf6a5c0).stroke({ width: 3, color: 0xffffff });
    g.rect(sx + 40, y + 50, 4, 10).fill(0x8a7f9a);
    g.rect(sx + w - 44, y + 50, 4, 10).fill(0x8a7f9a);
    const t = new Text({
      text: title,
      style: { fontFamily: FONT, fontSize: 24, fontWeight: '800', fill: 0xffffff, stroke: { color: 0xd9658e, width: 4 } },
    });
    t.anchor.set(0.5);
    t.position.set(L.width / 2, y + 28);
    this.view.addChild(t);
  }

  private drawNightLights(): void {
    const L = this.layout;
    const g = this.nightLights;
    this.tenants.forEach((tenant, f) => {
      const y = L.floorY(f + 1);
      for (const [x, w] of [[L.roomLeftX, ROOM_LEFT_W], [L.roomRightX, ROOM_RIGHT_W]] as const) {
        const lit = tenant === 'lobby' || tenant === 'restaurant' || hash01(f * 97 + x) > 0.35;
        if (lit) g.rect(x, y, w, FLOOR_H - 6).fill({ color: 0xffd98a, alpha: 0.22 });
      }
    });
    g.alpha = 0;
  }

  private drawLabels(): void {
    const L = this.layout;
    this.tenants.forEach((tenant, f) => {
      const y = L.floorY(f + 1);
      const num = new Text({
        text: f === 0 ? 'G' : String(f),
        style: { fontFamily: FONT, fontSize: 13, fontWeight: '800', fill: INK },
      });
      num.anchor.set(0.5, 0);
      num.position.set(STAIR_W / 2, y + 4);
      this.view.addChild(num);
      const tag = new Text({
        text: TENANT_COLORS[tenant].label,
        style: { fontFamily: FONT, fontSize: 9, fontWeight: '800', fill: TENANT_COLORS[tenant].accent, letterSpacing: 1 },
      });
      tag.position.set(L.roomRightX + ROOM_RIGHT_W - tag.width - 8, y + 4);
      this.view.addChild(tag);
    });
  }
}

function plant(g: Graphics, x: number, base: number): void {
  g.roundRect(x - 7, base - 12, 14, 12, 3).fill(0xd88c6a);
  g.circle(x, base - 20, 9).fill(0x8fd19e);
  g.circle(x - 6, base - 16, 6).fill(0x7cc48c);
  g.circle(x + 6, base - 17, 6).fill(0x9ddbab);
}

function lighten(c: number): number {
  const r = Math.min(255, ((c >> 16) & 255) + 10);
  const g = Math.min(255, ((c >> 8) & 255) + 10);
  const b = Math.min(255, (c & 255) + 10);
  return (r << 16) | (g << 8) | b;
}
