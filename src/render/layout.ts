/** World geometry. Floor 0's floor line is y = 0; higher Floors have negative y. */
export const FLOOR_H = 60;
export const STAIR_W = 46;
export const ROOM_LEFT_W = 300;
export const WAIT_W = 150;
export const SLOT_W = 66;
export const ROOM_RIGHT_W = 230;
export const ROOF_H = 70;
export const STREET_H = 90;

export class Layout {
  readonly floors: number;
  readonly slots: number;

  constructor(floors: number, slots: number) {
    this.floors = floors;
    this.slots = slots;
  }

  get width(): number {
    return STAIR_W + ROOM_LEFT_W + WAIT_W + this.slots * SLOT_W + ROOM_RIGHT_W;
  }

  get height(): number {
    return this.floors * FLOOR_H;
  }

  floorY(f: number): number {
    return -f * FLOOR_H;
  }

  get stairX(): number {
    return 0;
  }

  get roomLeftX(): number {
    return STAIR_W;
  }

  get waitX(): number {
    return STAIR_W + ROOM_LEFT_W;
  }

  get coreX(): number {
    return this.waitX + WAIT_W;
  }

  slotX(slot: number): number {
    return this.coreX + slot * SLOT_W;
  }

  get roomRightX(): number {
    return this.coreX + this.slots * SLOT_W;
  }

  /** World point → { floor, slot } (slot is -1 outside the core). */
  hit(x: number, y: number): { floor: number; slot: number } {
    const floor = Math.floor(-y / FLOOR_H);
    const slot = x >= this.coreX && x < this.roomRightX ? Math.floor((x - this.coreX) / SLOT_W) : -1;
    return { floor, slot };
  }
}
