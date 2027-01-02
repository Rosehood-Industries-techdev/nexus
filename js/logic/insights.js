// What a month's spending says: regular payments, biggest shops, bank fees and anything out of the ordinary.
import { addDays, addMonths, daysBetween, monthKey, sum, todayKey } from '../util.js';
import { HINTS, remember, shopKey } from './statement.js';

const NOT_SHOPS = ['Savings', 'Bank fees', 'Cash'];
const MONTH = 30.44;
const amountOf = t => Number(t.amount) || 0;
const median = list => { const s = [...list].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const byDate = (a, b) => a.date.localeCompare(b.date);
function groupBy(list, keyOf) {
  const groups = new Map();
  for (const item of list) { const key = keyOf(item); if (!key) continue; if (groups.has(key)) groups.get(key).push(item); else groups.set(key, [item]); }
  return groups;
}

/* ---------- Names ---------- */
// Words that describe a kind of shop, so two places sharing one are not the same business.
const GENERIC = /^(pizza|burger|coffee|cafe|restaurant|supermarket|petrol|fuel|garage|parking|electricity|water|municipal\w*|airtime|fibre|pharmacy|doctor|dentist|hospital|medical|gym|rent|bond|levy|levies|game|school|university|college|tuition|hotel|lodge|savings?|investment|fees?)$/;
const hint = text => HINTS.find(([, pattern]) => pattern.test(text))?.[0];
/** Branches of a known chain count as one shop: "checkers sandton" and "checkers rosebank" are "checkers". */
export const chainKey = remember(note => {
  const key = shopKey(note);
  const first = key.split(' ')[0];
  return !GENERIC.test(first) && hint(first) && hint(first) === hint(key) ? first : key;
});
const title = s => s.split(' ').map(w => (/[aeiouy]/i.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w.toUpperCase())).join(' '); // KFC, DSTV
/** The newest wording, without card numbers. Names a bank wrote in capitals are calmed down. */
function nameOf(items, key) {
  const note = String(items.at(-1).note).replace(/\S*\d{3,}\S*/g, ' ').replace(/\s+/g, ' ').trim();
  if (items.length > 1 && !key.includes(' ') && new Set(items.map(t => shopKey(t.note))).size > 1) return title(key);
  return (note && note === note.toUpperCase() ? title(note.toLowerCase()) : note) || title(key);
}

/* ---------- Regular payments ---------- */
/** Eating out, groceries, fuel and rides are choices, even when they happen to fall once a month. */
const isHabit = t => ['Dining', 'Groceries'].includes(t.category) || (t.category === 'Transport' && hint(t.note.toLowerCase()) === 'Transport');
/** The bank's own date of a payment that came from, or was ticked off on, a statement. */
export const bankDate = t => String(t.bank || '').split('|')[1] || '';
/** The same day `count` months later, or the last day of a shorter month. */
export function monthsAfter(date, count) {
  const month = addMonths(monthKey(date), count);
  return addDays(`${month}-01`, Math.min(Number(date.slice(8)), daysBetween(`${month}-01`, `${addMonths(month, 1)}-01`)) - 1);
}
/** Payments that come back about once a month for about the same amount and have not stopped by `until`. With type 'income', the salary. */
export function regularPayments(transactions, until = todayKey(), { type = 'expense', hidden = [] } = {}) {
  const wanted = t => (type === 'income' ? t.category === 'Salary' : !NOT_SHOPS.includes(t.category) && !isHabit(t));
  // Someone who imports statements has nothing for the days since the last one. That is not the same as a bill that stopped.
  const covered = transactions.reduce((max, t) => { const d = bankDate(t); return d > max && d <= until ? d : max; }, '');
  const from = `${addMonths(monthKey(until), -6)}-01`;
  const items = transactions.filter(t => t.type === type && t.note && wanted(t) && t.date >= from && t.date <= until).sort(byDate);
  const found = [];
  for (const [key, all] of groupBy(items, t => shopKey(t.note))) {
    if (hidden.includes(key)) continue;
    const list = all.filter((t, i) => !i || t.date !== all[i - 1].date);
    const last = list.at(-1);
    if (list.length < (['Subscriptions', 'Salary'].includes(last.category) ? 2 : 3)) continue;
    const steady = list.slice(1).every((t, i) => {
      const days = daysBetween(list[i].date, t.date);
      const months = Math.round(days / MONTH);
      return (months === 1 || months === 2) && Math.abs(days - months * MONTH) <= 6; // one may be missing
    });
    const typical = median(list.map(amountOf));
    if (!steady || list.some(t => Math.abs(amountOf(t) - typical) > typical * 0.25)) continue;
    const known = last.bank && covered ? covered : until;
    let next = monthsAfter(last.date, 1);
    if (daysBetween(next, known) > 7 || daysBetween(last.date, until) > 75) continue; // it has stopped
    for (let k = 2; next < until && next > known; k += 1) next = monthsAfter(last.date, k); // probably paid, on the next statement
    const before = list.slice(0, -1).map(amountOf);
    const fixed = before.every(a => Math.abs(a - before[0]) < 0.005);
    const change = fixed ? amountOf(last) - before[0] : 0; // bills that differ every month have no "price"
    found.push({ key, name: nameOf(list, key), category: last.category, amount: amountOf(last), last: last.date, next, change: Math.abs(change) < 0.005 ? 0 : change, ids: all.map(t => t.id) });
  }
  return found.sort((a, b) => b.amount - a.amount);
}

/* ---------- The month as a whole ---------- */
/**
 * `today` limits a month that is still running, so it is compared with the same days of the month before.
 */
export function insights(transactions, month = monthKey(), today = todayKey(), { hidden = [] } = {}) {
  const running = month === monthKey(today);
  const end = running ? today : addDays(`${addMonths(month, 1)}-01`, -1);
  const spent = transactions.filter(t => t.type === 'expense' && t.category !== 'Savings' && t.date <= end);
  const now = spent.filter(t => monthKey(t.date) === month).sort(byDate);
  const total = sum(now, amountOf);

  const regular = regularPayments(transactions, end, { hidden });
  const regularIds = new Set(regular.flatMap(r => r.ids));

  const shops = [...groupBy(now.filter(t => t.note && !NOT_SHOPS.includes(t.category) && !regularIds.has(t.id)), t => chainKey(t.note))]
    .map(([key, items]) => ({ key, name: nameOf(items, key), total: sum(items, amountOf), count: items.length }))
    .sort((a, b) => b.total - a.total).slice(0, 5);

  const isFee = t => t.category === 'Bank fees';
  const yearFrom = `${addMonths(month, -11)}-01`;
  const fees = { month: sum(now.filter(isFee), amountOf), year: sum(spent.filter(t => isFee(t) && t.date >= yearFrom), amountOf), months: new Set(spent.filter(t => isFee(t) && t.date >= yearFrom).map(t => monthKey(t.date))).size };

  // Much more than usual for that shop, or for that category if the shop is new.
  const historyFrom = `${addMonths(month, -6)}-01`;
  const unusual = now.filter(t => !NOT_SHOPS.includes(t.category) && !regularIds.has(t.id)).map(t => {
    const past = spent.filter(p => p.date >= historyFrom && p.date < t.date);
    const same = t.note ? past.filter(p => p.note && chainKey(p.note) === chainKey(t.note)) : [];
    const list = same.length >= 4 ? same : t.category === 'Other' ? [] : past.filter(p => p.category === t.category);
    if (list.length < (same.length >= 4 ? 4 : 6)) return null;
    const usual = median(list.map(amountOf));
    return amountOf(t) >= usual * 2.5 && amountOf(t) >= total * 0.05 ? { tx: t, usual, of: same.length >= 4 ? 'shop' : 'category' } : null;
  }).filter(Boolean).sort((a, b) => amountOf(b.tx) - amountOf(a.tx)).slice(0, 3);

  const twice = [...groupBy(now.filter(t => t.note && !isFee(t)), t => `${t.date}|${amountOf(t).toFixed(2)}|${shopKey(t.note)}`).values()]
    .filter(items => items.length > 1).map(items => ({ tx: items[0], count: items.length })).slice(0, 3);

  // Compared with the month before, up to the same day while this month is still running.
  const lastMonth = addMonths(month, -1);
  const before = spent.filter(t => monthKey(t.date) === lastMonth);
  // With statements, this month is only known up to the last one.
  const recent = transactions.filter(t => t.date >= `${addMonths(month, -2)}-01` && t.date <= end);
  const upTo = running && recent.filter(t => t.bank).length > recent.length / 2 ? recent.map(t => t.date).sort().at(-1) : end;
  const cut = running ? before.filter(t => t.date.slice(8) <= upTo.slice(8)) : before;
  let compared = null;
  // The first month is often only partly there (a statement that starts on the 25th), so it is no fair comparison.
  const complete = transactions.some(t => t.date <= `${lastMonth}-05`);
  if (before.length && now.length && complete) {
    const was = sum(cut, amountOf);
    const categories = [...new Set([...now, ...cut].map(t => t.category || 'Other'))].map(category => {
      const pick = list => sum(list.filter(t => (t.category || 'Other') === category), amountOf);
      return { category, change: pick(now) - pick(cut) };
    }).filter(c => Math.abs(c.change) >= Math.max(total, was) * 0.03).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 3);
    compared = { month: lastMonth, running, upTo, was, change: total - was, categories };
  }
  return { total, regular, regularTotal: sum(regular, r => r.amount), shops, fees, unusual, twice, compared };
}
