export type TenantId = 'lobby' | 'office' | 'residential' | 'restaurant' | 'hotel' | 'skylobby';

export interface Tenant {
  id: TenantId;
  name: string;
  /** Occupants per Floor of this Tenant. */
  population: number;
  /** Patience in Game Seconds of Passengers belonging to this Tenant. */
  patience: number;
}

export const TENANTS: Record<TenantId, Tenant> = {
  lobby: { id: 'lobby', name: 'Lobby', population: 0, patience: 30 },
  skylobby: { id: 'skylobby', name: 'Sky Lobby', population: 0, patience: 30 },
  office: { id: 'office', name: 'Office', population: 5, patience: 45 },
  residential: { id: 'residential', name: 'Residential', population: 4, patience: 60 },
  restaurant: { id: 'restaurant', name: 'Restaurant', population: 2, patience: 40 },
  hotel: { id: 'hotel', name: 'Hotel', population: 4, patience: 38 },
};
