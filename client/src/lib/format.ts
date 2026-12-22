// The API sends times in Nepal time, like "2026-01-06T18:00:00+05:45". These helpers read the
// date and time straight from that text, so the phone's own timezone never changes what's shown.

const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The next `count` dates in Nepal, starting today, as "YYYY-MM-DD". */
export function upcomingDates(count: number, now = Date.now()) {
  return Array.from({ length: count }, (_, i) =>
    new Date(now + NEPAL_OFFSET_MS + i * 86_400_000).toISOString().slice(0, 10),
  );
}

export function dateParts(isoDate: string) {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return { weekday: DAYS[date.getUTCDay()], day: date.getUTCDate(), month: MONTHS[date.getUTCMonth()] };
}

export function formatDate(isoDate: string) {
  const { weekday, day, month } = dateParts(isoDate);
  return `${weekday}, ${day} ${month}`;
}

/** "6 PM" or "6:30 PM". Accepts "18:00:00" or a full timestamp. */
export function formatTime(value: string) {
  const [hour, minute] = (value.includes('T') ? value.slice(11) : value).split(':');
  const h = Number(hour);
  return `${h % 12 || 12}${minute === '00' ? '' : `:${minute}`} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "6 to 7 PM", or "11 AM to 12 PM" when it crosses noon. */
export function formatTimeRange(from: string, to: string) {
  const [start, end] = [formatTime(from), formatTime(to)];
  return `${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} to ${end}`;
}

export function formatRupees(paisa: number) {
  const [whole, fraction] = (paisa / 100).toFixed(2).split('.');
  // Nepali grouping: 1,50,000
  const grouped = whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');
  return `Rs ${grouped}${fraction === '00' ? '' : `.${fraction}`}`;
}

/** Reads a whole-rupee price like "1500" or "1,500". Returns null if it isn't one. */
export function parseRupees(text: string) {
  const digits = text.replace(/[,\s]/g, '');
  return /^\d{1,6}$/.test(digits) ? Number(digits) * 100 : null;
}

export function formatCountdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
