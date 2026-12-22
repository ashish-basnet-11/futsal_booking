import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type Court = { id: string; name: string; basePricePaisa: number };
export type Venue = {
  id: string;
  name: string;
  address: string;
  opensAt: string;
  closesAt: string;
  courts: Court[];
};
export type Slot = { startsAt: string; endsAt: string; pricePaisa: number; available: boolean };
export type Booking = {
  id: string;
  courtId: string;
  courtName: string;
  venueName: string;
  startsAt: string;
  endsAt: string;
  status: 'Held' | 'Confirmed' | 'Cancelled' | 'Expired';
  holdExpiresAt: string | null;
  pricePaisa: number;
};

function findApiUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // On a phone, "localhost" is the phone itself. In development the API runs on the
  // same computer as Expo, so reuse the address the phone loaded the app from.
  const host = Platform.OS === 'web' ? undefined : Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:5080`;
}

const API_URL = findApiUrl();

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL + path, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("Can't reach the booking server. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new ApiError(problem?.detail ?? 'Something went wrong. Try again.', response.status);
  }
  return response.json();
}

// TEMPORARY: the API trusts this header until real login replaces it.
const as = (playerId: string) => ({ 'X-User-Id': playerId });

export const getVenues = (signal?: AbortSignal) => request<Venue[]>('/venues', { signal });

export const getSlots = (courtId: string, date: string, signal?: AbortSignal) =>
  request<Slot[]>(`/courts/${encodeURIComponent(courtId)}/slots?date=${date}`, { signal });

export const getMyBookings = (playerId: string, signal?: AbortSignal) =>
  request<Booking[]>('/bookings/mine', { headers: as(playerId), signal });

export const holdSlot = (playerId: string, courtId: string, startsAt: string) =>
  request<Booking>('/bookings', {
    method: 'POST',
    headers: { ...as(playerId), 'Content-Type': 'application/json' },
    body: JSON.stringify({ courtId, startsAt }),
  });
