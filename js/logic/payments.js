// Finding payments in everything that was ever logged.
import { addMonths, monthKey, sum } from '../util.js';

const plain = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const amountOf = t => Number(t.amount) || 0;

/** "R1 250,50" and "1,250.50" → 1250.5; null if it is not an amount. */
function amountIn(text) {
  const s = text.replace(/^[^\d]{1,3}(?=\d)/, '');
  if (!/^\d+([ ,]\d{3})*([.,]\d{1,2})?$/.test(s)) return null;
  return Number(s.replace(/[ ,](?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
}

export const PERIODS = { all: 'Any time', month: 'This month', three: 'Last 3 months', year: 'This year', last: 'Last year', own: 'Choose dates' };
export function periodDates(period, today, own = {}) {
  const year = Number(today.slice(0, 4));
  switch (period) {
    case 'month': return [`${monthKey(today)}-01`, null];
    case 'three': return [`${addMonths(monthKey(today), -2)}-01`, null];
    case 'year': return [`${year}-01-01`, null];
    case 'last': return [`${year - 1}-01-01`, `${year - 1}-12-31`];
    case 'own': return [own.from || null, own.to || null];
    default: return [null, null];
  }
}

/**
 * Payments that fit, newest first. Every word of `text` must be in the description, the category or, for a number, the amount:
 * "250" finds 250.00 up to 250.99, and "250.50" only that.
 */
export function findPayments(transactions, { text = '', type = '', category = '', from = null, to = null, min = null, max = null, sort = 'new' } = {}) {
  const whole = amountIn(text.trim());
  const words = (whole !== null ? [text.trim()] : text.split(/\s+/).filter(Boolean)).map(w => ({ word: plain(w), amount: amountIn(w), exact: /[.,]\d{1,2}$/.test(w) }));
  const fits = t => words.every(({ word, amount, exact }) => plain(t.note).includes(word) || plain(t.category).includes(word)
    || (amount !== null && (exact ? Math.abs(amountOf(t) - amount) < 0.005 : Math.floor(amountOf(t) + 1e-9) === amount)));
  const list = transactions.filter(t => (!type || t.type === type) && (!category || (t.category || 'Other') === category)
    && (!from || t.date >= from) && (!to || t.date <= to) && (min === null || amountOf(t) >= min) && (max === null || amountOf(t) <= max) && fits(t));
  const newest = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  return list.sort(sort === 'big' ? (a, b) => amountOf(b) - amountOf(a) || newest(a, b) : sort === 'old' ? (a, b) => -newest(a, b) : newest);
}

export function totalsOf(list) {
  const cents = v => Math.round(v * 100) / 100;
  const [out, into] = ['expense', 'income'].map(type => list.filter(t => t.type === type));
  const months = new Set(list.map(t => monthKey(t.date))).size;
  return { count: list.length, out: cents(sum(out, amountOf)), into: cents(sum(into, amountOf)), outs: out.length, ins: into.length, months };
}
