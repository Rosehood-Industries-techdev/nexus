// A year of money on one page.
import { addDays, addMonths, monthKey, sum } from '../util.js';
import { monthTotals } from './money.js';
import { chainKey } from './insights.js';

const amountOf = t => Number(t.amount) || 0;
const isSpending = t => t.type === 'expense' && t.category !== 'Savings';

/** Totals over the months, with savings per category only when more went in than came out. */
function add(months) {
  const byCategory = {};
  for (const m of months) for (const [c, v] of Object.entries(m.byCategory)) if (c !== 'Savings') byCategory[c] = (byCategory[c] || 0) + v;
  return { income: sum(months, m => m.income), expense: sum(months, m => m.expense), saved: sum(months, m => m.saved), net: sum(months, m => m.net), count: sum(months, m => m.count), byCategory };
}

export function yearsWith(transactions, today) {
  const first = transactions.reduce((min, t) => (t.date < min ? t.date : min), today);
  const [a, b] = [Number(first.slice(0, 4)), Number(today.slice(0, 4))];
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

export function yearReview(transactions, year, today) {
  const running = year === Number(today.slice(0, 4));
  const until = running ? today : `${year}-12-31`;
  const items = transactions.filter(t => t.date >= `${year}-01-01` && t.date <= until);
  const months = Array.from({ length: 12 }, (_, i) => { const month = `${year}-${String(i + 1).padStart(2, '0')}`; return { month, ahead: month > monthKey(today), ...monthTotals(items, month) }; });
  const total = add(months);
  // The same days of the year before, and only if that year was really logged from its start.
  const lastUntil = running ? `${year - 1}${today.slice(4) === '-02-29' ? '-02-28' : today.slice(4)}` : `${year - 1}-12-31`;
  const old = transactions.filter(t => t.date >= `${year - 1}-01-01` && t.date <= lastUntil);
  const known = transactions.some(t => t.date <= `${year - 1}-01-10`) && old.length > 0;
  const before = known ? add(Array.from({ length: 12 }, (_, i) => monthTotals(old, addMonths(`${year - 1}-01`, i)))) : null;
  const spending = items.filter(isSpending);
  const shops = new Map();
  for (const t of spending.filter(t => t.note)) {
    const key = chainKey(t.note);
    const s = shops.get(key) || { key, name: t.note, amount: 0, count: 0, date: '' };
    s.amount += amountOf(t);
    s.count += 1;
    if (t.date >= s.date) Object.assign(s, { name: t.note, date: t.date });
    shops.set(key, s);
  }
  // The month that is still going on is no fair best or worst.
  const full = months.filter(m => m.count && !m.ahead && !(running && m.month === monthKey(today) && today !== addDays(`${addMonths(m.month, 1)}-01`, -1)));
  const by = (key, dir) => (full.length > 1 ? [...full].sort((a, b) => dir * (a[key] - b[key]))[0] : null);
  return {
    ...total, year, running, months, before, logged: months.filter(m => m.count).length,
    perMonth: full.length ? sum(full, m => m.expense) / full.length : null,
    categories: Object.entries(total.byCategory).sort((a, b) => b[1] - a[1]).map(([category, amount]) => ({ category, amount, change: before ? amount - (before.byCategory[category] || 0) : null })),
    shops: [...shops.values()].filter(s => s.count > 1).sort((a, b) => b.amount - a.amount).slice(0, 5),
    biggest: [...spending].sort((a, b) => amountOf(b) - amountOf(a)).slice(0, 5),
    dearest: by('expense', -1), cheapest: by('expense', 1),
  };
}
