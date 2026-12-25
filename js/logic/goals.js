// Savings goals: { name, target, by, start, from, auto, adds: [{ id, date, amount }] }
// `start` is what was saved already on the day `from`. After that a goal grows by hand (`adds`) and by savings payments in Wealth:
// those marked with its id (`goal` on the payment), and with `auto` also the ones nobody gave to a goal.
import { addDays, daysBetween, sum } from '../util.js';
import { FROM_SAVINGS } from './money.js';

/** What a payment did to the savings: more, less, or 0 if it has nothing to do with them. */
export const savedBy = t => (t.type === 'expense' && t.category === 'Savings' ? 1 : t.type === 'income' && t.category === FROM_SAVINGS ? -1 : 0) * (Number(t.amount) || 0);

/** The goal a savings payment belongs to: an id, 'none' if the user said none, or null if nobody said. */
export function goalOf(t, goals) {
  if (!savedBy(t)) return null;
  if (t.goal === 'none' || goals.some(g => g.id === t.goal)) return t.goal;
  return goals.find(g => g.auto && t.date > g.from)?.id || null;
}

/** Everything that changed a goal since it was set, newest first. */
export function goalMoves(goal, goals, transactions) {
  return [
    ...(goal.adds || []).map(a => ({ id: a.id, date: a.date, amount: a.amount, byHand: true })),
    ...transactions.filter(t => goalOf(t, goals) === goal.id).map(t => ({ id: t.id, date: t.date, amount: savedBy(t), note: t.note || t.category })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

const cents = v => Math.round(v * 100) / 100;

export function goalProgress(goal, goals, transactions, today) {
  const moves = goalMoves(goal, goals, transactions).filter(m => m.date <= today);
  const target = Number(goal.target) || 0;
  const saved = cents((Number(goal.start) || 0) + sum(moves, m => m.amount));
  const left = Math.max(0, cents(target - saved));
  const out = { saved, target, left, moves, done: left === 0, late: false, months: null, perMonth: null, pace: null, reached: null };
  if (left && goal.by) {
    const days = daysBetween(today, goal.by);
    out.late = days < 0;
    out.months = Math.max(1, Math.round(days / 30.44));
    if (!out.late) out.perMonth = Math.ceil(left / out.months);
  }
  // How fast it really goes: the last three months, once there is at least one to go by.
  const first = [goal.from, ...moves.map(m => m.date)].filter(Boolean).sort()[0] || today;
  const days = Math.min(90, daysBetween(first, today));
  if (days >= 30) {
    const recent = sum(moves.filter(m => m.date > addDays(today, -days) || (days < 90 && m.date >= first)), m => m.amount);
    out.pace = cents((recent / days) * 30.44);
    if (left && out.pace > 0) {
      const wait = Math.ceil((left / out.pace) * 30.44);
      if (wait < 3650) out.reached = addDays(today, wait);
    }
  }
  return out;
}

/** Savings payments since the first goal was set that nobody gave to a goal yet, newest first. */
export function unsorted(goals, transactions) {
  if (!goals.length) return [];
  const from = goals.map(g => g.from).sort()[0];
  return transactions.filter(t => savedBy(t) && t.date > from && goalOf(t, goals) === null).sort((a, b) => b.date.localeCompare(a.date));
}
