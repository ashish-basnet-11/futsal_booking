import { Linking } from 'react-native';

import type { Booking } from '@/lib/api';

/** Opens the route to the futsal in Google Maps: the app on phones that have it, otherwise the website. */
export function openDirections({ latitude, longitude }: Booking) {
  void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`);
}

export const hasDirections = (booking: Booking) =>
  booking.status === 'Confirmed' && booking.latitude !== null && booking.longitude !== null;
