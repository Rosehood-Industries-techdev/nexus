// The month in review: what came in, where it went, and what changed.
import { addDays, addMonths, dateKey, daysBetween, monthKey, sum } from '../util.js';
import { budgetProgress, monthTotals } from './money.js';
import { bankDate, insights } from './insights.js';
import { goalMoves } from './goals.js';

const amountOf = t => Number(t.amount) || 0;

export function monthReview(state, month, today) {
  const { transactions, budgets, goals, money } = state;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const end = last < today ? last : today;
  const items = transactions.filter(t => monthKey(t.date) === month);
  const now = monthTotals(transactions, month);
  const before = monthTotals(transactions, addMonths(month, -1));
  // A month that only partly exists is no fair comparison: before the first payment, or after the last statement.
  const beforeWhole = before.count > 0 && transactions.some(t => t.date <= `${addMonths(month, -1)}-05`);
  const bankTo = transactions.reduce((max, t) => { const d = bankDate(t); return d > max ? d : max; }, '');
  const mostlyBank = items.filter(t => t.bank).length > items.length / 2;
  const upTo = month === monthKey(today) ? end : mostlyBank && bankTo < last ? bankTo : null; // null: the whole month is in
  const compare = beforeWhole && !upTo;
  const spending = items.filter(t => t.type === 'expense' && t.category !== 'Savings');
  const facts = insights(transactions, month, today, { hidden: money.hidden });
  const categories = Object.entries(now.byCategory).filter(([c]) => c !== 'Savings').sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({ category, amount, change: compare ? amount - (before.byCategory[category] || 0) : null }));
  const kept = budgetProgress(budgets.filter(b => b.category !== 'Savings' && b.kind !== 'saving' && Number(b.limit) > 0), transactions, month);
  const spendDays = new Set(spending.map(t => t.date)).size;
  return {
    ...now, before: compare ? before : null, upTo, categories, facts,
    biggest: [...spending].sort((a, b) => amountOf(b) - amountOf(a)).slice(0, 5),
    budgets: { kept: kept.filter(b => !b.over), over: kept.filter(b => b.over).sort((a, b) => a.remaining - b.remaining) },
    goals: goals.map(g => ({ id: g.id, name: g.name, amount: sum(goalMoves(g, goals, transactions).filter(m => monthKey(m.date) === month && m.date <= today), m => m.amount) })).filter(g => g.amount),
    quietDays: spending.length ? daysBetween(`${month}-01`, upTo || last) + 1 - spendDays : 0,
    perDay: spending.length ? now.expense / (daysBetween(`${month}-01`, upTo || last) + 1) : 0,
  };
}

/** The month worth looking back on: the last one, during the first week of the next. */
export function monthNudge(state, now = new Date()) {
  if (now.getDate() > 7) return null;
  const month = addMonths(monthKey(dateKey(now)), -1);
  return state.settings.monthSeen !== month && state.transactions.filter(t => monthKey(t.date) === month).length >= 5 ? month : null;
}
