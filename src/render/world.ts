/**
 * World coordinates for the 3D view. One Cell is 1 unit wide; Floor 0's
 * walking surface is at y = 0; the Building's front face is at z = DEPTH / 2.
 */
export const FLOOR_H = 2.4;
export const DEPTH = 2.6;
export const SLAB = 0.14;

/** Walking surface of a (possibly fractional) Floor. */
export function floorY(floor: number): number {
  return floor * FLOOR_H;
}

/** Where a Lift car's floor sits for a car at `pos` Floors: exactly on the landing at integer positions. */
export function carY(pos: number): number {
  return floorY(pos);
}

/** Depth bands, back to front. */
export const Z = {
  backWall: -DEPTH / 2 + 0.05,
  room: -DEPTH / 2 + 0.4,
  transport: 0,
  people: 0.75,
  front: DEPTH / 2,
};

/** Width of a Lift car within its Cell; the rest of the Cell holds the Stop Rail. */
export const CAR_W = 0.7;
export const RAIL_X = 0.86;
