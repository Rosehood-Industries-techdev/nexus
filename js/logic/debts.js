// Debts: { name, way, balance, from, at, first, rate, payment, match, matchName, adds: [{ id, date, amount, at }] }
// `way`: 'owe' (the user pays it back) or 'owed' (someone pays the user back). `balance` was typed in on the day `from`, at the moment `at`.
// Since then it shrinks by hand (`adds`) and by payments in Wealth: those marked with its id (`debt` on the payment) and those to `match`.
import { addMonths, daysBetween, monthKey, sum } from '../util.js';
import { chainKey, monthsAfter } from './insights.js';

const n = v => Number(v) || 0;
const cents = v => Math.round(v * 100) / 100;
export const MOST_MONTHS = 600; // fifty years: past that it is as good as never

export const typeFor = debt => (debt.way === 'owed' ? 'income' : 'expense');

/** The debt a payment belongs to: an id, 'none' if the user said none, or null. */
export function debtOf(t, debts) {
  if (t.debt === 'none' || debts.some(d => d.id === t.debt)) return t.debt;
  if (!t.note || !debts.some(d => d.match)) return null;
  const key = chainKey(t.note);
  return debts.find(d => d.match === key && typeFor(d) === t.type && t.date > d.from)?.id || null;
}

/** What was paid since the balance was typed in, newest first. */
export function debtMoves(debt, debts, transactions) {
  const counts = (date, at) => date > debt.from || (date === debt.from && String(at) > String(debt.at));
  return [
    ...(debt.adds || []).filter(a => counts(a.date, a.at)).map(a => ({ id: a.id, date: a.date, amount: n(a.amount), byHand: true })),
    ...transactions.filter(t => t.type === typeFor(debt) && debtOf(t, debts) === debt.id && counts(t.date, t.createdAt)).map(t => ({ id: t.id, date: t.date, amount: n(t.amount), note: t.note || t.category })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

/** What is left today. Interest is an estimate: by the day, and added once a month and with every payment. */
export function debtProgress(debt, debts, transactions, today) {
  const moves = debtMoves(debt, debts, transactions).filter(m => m.date <= today);
  const points = moves.map(m => [m.date, m.amount]);
  if (n(debt.rate)) for (let i = 1, day = monthsAfter(debt.from, 1); day <= today; i += 1, day = monthsAfter(debt.from, i)) points.push([day, 0]);
  points.push([today, 0]);
  let left = n(debt.balance);
  let interest = 0;
  let last = debt.from;
  for (const [date, amount] of points.sort((a, b) => a[0].localeCompare(b[0]))) {
    const grown = left * (n(debt.rate) / 36500) * Math.max(0, daysBetween(last, date));
    interest += grown;
    left = Math.max(0, left + grown - amount);
    if (date > last) last = date;
  }
  left = cents(left);
  const first = Math.max(n(debt.first), n(debt.balance));
  return { left, interest: cents(interest), paid: cents(sum(moves, m => m.amount)), moves, done: left < 0.01, share: first ? Math.min(100, Math.max(0, Math.round((1 - left / first) * 100))) : 100 };
}

/**
 * Month by month until everything is paid: { months, interest, order: [{ id, months }] }, or null if that never happens.
 * list: [{ id, left, rate, payment }]. With `order` ('small' or 'rate') `extra`, and the payments of debts that are done, go to one debt at a time.
 * Without it every debt only gets its own payment.
 */
export function payoff(list, { extra = 0, order = null } = {}) {
  const open = list.filter(d => d.left > 0).map(d => ({ id: d.id, left: d.left, rate: n(d.rate) / 1200, payment: n(d.payment) }));
  open.sort((a, b) => (order === 'rate' ? b.rate - a.rate || a.left - b.left : a.left - b.left));
  const budget = sum(open, d => d.payment) + (order ? n(extra) : 0);
  const done = [];
  let interest = 0;
  for (let month = 1; month <= MOST_MONTHS && open.length; month += 1) {
    let rest = budget;
    for (const d of open) { const grown = d.left * d.rate; interest += grown; d.left += grown; const pay = Math.min(d.payment, d.left); d.left -= pay; rest -= pay; }
    if (order) for (const d of open) { const pay = Math.min(Math.max(0, rest), d.left); d.left -= pay; rest -= pay; }
    for (let i = open.length - 1; i >= 0; i -= 1) if (open[i].left < 0.005) done.push({ id: open.splice(i, 1)[0].id, months: month });
  }
  return open.length ? null : { months: done.reduce((max, d) => Math.max(max, d.months), 0), interest: cents(interest), order: done };
}
export const monthIn = (today, months) => addMonths(monthKey(today), months);
