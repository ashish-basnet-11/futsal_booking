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
export type CourtDay = { courtId: string; slots: Slot[] };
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

export type User = { id: string; name: string; email: string; role: 'Player' | 'Owner' };
export type Login = { user: User; token: string | null };

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
/** A price that replaces the standard one at certain times. A null day means every day. */
export type PricingRule = { day: Weekday | null; startsAt: string; endsAt: string; pricePaisa: number };
export type VenueDetails = { name: string; address: string; opensAt: string; closesAt: string };
export type CourtDetails = { name: string; basePricePaisa: number; pricingRules: PricingRule[] };
export type OwnedCourt = CourtDetails & { id: string };
export type OwnedVenue = VenueDetails & { id: string; courts: OwnedCourt[] };
export type ScheduledBooking = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'Held' | 'Confirmed';
  pricePaisa: number;
  playerName: string;
};
export type CourtSchedule = { id: string; name: string; bookings: ScheduledBooking[] };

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

const client = Platform.OS === 'web' ? 'Web' : 'Native';
let token: string | null = null;
let loggedOut = () => {};

/** Phones only. On the web the browser sends the login cookie by itself. */
export function setToken(value: string | null) {
  token = value;
}

/** Called when the server says the login is no longer valid. */
export function onLoggedOut(callback: () => void) {
  loggedOut = callback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(API_URL + path, { ...init, headers, credentials: 'include' });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("Can't reach the booking server. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    // A wrong password is also a 401, but it says nothing about an existing login.
    const loginEnded = response.status === 401 && path !== '/auth/login';
    if (loginEnded) loggedOut();
    throw new ApiError(
      problem?.detail ?? (loginEnded ? 'Log in to continue.' : 'Something went wrong. Try again.'),
      response.status,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const getMe = () => request<User>('/auth/me');

export const login = (email: string, password: string) =>
  request<Login>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, client }) });

export const register = (name: string, email: string, password: string) =>
  request<Login>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password, client }) });

export const logout = () => request<void>('/auth/logout', { method: 'POST' });

export const getVenues = (signal?: AbortSignal) => request<Venue[]>('/venues', { signal });

export const getSlots = (courtId: string, date: string, signal?: AbortSignal) =>
  request<Slot[]>(`/courts/${encodeURIComponent(courtId)}/slots?date=${date}`, { signal });

export const getAllSlots = (date: string, signal?: AbortSignal) =>
  request<CourtDay[]>(`/slots?date=${date}`, { signal });

export const getMyBookings = (signal?: AbortSignal) => request<Booking[]>('/bookings/mine', { signal });

export const holdSlot = (courtId: string, startsAt: string) =>
  request<Booking>('/bookings', { method: 'POST', body: JSON.stringify({ courtId, startsAt }) });

export const getOwnedVenues = (signal?: AbortSignal) => request<OwnedVenue[]>('/owner/venues', { signal });

export const addVenue = (venue: VenueDetails) =>
  request<{ id: string }>('/owner/venues', { method: 'POST', body: JSON.stringify(venue) });

export const updateVenue = (id: string, venue: VenueDetails) =>
  request<void>(`/owner/venues/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(venue) });

export const addCourt = (venueId: string, court: CourtDetails) =>
  request<{ id: string }>(`/owner/venues/${encodeURIComponent(venueId)}/courts`, {
    method: 'POST',
    body: JSON.stringify(court),
  });

export const updateCourt = (id: string, court: CourtDetails) =>
  request<void>(`/owner/courts/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(court) });

export const getSchedule = (venueId: string, date: string, signal?: AbortSignal) =>
  request<CourtSchedule[]>(`/owner/venues/${encodeURIComponent(venueId)}/schedule?date=${date}`, { signal });
