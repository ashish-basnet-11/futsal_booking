import type { Court, CourtDay, Slot, Venue } from '@/lib/api';

export type Place = { latitude: number; longitude: number };

/** A futsal with what's free there on the chosen day, and at the chosen hour if there is one. */
export type Offer = {
  venue: Venue;
  place: Place | null;
  courts: { court: Court; slots: Slot[] }[];
  /** Free slots that match the chosen hour, cheapest first. */
  matches: { courtId: string; slot: Slot }[];
  /** False until the day's slots have loaded. */
  ready: boolean;
  km: number | null;
};

export const hourOf = (slot: Slot) => Number(slot.startsAt.slice(11, 13));

export function placeOf(venue: { latitude: number | null; longitude: number | null }): Place | null {
  const { latitude, longitude } = venue;
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

/** Nearest first once we know where the player is, otherwise by name. Futsals without a pin go last. */
export function findOffers(venues: Venue[], days: CourtDay[] | undefined, hour: number | null, me: Place | null) {
  const offers = venues.map((venue): Offer => {
    const courts = venue.courts.map((court) => ({
      court,
      slots: days?.find((d) => d.courtId === court.id)?.slots ?? [],
    }));
    const matches = courts
      .flatMap(({ court, slots }) => slots.map((slot) => ({ courtId: court.id, slot })))
      .filter(({ slot }) => slot.available && (hour === null || hourOf(slot) === hour))
      .sort((a, b) => a.slot.pricePaisa - b.slot.pricePaisa);
    const place = placeOf(venue);
    return { venue, place, courts, matches, ready: days !== undefined, km: me && place && distanceKm(me, place) };
  });
  // The API already sorts by name, and sorting keeps that order for ties.
  return offers.sort((a, b) => (me ? (a.km ?? Infinity) - (b.km ?? Infinity) || 0 : 0));
}

/** Every hour in which a slot starts somewhere that day and hasn't started yet. */
export function hoursIn(days: CourtDay[] | undefined, now = Date.now()) {
  const slots = days?.flatMap((d) => d.slots).filter((s) => Date.parse(s.startsAt) > now) ?? [];
  return [...new Set(slots.map(hourOf))].sort((a, b) => a - b);
}

/** In a straight line, so the way there is longer. */
export function distanceKm(a: Place, b: Place) {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * 6371;
}

export function formatDistance(km: number) {
  if (km < 0.95) return `${Math.max(1, Math.round(km * 10)) * 100} m away`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
}
