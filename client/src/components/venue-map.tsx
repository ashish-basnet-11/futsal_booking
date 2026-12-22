import type { Offer, Place } from '@/lib/futsals';

export type VenueMapProps = {
  offers: Offer[];
  selectedId: string | null;
  me: Place | null;
  /** How much of the bottom is covered by the sheet, so the map centres on the part you can see. */
  covered: number;
  onSelect: (venueId: string) => void;
};

/** The map only runs in browsers so far. The Android map needs a development build, so phones show the list. */
export const hasMap = false;

export function VenueMap(_: VenueMapProps) {
  return null;
}
