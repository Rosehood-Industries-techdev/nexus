// Looks ahead: bills before the next payday, what they leave, and when a new bank statement should be ready.
import { addDays, sum } from '../util.js';
import { bankDate, monthsAfter, regularPayments } from './insights.js';

const amountOf = t => Number(t.amount) || 0;

/** What should be in the account now: the balance that was typed in, and everything logged since. */
export function cashNow(cash, transactions, today) {
  if (!cash) return null;
  const since = transactions.filter(t => t.date <= today && (t.date > cash.date || (t.date === cash.date && !t.imported && String(t.createdAt) > cash.at)));
  return cash.amount + sum(since, t => (t.type === 'income' ? 1 : -1) * amountOf(t));
}

/** The next salary, if it comes about once a month. */
export function nextPayday(transactions, today) {
  const pay = regularPayments(transactions, today, { type: 'income' })[0];
  if (!pay) return null;
  return pay.next > today ? pay.next : monthsAfter(pay.next, 1);
}

/** Bills until the next payday, or for the next 30 days if there is no regular salary. */
export function upcomingBills(transactions, { cash = null, hidden = [] } = {}, today) {
  const payday = nextPayday(transactions, today);
  const end = payday || addDays(today, 31);
  const bills = regularPayments(transactions, today, { hidden }).filter(b => b.next < end).sort((a, b) => a.next.localeCompare(b.next));
  const total = sum(bills, b => b.amount);
  const now = cashNow(cash, transactions, today);
  return { payday, bills, total, now, left: now === null ? null : now - total };
}

/** When the next statement should be ready: a month after the last one ended, and two days for the bank. */
export function nextStatement(transactions) {
  const last = transactions.reduce((max, t) => { const d = bankDate(t); return d > max ? d : max; }, '');
  return last ? { last, due: addDays(monthsAfter(last, 1), 2) } : null;
}

/** The statement to ask for now, or null. */
export function statementNudge(state, today, now = Date.now()) {
  const next = nextStatement(state.transactions);
  if (!next || today < next.due || (Date.parse(state.money?.snoozedUntil || '') || 0) > now) return null;
  return next;
}
