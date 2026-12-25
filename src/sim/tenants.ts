/** Every kind of Tenant, keyed by the letter used to draw Buildings in scenarios.ts. */
export type TenantKind =
  | 'office'
  | 'residential'
  | 'hotel'
  | 'restaurant'
  | 'shopping'
  | 'clinic'
  | 'cinema'
  | 'gym'
  | 'deck'
  | 'street'
  | 'metro'
  | 'garage';

export interface TenantInfo {
  kind: TenantKind;
  letter: string;
  name: string;
  emoji: string;
  /** Share of this Tenant's Passengers who are Wheelbound. */
  wheelbound: number;
  /** Passengers enter and leave the Building here. */
  ingress: boolean;
  /** Relative share of arrivals per Cell, for an Ingress. */
  ingressWeight: number;
  color: number;
  names: string[];
  /** One line on how its Traffic Demand behaves. */
  pattern: string;
}

export const TENANTS: Record<TenantKind, TenantInfo> = {
  office: {
    kind: 'office', letter: 'O', name: 'Office', emoji: '💼', wheelbound: 0.05, ingress: false, ingressWeight: 0,
    color: 0x9fc4e8, names: ['Kumo Corp', 'Pixel & Co', 'Sakura Design', 'Blue Note Ltd', 'Hoshi Labs', 'Neko Systems', 'Paper Crane Inc', 'Mochi Media'],
    pattern: 'Arrives 8–9, out for lunch, leaves 17–19.',
  },
  residential: {
    kind: 'residential', letter: 'H', name: 'Homes', emoji: '🏠', wheelbound: 0.15, ingress: false, ingressWeight: 0,
    color: 0xf4c7a1, names: ['Maple Flats', 'Hinoki Homes', 'Sunny Suites', 'Willow Court', 'Lantern Lofts', 'Ivy Residences'],
    pattern: 'Leaves in the morning, home in the evening, strollers all day.',
  },
  hotel: {
    kind: 'hotel', letter: 'T', name: 'Hotel', emoji: '🛎', wheelbound: 0.3, ingress: false, ingressWeight: 0,
    color: 0xd9b8f0, names: ['Hotel Tsuki', 'The Pearl', 'Starlight Inn', 'Hotel Komorebi'],
    pattern: 'Check-out late morning, check-in afternoon. Lots of luggage.',
  },
  restaurant: {
    kind: 'restaurant', letter: 'R', name: 'Restaurant', emoji: '🍜', wheelbound: 0.1, ingress: false, ingressWeight: 0,
    color: 0xffb3a0, names: ['Ramen Ren', 'Café Hanami', 'Curry Corner', 'Bento Box', 'Sushi Kaze', 'Pancake Paradise'],
    pattern: 'Lunch and dinner peaks; feeds the rest of the Building.',
  },
  shopping: {
    kind: 'shopping', letter: 'S', name: 'Shops', emoji: '🛍', wheelbound: 0.35, ingress: false, ingressWeight: 0,
    color: 0xffd98f, names: ['Kawaii Mart', 'Book Nook', 'Plant Parlour', 'Gadget Garden', 'Fashion Fox', 'Toy Tanuki'],
    pattern: 'Steady from 10 to 21. Trolleys and strollers.',
  },
  clinic: {
    kind: 'clinic', letter: 'C', name: 'Clinic', emoji: '🩺', wheelbound: 0.5, ingress: false, ingressWeight: 0,
    color: 0xa8e6cf, names: ['Hikari Clinic', 'Gentle Care', 'Green Cross Health', 'Smile Dental'],
    pattern: 'Steady from 9 to 17. Half arrive on wheels.',
  },
  cinema: {
    kind: 'cinema', letter: 'M', name: 'Cinema', emoji: '🎬', wheelbound: 0.1, ingress: false, ingressWeight: 0,
    color: 0xc7a0e8, names: ['Kino Kirara', 'Moonbeam Pictures', 'Popcorn Palace'],
    pattern: 'Everyone arrives just before a showtime and leaves at once.',
  },
  gym: {
    kind: 'gym', letter: 'G', name: 'Gym', emoji: '🏋', wheelbound: 0.05, ingress: false, ingressWeight: 0,
    color: 0xff9fb8, names: ['Genki Gym', 'Flex Fox Fitness', 'Bounce Studio'],
    pattern: 'Before work, at lunch and after work.',
  },
  deck: {
    kind: 'deck', letter: 'V', name: 'Observation Deck', emoji: '🔭', wheelbound: 0.2, ingress: false, ingressWeight: 0,
    color: 0x8fd3ff, names: ['Sky Deck', 'Cloud Nine View', 'Starwatch Terrace'],
    pattern: 'Busy all afternoon, packed at sunset.',
  },
  street: {
    kind: 'street', letter: 'E', name: 'Street Entrance', emoji: '🚪', wheelbound: 0.1, ingress: true, ingressWeight: 1,
    color: 0xe8e0d0, names: ['Main Entrance', 'Side Entrance', 'Plaza Doors'],
    pattern: 'Where most people come and go.',
  },
  metro: {
    kind: 'metro', letter: 'U', name: 'Metro Station', emoji: '🚇', wheelbound: 0.15, ingress: true, ingressWeight: 1.6,
    color: 0x7fc8a9, names: ['Hoshizora Station', 'Line 3 Concourse', 'Central Metro'],
    pattern: 'A crowd steps off every time a train arrives.',
  },
  garage: {
    kind: 'garage', letter: 'P', name: 'Parking Garage', emoji: '🅿', wheelbound: 0.25, ingress: true, ingressWeight: 1.2,
    color: 0xb0b6c8, names: ['Car Park', 'Visitor Parking', 'Basement Parking'],
    pattern: 'Drivers with trolleys and strollers; extra Wheelbound.',
  },
};

export const TENANT_BY_LETTER: Record<string, TenantKind> = Object.fromEntries(
  Object.values(TENANTS).map((t) => [t.letter, t.kind]),
);
