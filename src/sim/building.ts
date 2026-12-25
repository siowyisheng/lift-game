import { TENANTS, TENANT_BY_LETTER, type TenantKind } from './tenants';

/** One Tenant in the Building: a run of Cells on one Floor. */
export interface Tenant {
  id: number;
  kind: TenantKind;
  name: string;
  floor: number;
  x: number;
  width: number;
}

/** What a Cell holds before the player builds anything. */
export const CIRCULATION = -1;
export const SOLID = -2;

export interface Building {
  /** Floor number of the lowest Floor (negative for basements); the Lobby is 0. */
  lowest: number;
  highest: number;
  width: number;
  tenants: Tenant[];
  /** cells[floor - lowest][x]: a Tenant id, CIRCULATION or SOLID. */
  cells: number[][];
}

/**
 * Parse a Building drawn as text, top Floor first. Each character is a Cell:
 * '.' is Circulation Space, '#' is solid structure, and a letter is a Tenant
 * (see TENANTS). A run of the same character is one Tenant; switch between
 * upper and lower case to put two Tenants of a kind side by side.
 */
export function parseBuilding(rows: readonly string[], lowest: number): Building {
  const width = rows[0].length;
  const tenants: Tenant[] = [];
  const used = new Map<TenantKind, number>();
  const cells: number[][] = [];
  const highest = lowest + rows.length - 1;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.length !== width) throw new Error(`Row ${i} is ${row.length} wide, expected ${width}: "${row}"`);
    const floor = highest - i;
    const line: number[] = [];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch === '.') line.push(CIRCULATION);
      else if (ch === '#') line.push(SOLID);
      else {
        const kind = TENANT_BY_LETTER[ch.toUpperCase()];
        if (!kind) throw new Error(`Unknown Tenant letter "${ch}"`);
        if (x > 0 && row[x - 1] === ch) {
          const t = tenants[line[x - 1]];
          t.width += 1;
          line.push(t.id);
        } else {
          const n = used.get(kind) ?? 0;
          used.set(kind, n + 1);
          const names = TENANTS[kind].names;
          const name = names[n % names.length] + (n >= names.length ? ` ${Math.floor(n / names.length) + 1}` : '');
          const t: Tenant = { id: tenants.length, kind, name, floor, x, width: 1 };
          tenants.push(t);
          line.push(t.id);
        }
      }
    }
    cells.push(line);
  }
  return { lowest, highest, width, tenants, cells };
}

export function floorName(floor: number): string {
  if (floor === 0) return 'G';
  return floor < 0 ? `B${-floor}` : String(floor);
}
