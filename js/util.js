// Small, dependency-free helpers shared by the store, the logic modules and the pages.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const sum = (list, pick = x => x) => list.reduce((total, item) => total + (Number(pick(item)) || 0), 0);
export const pct = (part, whole) => (whole > 0 ? clamp(Math.round((part / whole) * 100), 0, 100) : 0);

/** Local calendar date as YYYY-MM-DD (never UTC, so "today" matches the user's clock). */
export function dateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const todayKey = () => dateKey(new Date());

/** Parses YYYY-MM-DD as a local date. */
export function parseKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(key, days) {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}
export const daysBetween = (fromKey, toKey) => Math.round((parseKey(toKey) - parseKey(fromKey)) / 86400000);
export const monthKey = (key = todayKey()) => String(key).slice(0, 7);
export function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
/** Monday-based start of the week containing the date. */
export function weekStart(key) {
  const d = parseKey(key);
  const offset = (d.getDay() + 6) % 7;
  return addDays(key, -offset);
}

export function fmtDate(key, opts = { month: 'short', day: 'numeric' }) {
  if (!key) return '';
  const d = parseKey(key);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? opts : { ...opts, year: 'numeric' });
}
/** "18:30" the way the user's device writes times. */
export function fmtTime(time) {
  const [h, m] = String(time).split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function fmtMonth(month) {
  return parseKey(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
/** "Today", "Tomorrow", "Yesterday", "In 3 days", "2 days ago" or a date. */
export function relDay(key, today = todayKey()) {
  if (!key) return '';
  const diff = daysBetween(today, key);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < -1 && diff > -7) return `${-diff} days ago`;
  return fmtDate(key);
}
export function fmtMoney(amount, currency = 'USD') {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount) || 0);
  } catch {
    return `${currency} ${(Number(amount) || 0).toFixed(2)}`;
  }
}
export const fmtNumber = n => new Intl.NumberFormat().format(Math.round(Number(n) || 0));
/** The same with up to two decimals, for weights like 72.5. */
export const fmtExact = n => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(n) || 0);
export function fmtMinutes(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export function debounce(fn, wait = 300) {
  let timer;
  const run = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  run.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  return run;
}

/** Case-insensitive "does any field contain the query" test. */
export const matches = (query, ...fields) => {
  const q = query.trim().toLowerCase();
  return !q || fields.some(f => String(f ?? '').toLowerCase().includes(q));
};
