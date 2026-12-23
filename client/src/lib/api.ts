import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type Court = { id: string; name: string; basePricePaisa: number };
export type Venue = {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  opensAt: string;
  closesAt: string;
  /** The first one is the cover. */
  photoIds: string[];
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
  status: 'Held' | 'Confirmed' | 'Cancelled' | 'Expired' | 'Declined';
  holdExpiresAt: string | null;
  pricePaisa: number;
  /** While held, the futsal still has to accept. */
  payAtVenue: boolean;
  /** Paid, but the hour couldn't be kept. */
  refundDue: boolean;
  /** Where the futsal is, for directions. */
  latitude: number | null;
  longitude: number | null;
};

export type User = { id: string; name: string; email: string; role: 'Player' | 'Owner'; isAdmin: boolean; phone: string | null };
export type Login = { user: User; token: string | null };

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
/** A price that replaces the standard one at certain times. A null day means every day. */
export type PricingRule = { day: Weekday | null; startsAt: string; endsAt: string; pricePaisa: number };
export type VenueDetails = Omit<Venue, 'id' | 'courts' | 'photoIds'> & { contactPhone: string | null };
/** Players only see approved futsals. */
export type VenueStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';
export type CourtDetails = { name: string; basePricePaisa: number; pricingRules: PricingRule[] };
export type OwnedCourt = CourtDetails & { id: string };
export type OwnedVenue = VenueDetails & {
  id: string;
  photoIds: string[];
  courts: OwnedCourt[];
  status: VenueStatus;
  statusReason: string | null;
  /** Sent back when saving, so changes made by someone else in the meantime aren't undone. */
  revision: number;
};
export type ScheduledBooking = {
  id: string;
  startsAt: string;
  endsAt: string;
  /** Blocked hours were taken by the owner, so they have no player and no price. */
  status: 'Held' | 'Confirmed' | 'Blocked';
  pricePaisa: number;
  playerName: string | null;
  /** Only for players who pay at the futsal. */
  playerPhone: string | null;
  payAtVenue: boolean;
  note: string | null;
};
export type BookingRequest = {
  id: string;
  venueName: string;
  courtName: string;
  startsAt: string;
  endsAt: string;
  pricePaisa: number;
  answerBy: string;
  playerName: string;
  playerPhone: string | null;
};
export type Gateway = 'Khalti' | 'Esewa';
export type PaymentStatus = 'Initiated' | 'Completed' | 'Failed' | 'RefundDue' | 'Refunded';
export type RefundDue = {
  id: string;
  gateway: Gateway;
  gatewayTransactionId: string;
  amountPaisa: number;
  paidAt: string;
  venueName: string;
  playerName: string;
  playerEmail: string;
};
export type FreeSlot = Omit<Slot, 'available'>;
export type HourToBlock = { courtId: string; startsAt: string };
export type CourtSchedule = { id: string; name: string; bookings: ScheduledBooking[]; freeSlots: FreeSlot[] };

export type VenueToReview = { id: string; name: string; address: string; submittedAt: string; ownerName: string };
export type VenueReview = {
  id: string;
  decision: VenueStatus;
  reason: string | null;
  note: string | null;
  createdAt: string;
  reviewerName: string;
  /** The details as they were when this was decided. */
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
};
export type VenueForReview = Venue & {
  contactPhone: string | null;
  status: VenueStatus;
  submittedAt: string;
  revision: number;
  owner: { name: string; email: string; createdAt: string };
  history: VenueReview[];
  /** Other futsals with the same name, or in almost the same place. */
  similar: {
    id: string;
    name: string;
    address: string;
    status: VenueStatus;
    ownerName: string;
    sameName: boolean;
    metres: number | null;
  }[];
};
export type Decision = { decision: VenueStatus; reason: string; note: string; revision: number };

/** Something on the map. `isVenue` is false for areas, streets and landmarks. */
export type FoundPlace = { name: string; address: string; latitude: number; longitude: number; isVenue: boolean };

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
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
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
  // Some answers are only a status, without a body.
  const text = await response.text();
  return text ? JSON.parse(text) : (undefined as T);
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

export const cancelHold = (bookingId: string) =>
  request<void>(`/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: 'POST' });

export const askToPayAtFutsal = (bookingId: string, phone: string) =>
  request<void>(`/bookings/${encodeURIComponent(bookingId)}/pay-at-futsal`, { method: 'POST', body: JSON.stringify({ phone }) });

/** The gateways that are set up, and whether they only take test money. */
export const getGateways = (signal?: AbortSignal) => request<{ gateways: Gateway[]; test: boolean }>('/payments/gateways', { signal });

/** Answers with the page where the player pays. */
export const startPayment = (bookingId: string, gateway: Gateway) =>
  request<{ id: string; url: string }>(`/bookings/${encodeURIComponent(bookingId)}/payments`, {
    method: 'POST',
    body: JSON.stringify({ gateway, client }),
  });

/** Makes the server ask the gateway how the payment went. */
export const checkPayment = (id: string, signal?: AbortSignal) =>
  request<{ status: PaymentStatus }>(`/payments/${encodeURIComponent(id)}/check`, { method: 'POST', signal });

export const getRequests = (signal?: AbortSignal) => request<BookingRequest[]>('/owner/requests', { signal });

export const acceptBooking = (id: string) => request<void>(`/owner/bookings/${encodeURIComponent(id)}/accept`, { method: 'POST' });

export const declineBooking = (id: string) => request<void>(`/owner/bookings/${encodeURIComponent(id)}/decline`, { method: 'POST' });

export const getRefundsDue = (signal?: AbortSignal) => request<RefundDue[]>('/admin/refunds', { signal });

export const markRefunded = (id: string) => request<void>(`/admin/refunds/${encodeURIComponent(id)}/done`, { method: 'POST' });

export const getOwnedVenues = (signal?: AbortSignal) => request<OwnedVenue[]>('/owner/venues', { signal });

export const addVenue = (venue: VenueDetails) =>
  request<{ id: string }>('/owner/venues', { method: 'POST', body: JSON.stringify(venue) });

export const updateVenue = (id: string, venue: VenueDetails & { revision: number }) =>
  request<{ status: VenueStatus }>(`/owner/venues/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(venue) });

export const addCourt = (venueId: string, court: CourtDetails) =>
  request<{ id: string }>(`/owner/venues/${encodeURIComponent(venueId)}/courts`, {
    method: 'POST',
    body: JSON.stringify(court),
  });

export const updateCourt = (id: string, court: CourtDetails) =>
  request<void>(`/owner/courts/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(court) });

export const MAX_PHOTOS = 5;
const MAX_PHOTO_MB = 15;

export const photoUrl = (id: string, size: 'small' | 'large') => `${API_URL}/photos/${id}/${size}`;

export async function addPhoto(venueId: string, photo: Blob) {
  // The server checks this too, but only once part of the photo has been sent.
  if (photo.size > MAX_PHOTO_MB * 1024 * 1024) throw new ApiError(`That photo is over ${MAX_PHOTO_MB} MB. Choose a smaller one.`, 413);
  return request<{ id: string }>(`/owner/venues/${encodeURIComponent(venueId)}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: photo,
  });
}

/** Needs every photo of the futsal, in the new order. */
export const arrangePhotos = (venueId: string, photoIds: string[]) =>
  request<void>(`/owner/venues/${encodeURIComponent(venueId)}/photos`, { method: 'PUT', body: JSON.stringify({ photoIds }) });

export const removePhoto = (id: string) => request<void>(`/owner/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const removePhotoAsAdmin = (id: string) => request<void>(`/admin/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getSchedule = (venueId: string, date: string, signal?: AbortSignal) =>
  request<CourtSchedule[]>(`/owner/venues/${encodeURIComponent(venueId)}/schedule?date=${date}`, { signal });

export const blockHours = (venueId: string, hours: HourToBlock[], note: string) =>
  request<void>(`/owner/venues/${encodeURIComponent(venueId)}/blocks`, { method: 'POST', body: JSON.stringify({ hours, note }) });

export const openHour = (blockId: string) =>
  request<void>(`/owner/blocks/${encodeURIComponent(blockId)}`, { method: 'DELETE' });

export const getVenuesToReview = (status: VenueStatus, signal?: AbortSignal) =>
  request<VenueToReview[]>(`/admin/venues?status=${status}`, { signal });

export const getVenueForReview = (id: string, signal?: AbortSignal) =>
  request<VenueForReview>(`/admin/venues/${encodeURIComponent(id)}`, { signal });

export const reviewVenue = (id: string, decision: Decision) =>
  request<void>(`/admin/venues/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify(decision) });

export const placePin = (id: string, pin: { latitude: number; longitude: number; revision: number }) =>
  request<void>(`/admin/venues/${encodeURIComponent(id)}/pin`, { method: 'PUT', body: JSON.stringify(pin) });

export const findPlaces = (query: string) => request<FoundPlace[]>(`/places?q=${encodeURIComponent(query.trim())}`);
