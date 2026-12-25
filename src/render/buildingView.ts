import * as THREE from 'three';
import { CIRCULATION, SOLID, type Building, type Tenant } from '../sim/building';
import type { Simulation } from '../sim/sim';
import { TENANTS } from '../sim/tenants';
import { disposeTree, textPlane } from './labels';
import { darken, lighten, outlinedBox, toon } from './toon';
import { DEPTH, FLOOR_H, SLAB, Z, floorY } from './world';

const WALL = 0xfff6ea;
const CIRC_WALL = 0xf7efe3;
const SHELL = 0xe9d9c8;
const EARTH = 0x9a7b62;
const GRASS = 0x9fd98b;

/** The static Building: shell, Floors, Tenants and ground. Slabs are rebuilt as Flights cut stairwells. */
export class BuildingView {
  readonly group = new THREE.Group();
  private slabs = new THREE.Group();
  private slabVersion = -1;
  /** Clickable Tenant rooms, for picking. */
  rooms: { tenant: Tenant; box: THREE.Box3 }[] = [];

  constructor() {
    this.group.add(this.slabs);
  }

  load(sim: Simulation): void {
    disposeTree(this.group);
    this.group.clear();
    this.slabs = new THREE.Group();
    this.group.add(this.slabs);
    this.slabVersion = -1;
    this.rooms = [];
    const b = sim.building;
    this.ground(b);
    this.shell(b);
    for (let f = b.lowest; f <= b.highest; f++) this.walls(b, f);
    for (const t of b.tenants) this.room(t);
  }

  /** Rebuild Floor slabs with openings above each Flight. */
  update(sim: Simulation): void {
    if (sim.layoutVersion === this.slabVersion) return;
    this.slabVersion = sim.layoutVersion;
    disposeTree(this.slabs);
    this.slabs.clear();
    const b = sim.building;
    const mat = toon(0xd8c4b0);
    const edge = toon(0xb89f8a);
    for (let f = b.lowest; f <= b.highest + 1; f++) {
      const open = new Set<number>();
      for (const fl of sim.flights) {
        if (fl.floor !== f - 1) continue;
        // Open a stairwell so heads clear the slab above.
        for (let i = 0; i < fl.width; i++) open.add(fl.x + i);
      }
      let start = 0;
      for (let x = 0; x <= b.width; x++) {
        if (x < b.width && !open.has(x)) continue;
        if (x > start) {
          const w = x - start;
          const slab = new THREE.Mesh(new THREE.BoxGeometry(w, SLAB, DEPTH), f === b.highest + 1 ? toon(SHELL) : mat);
          slab.position.set(start + w / 2, floorY(f) - SLAB / 2, 0);
          this.slabs.add(slab);
          const lip = new THREE.Mesh(new THREE.BoxGeometry(w, SLAB * 0.6, 0.06), edge);
          lip.position.set(start + w / 2, floorY(f) - SLAB / 2, DEPTH / 2 + 0.03);
          this.slabs.add(lip);
        }
        start = x + 1;
      }
    }
  }

  private ground(b: Building): void {
    const left = -400;
    const right = b.width + 400;
    const depthBelow = Math.max(300, -b.lowest * FLOOR_H + 2.5);
    // Earth around and below the Building, leaving its basements open as a cut-away.
    const dig = Math.max(0, -b.lowest * FLOOR_H);
    const earthBox = (x0: number, x1: number, top: number, bottom: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top - bottom, DEPTH + 6), toon(EARTH));
      m.position.set((x0 + x1) / 2, (top + bottom) / 2, -3);
      this.group.add(m);
    };
    const pad = 0.3;
    earthBox(left, -pad, -SLAB, -SLAB - depthBelow);
    earthBox(b.width + pad, right, -SLAB, -SLAB - depthBelow);
    earthBox(-pad, b.width + pad, -SLAB - dig - 0.05, -SLAB - depthBelow);
    if (dig === 0) earthBox(-pad, b.width + pad, -SLAB, -SLAB - 0.05);
    const grass = new THREE.Mesh(new THREE.BoxGeometry(right - left, 0.18, DEPTH + 6), toon(GRASS));
    grass.position.set((left + right) / 2, -0.09 - SLAB + 0.02, -3);
    this.group.add(grass);
    // Pavement in front of the Building.
    const street = new THREE.Mesh(new THREE.BoxGeometry(right - left, 0.2, 2.2), toon(0xcfc6c0));
    street.position.set((left + right) / 2, -0.06, DEPTH / 2 + 1.4);
    this.group.add(street);
    if (b.lowest < 0) {
      // Cut-away pit so basements read as underground.
      const pit = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.6, -b.lowest * FLOOR_H, 0.3), toon(darken(EARTH, 0.25)));
      pit.position.set(b.width / 2, floorY(b.lowest) / 2 - SLAB, -DEPTH / 2 - 0.2);
      this.group.add(pit);
    }
    // A few friendly trees.
    for (const tx of [-6, -11, b.width + 5, b.width + 10]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 8), toon(0x8a5a3c));
      trunk.position.set(tx, 0.6, -1.5);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), toon(0x7cc576));
      crown.position.set(tx, 2, -1.5);
      this.group.add(trunk, crown);
    }
  }

  private shell(b: Building): void {
    const height = floorY(b.highest + 1) - floorY(b.lowest);
    const mid = (floorY(b.highest + 1) + floorY(b.lowest)) / 2;
    for (const x of [-0.15, b.width + 0.15]) {
      const side = outlinedBox(0.3, height + SLAB, DEPTH + 0.1, toon(SHELL));
      side.position.set(x, mid - SLAB / 2, 0);
      this.group.add(side);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(b.width, height), toon(WALL));
    back.position.set(b.width / 2, mid, -DEPTH / 2);
    this.group.add(back);
    const roof = outlinedBox(b.width + 0.8, 0.35, DEPTH + 0.4, toon(0xe0524f));
    roof.position.set(b.width / 2, floorY(b.highest + 1) + 0.12, 0);
    this.group.add(roof);
  }

  private walls(b: Building, floor: number): void {
    const row = b.cells[floor - b.lowest];
    const y = floorY(floor) + FLOOR_H / 2;
    for (let x = 0; x < b.width; x++) {
      const c = row[x];
      if (c >= 0) continue;
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(1, FLOOR_H - SLAB),
        toon(c === SOLID ? 0xb9a898 : (x + floor) % 2 === 0 ? CIRC_WALL : lighten(CIRC_WALL, 0.4)),
      );
      wall.position.set(x + 0.5, y - SLAB / 2, Z.backWall);
      this.group.add(wall);
      if (c === SOLID) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(1, FLOOR_H - SLAB, DEPTH), toon(0xc9b8a8));
        block.position.set(x + 0.5, y - SLAB / 2, 0);
        this.group.add(block);
      }
    }
    void CIRCULATION;
  }

  private room(t: Tenant): void {
    const info = TENANTS[t.kind];
    const y0 = floorY(t.floor);
    const h = FLOOR_H - SLAB;
    const cx = t.x + t.width / 2;
    const group = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(t.width - 0.06, h), toon(lighten(info.color, 0.35)));
    wall.position.set(cx, y0 + h / 2, Z.backWall + 0.01);
    group.add(wall);
    // Low partition walls at the room's ends, so neighbours read as separate rooms.
    for (const x of [t.x + 0.04, t.x + t.width - 0.04]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, DEPTH * 0.45), toon(darken(info.color, 0.15)));
      post.position.set(x, y0 + h / 2, -DEPTH / 2 + DEPTH * 0.225);
      group.add(post);
    }
    const floorTint = new THREE.Mesh(new THREE.BoxGeometry(t.width - 0.1, 0.02, DEPTH * 0.9), toon(lighten(info.color, 0.15)));
    floorTint.position.set(cx, y0 + 0.01, 0);
    group.add(floorTint);
    const signW = Math.min(t.width - 0.3, 4.2);
    const sign = textPlane(`${info.emoji} ${t.name}`, { width: signW, height: 0.42, bg: '#ffffffee', fg: '#4a3b52' });
    sign.position.set(cx, y0 + h - 0.36, Z.backWall + 0.03);
    group.add(sign);
    this.props(t, group);
    this.group.add(group);
    this.rooms.push({
      tenant: t,
      box: new THREE.Box3(new THREE.Vector3(t.x, y0, -DEPTH / 2), new THREE.Vector3(t.x + t.width, y0 + FLOOR_H, DEPTH / 2)),
    });
  }

  /** A little furniture so each kind of Tenant is recognisable at a glance. */
  private props(t: Tenant, group: THREE.Group): void {
    const info = TENANTS[t.kind];
    const y0 = floorY(t.floor);
    const z = Z.room;
    const add = (x: number, w: number, h: number, d: number, color: number, y = 0, zz = z) => {
      const m = outlinedBox(w, h, d, toon(color));
      m.position.set(x, y0 + y + h / 2, zz);
      group.add(m);
    };
    const step = t.kind === 'cinema' ? 0.8 : 1.6;
    for (let x = t.x + 0.8; x < t.x + t.width - 0.4; x += step) {
      switch (t.kind) {
        case 'office':
          add(x, 0.9, 0.45, 0.5, 0xfdfdfd);
          add(x, 0.3, 0.22, 0.04, 0x4a5a7a, 0.45, z - 0.1);
          break;
        case 'residential':
          add(x, 0.8, 0.35, 0.6, darken(info.color, 0.2));
          add(x + 0.3, 0.2, 0.6, 0.2, 0x7cc576, 0);
          break;
        case 'hotel':
          add(x, 1, 0.3, 0.8, 0xffffff);
          add(x - 0.35, 0.25, 0.35, 0.8, darken(info.color, 0.3), 0.15);
          break;
        case 'restaurant':
          add(x, 0.6, 0.5, 0.6, 0xffffff);
          add(x, 0.18, 0.1, 0.18, 0xff8a65, 0.5);
          break;
        case 'shopping':
          add(x, 1, 1.1, 0.35, darken(info.color, 0.2), 0, -DEPTH / 2 + 0.25);
          add(x, 0.25, 0.25, 0.25, 0xff8fab, 1.1, -DEPTH / 2 + 0.25);
          break;
        case 'clinic':
          add(x, 1, 0.35, 0.5, 0xffffff);
          add(x, 0.4, 0.1, 0.06, 0xe0524f, 0.9, Z.backWall + 0.05);
          break;
        case 'cinema':
          add(x, 0.5, 0.45, 0.5, 0xb03a48);
          break;
        case 'gym':
          add(x, 0.9, 0.25, 0.35, 0x4a4a5a);
          add(x, 0.08, 0.08, 0.7, 0x2b2433, 0.6);
          break;
        case 'deck':
          add(x, 0.4, 0.6, 0.2, 0x6aa9d8);
          break;
        case 'street':
          add(x, 0.9, 1.7, 0.06, 0xbfe6ff, 0, Z.backWall + 0.05);
          break;
        case 'metro':
          add(x, 1.4, 0.12, 0.6, 0x5a5a6a, 0, -DEPTH / 2 + 0.35);
          add(x, 1.2, 0.8, 0.5, 0x7fc8a9, 0.12, -DEPTH / 2 + 0.35);
          break;
        case 'garage':
          add(x, 1.2, 0.5, 0.7, [0xe0524f, 0x8fd3ff, 0xffd37a, 0xffffff][Math.floor(x) % 4]);
          break;
      }
    }
    if (t.kind === 'cinema') {
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(t.width * 0.7, 1.1), toon(0xfff6d0, { emissive: 0x332a10 }));
      screen.position.set(t.x + t.width / 2, y0 + 1.25, Z.backWall + 0.02);
      group.add(screen);
    }
  }
}
