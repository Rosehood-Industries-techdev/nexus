// Warnings before a budget runs out, and the plan for each pay.
import { addDays, addMonths, daysBetween, monthKey, sum } from '../util.js';
import { monthTotals, suggestBudgets } from './money.js';
import { monthsAfter, regularPayments } from './insights.js';
import { nextPayday } from './bills.js';
import { goalMoves, goalProgress } from './goals.js';
import { shopKey } from './statement.js';

const amountOf = t => Number(t.amount) || 0;
const cents = v => Math.round(v * 100) / 100;
const isSpending = t => t.type === 'expense' && t.category !== 'Savings';

/* ---------- Budget warnings ---------- */
/**
 * Budgets that need a look this month, the most urgent first: { category, limit, spent, left, level, coming, perDay }.
 * level: 'over', 'near' (`warnAt` percent used), or 'coming' (a regular payment still to come will take it over).
 */
export function budgetAlerts({ budgets, transactions, settings, money }, today) {
  const warnAt = Number(settings.budgetWarnAt) || 0;
  if (!warnAt) return [];
  const month = monthKey(today);
  const lastDay = addDays(`${addMonths(month, 1)}-01`, -1);
  const { byCategory } = monthTotals(transactions, month);
  const bills = regularPayments(transactions, today, { hidden: money?.hidden || [] }).filter(b => b.next >= today && b.next <= lastDay);
  const daysLeft = daysBetween(today, lastDay) + 1;
  return budgets.filter(b => b.category !== 'Savings' && b.kind !== 'saving' && Number(b.limit) > 0).map(b => {
    const limit = Number(b.limit);
    const spent = byCategory[b.category] || 0;
    const count = transactions.filter(t => isSpending(t) && (t.category || 'Other') === b.category && monthKey(t.date) === month).length;
    const coming = sum(bills.filter(x => x.category === b.category), x => x.amount);
    const left = cents(limit - spent);
    // One payment that takes up most of its budget is a bill such as rent: that is how it should be.
    const level = left < 0 ? 'over' : coming && spent + coming > limit + 0.005 ? 'coming' : count > 1 && spent >= (limit * warnAt) / 100 ? 'near' : null;
    return { category: b.category, limit, spent, left, level, coming, perDay: Math.max(0, cents((left - coming) / daysLeft)), daysLeft };
  }).filter(a => a.level).sort((a, b) => (a.level !== 'over') - (b.level !== 'over') || b.spent / b.limit - a.spent / a.limit);
}

/** What was already waved away: a category, its month and how bad it was. It comes back when it gets worse. */
export const alertMark = (alert, today) => `${monthKey(today)}|${alert.category}|${alert.level}`;
export const newAlerts = (state, today) => budgetAlerts(state, today).filter(a => !(state.money.quiet || []).includes(alertMark(a, today)));
/** The warning that a change to the payments just caused for `category`, or null. */
export function crossed(before, after, category, today) {
  const find = state => budgetAlerts(state, today).find(a => a.category === category);
  const now = find(after);
  return now && now.level !== find(before)?.level ? now : null;
}

/* ---------- The payday plan ---------- */
const isPay = t => t.type === 'income' && t.category === 'Salary';
/** The pay to plan now: { amount, start, end }. `amount` is null if there is no recent salary to go by. */
export function latestPay(transactions, today) {
  const date = transactions.reduce((max, t) => (isPay(t) && t.date <= today && t.date > max ? t.date : max), '');
  if (date) {
    const expected = nextPayday(transactions, today);
    const end = expected && expected > date && daysBetween(date, expected) <= 40 ? expected : monthsAfter(date, 1);
    if (end > today) return { amount: cents(sum(transactions.filter(t => isPay(t) && t.date === date), amountOf)), start: date, end };
  }
  return { amount: null, start: today, end: nextPayday(transactions, today) || monthsAfter(today, 1) };
}

/** Regular payments that fall between `start` and the day before `end`, paid already or not. */
export function billsBetween(transactions, start, end, today, hidden = []) {
  return regularPayments(transactions, today, { hidden }).filter(b => b.last >= start || b.next < end).map(({ key, name, category, amount, last, next }) => ({ key, name, category, amount, date: last >= start ? last : next }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * A proposal for a pay: bills first, then what daily life usually costs, and savings goals from what is left.
 * If there is not enough for every goal, each gets its share.
 */
export function proposePlan(state, { amount, start, end }, today) {
  const { transactions, goals, budgets, money } = state;
  const bills = billsBetween(transactions, start, end, today, money.hidden);
  const billed = category => sum(bills.filter(b => b.category === category), b => b.amount);
  const living = [
    ...budgets.filter(b => b.category !== 'Savings' && b.kind !== 'saving').map(b => ({ category: b.category, amount: Number(b.limit) || 0, budget: true })),
    ...suggestBudgets(budgets, transactions, monthKey(today)).map(s => ({ category: s.category, amount: s.usual, budget: false })),
  ].map(x => ({ ...x, amount: cents(Math.max(0, x.amount - billed(x.category))) })).filter(x => x.amount);
  const billTotal = cents(sum(bills, b => b.amount));
  const usual = cents(sum(living, x => x.amount));
  // What each goal needs as it stood before this pay, so money put away since then is part of the plan and not taken off it.
  const wanted = goals.map(g => ({ id: g.id, name: g.name, need: goalProgress(g, goals, transactions, addDays(start, -1)) })).filter(g => !g.need.done)
    .map(({ id, name, need }) => ({ id, name, need: Math.min(need.perMonth || 0, need.left) }));
  const total = sum(wanted, g => g.need);
  const room = Math.max(0, (Number(amount) || 0) - billTotal - usual);
  const share = total > room ? room / total : 1;
  return { bills, billTotal, living, usual, goals: wanted.map(g => ({ ...g, amount: share < 1 ? Math.floor(g.need * share) : g.need })), short: total > room };
}

/** How a saved plan is going: { start, end, income, bills: [{ key, amount }], goals: { id: amount } }. */
export function planProgress(plan, { transactions, goals }, today) {
  const inside = transactions.filter(t => t.date >= plan.start && t.date < plan.end && t.date <= today);
  const paid = new Map();
  let spent = 0;
  for (const t of inside.filter(isSpending)) {
    const key = t.note ? shopKey(t.note) : '';
    if (plan.bills.some(b => b.key === key) && !paid.has(key)) paid.set(key, amountOf(t));
    else spent += amountOf(t);
  }
  const bills = plan.bills.map(b => ({ ...b, paid: paid.has(b.key), amount: paid.get(b.key) ?? b.amount }));
  const savings = Object.entries(plan.goals || {}).filter(([id, amount]) => amount > 0 && goals.some(g => g.id === id)).map(([id, amount]) => {
    const goal = goals.find(g => g.id === id);
    const saved = sum(goalMoves(goal, goals, transactions).filter(m => m.date >= plan.start && m.date < plan.end && m.date <= today), m => m.amount);
    return { id, name: goal.name, amount, saved: cents(Math.max(0, saved)) };
  });
  // Someone who saves more than planned has less left to spend.
  const forLife = cents(plan.income - sum(bills, b => b.amount) - sum(savings, s => Math.max(s.amount, s.saved)));
  const left = cents(forLife - spent);
  const daysLeft = Math.max(0, daysBetween(today < plan.start ? plan.start : today, plan.end));
  return { bills, savings, spent: cents(spent), forLife, left, daysLeft, over: today >= plan.end, perDay: daysLeft && left > 0 ? cents(left / daysLeft) : 0 };
}

export const currentPlan = (state, today) => (state.money.plan && today < state.money.plan.end ? state.money.plan : null);
/** A salary that arrived and has no plan yet, or null. */
export function paydayNudge(state, today) {
  const pay = latestPay(state.transactions, today);
  if (pay.amount === null || state.money.planSkipped === pay.start) return null;
  // The day in the plan and the bank's own day can differ a little.
  return state.money.plan && daysBetween(state.money.plan.start, pay.start) <= 5 ? null : pay;
}
