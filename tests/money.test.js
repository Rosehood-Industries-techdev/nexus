import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_MONTHS, debtMoves, debtOf, debtProgress, payoff } from '../js/logic/debts.js';
import { findPayments, periodDates, totalsOf } from '../js/logic/payments.js';
import { yearReview, yearsWith } from '../js/logic/year.js';
import { SUPPORT, askNow, links } from '../js/logic/support.js';

const debt = (more = {}) => ({ id: 'd1', name: 'Card', way: 'owe', balance: 1000, first: 1500, from: '2026-10-01', at: '2026-10-01T10:00:00Z', rate: null, payment: 100, match: null, adds: [], ...more });
const tx = (date, amount, more = {}) => ({ id: `${date}-${amount}`, type: 'expense', category: 'Other', note: '', date, amount, createdAt: `${date}T12:00:00Z`, ...more });

test('debts: what counts as a payment, and what is left', () => {
  const d = debt({ match: 'wesbank', adds: [{ id: 'a', date: '2026-10-01', amount: 50, at: '2026-10-01T09:00:00Z' }, { id: 'b', date: '2026-10-01', amount: 25, at: '2026-10-01T11:00:00Z' }] });
  const list = [
    tx('2026-10-01', 100, { note: 'Wesbank' }), // on the day itself: already in the balance
    tx('2026-11-01', 100, { note: 'WESBANK 12345' }), tx('2026-12-01', 100, { note: 'Wesbank', debt: 'none' }),
    tx('2026-12-02', 200, { note: 'Shop', debt: 'd1' }), tx('2026-12-03', 70, { note: 'Wesbank', type: 'income' }), tx('2027-01-01', 100, { note: 'Wesbank' }),
  ];
  assert.deepEqual(debtMoves(d, [d], list).map(m => m.amount), [100, 200, 100, 25]);
  const p = debtProgress(d, [d], list, '2026-12-26');
  assert.deepEqual([p.left, p.paid, p.interest, p.share, p.done], [675, 325, 0, 55, false]);
  assert.equal(debtOf(tx('2026-12-02', 1, { debt: 'gone' }), [d]), null, 'a deleted debt');
  assert.equal(debtProgress(debt({ adds: [{ id: 'x', date: '2026-11-01', amount: 5000, at: 'x' }] }), [], [], '2026-12-26').left, 0);
  const owed = debt({ way: 'owed', match: 'sam' });
  assert.equal(debtProgress(owed, [owed], [tx('2026-11-01', 300, { note: 'Sam', type: 'income' }), tx('2026-11-02', 300, { note: 'Sam' })], '2026-12-26').left, 700);
});

test('debts: interest', () => {
  const p = debtProgress(debt({ rate: 12, balance: 10000, from: '2025-12-26' }), [], [], '2026-12-26');
  assert.ok(Math.abs(p.left - 11268) < 3, `a year at 12%, added monthly: ${p.left}`);
  assert.equal(debtProgress(debt({ rate: 12, from: '2026-12-26', at: 'x' }), [], [], '2026-12-26').left, 1000);
});

test('paying off', () => {
  assert.deepEqual(payoff([{ id: 'a', left: 1000, payment: 100 }]), { months: 10, interest: 0, order: [{ id: 'a', months: 10 }] });
  const loan = payoff([{ id: 'a', left: 10000, rate: 12, payment: 888.49 }]);
  assert.equal(loan.months, 12, 'the usual formula says twelve months');
  assert.ok(Math.abs(loan.interest - 661.85) < 0.5, String(loan.interest));
  assert.equal(payoff([{ id: 'a', left: 10000, rate: 24, payment: 200 }]), null, 'only the interest is paid');
  assert.equal(payoff([{ id: 'a', left: 100, payment: 0 }]), null);
  assert.equal(payoff([{ id: 'a', left: 100 * (MOST_MONTHS + 1), payment: 100 }]), null);
  const two = [{ id: 'big', left: 5000, rate: 25, payment: 200 }, { id: 'small', left: 1000, rate: 5, payment: 100 }];
  const [plain, small, rate] = [payoff(two), payoff(two, { order: 'small', extra: 100 }), payoff(two, { order: 'rate', extra: 100 })];
  assert.deepEqual([small.order.map(o => o.id), rate.order.at(-1).id], [['small', 'big'], 'big']);
  assert.ok(small.months < plain.months && rate.interest < small.interest && small.interest < plain.interest);
});

test('finding payments', () => {
  const list = [tx('2026-12-20', 250, { note: 'Checkers Sandton', category: 'Groceries' }), tx('2026-01-05', 250.5, { note: 'Café Rosé', category: 'Dining' }), tx('2025-06-01', 1250.99, { note: 'Tyres 250', category: 'Transport' }), tx('2025-12-31', 9000, { note: 'Pay', type: 'income', category: 'Salary' })];
  const found = options => findPayments(list, options).map(t => t.amount);
  assert.deepEqual(found({ text: 'checkers' }), [250]);
  assert.deepEqual(found({ text: 'cafe' }), [250.5]);
  assert.deepEqual(found({ text: '250' }), [250, 250.5, 1250.99], 'amount or description');
  assert.deepEqual([found({ text: '250,50' }), found({ text: 'R1 250.99' }), found({ text: '1250' }), found({ text: 'R9,000' })], [[250.5], [1250.99], [1250.99], [9000]]);
  assert.deepEqual(found({ text: 'groceries sandton' }), [250]);
  assert.deepEqual(found({ min: 200, max: 1000, sort: 'big' }), [250.5, 250]);
  const [from, to] = periodDates('last', '2026-12-26');
  assert.deepEqual(found({ from, to }), [9000, 1250.99]);
  assert.deepEqual(periodDates('three', '2026-01-15'), ['2025-11-01', null]);
  assert.deepEqual(totalsOf(findPayments(list, {})), { count: 4, out: 1751.49, into: 9000, outs: 3, ins: 1, months: 4 });
});

test('the year', () => {
  const list = [];
  for (let m = 1; m <= 12; m += 1) for (const y of [2025, 2026]) list.push(tx(`${y}-${String(m).padStart(2, '0')}-02`, y === 2025 ? 100 : 100 + m, { note: 'Rent', category: 'Housing' }));
  list.push(tx('2026-03-10', 500, { category: 'Savings' }), tx('2026-04-10', 200, { type: 'income', category: 'From savings' }), tx('2026-02-01', 3000, { type: 'income', category: 'Salary' }), tx('2026-12-30', 999));
  const r = yearReview(list, 2026, '2026-12-26');
  assert.deepEqual([r.income, r.expense, r.saved, r.net], [3000, 1278, 300, 1422], 'nothing after today');
  assert.equal(r.before.expense, 1200);
  assert.deepEqual(r.categories, [{ category: 'Housing', amount: 1278, change: 78 }]);
  assert.deepEqual([r.dearest.month, r.cheapest.month], ['2026-11', '2026-01'], 'December is not over');
  assert.deepEqual([r.shops[0].count, r.shops[0].amount, r.months.length, r.logged], [12, 1278, 12, 12]);
  assert.equal(yearReview(list, 2025, '2026-12-26').before, null, 'nothing known about 2024');
  assert.equal(yearReview(list, 2026, '2026-06-15').before.expense, 600, 'the same days of last year');
  assert.deepEqual([yearsWith(list, '2026-12-26'), yearsWith([], '2026-12-26')], [[2025, 2026], [2026]]);
});

test('asking for support: only with a link, not at first, and at most once in two months', () => {
  const link = [{ label: 'Tip', url: 'https://example.com/tip' }];
  const state = (supportAsked, since = '2026-10-01T10:00:00Z') => ({ settings: { supportAsked }, transactions: since ? [{ createdAt: since }] : [] });
  assert.equal(askNow(state(null), '2026-12-26', []), false);
  assert.equal(askNow(state(null), '2026-12-26', link), true);
  assert.equal(askNow(state(null, '2026-12-20T10:00:00Z'), '2026-12-26', link), false, 'someone new');
  assert.equal(askNow(state(null, null), '2026-12-26', link), false);
  assert.deepEqual(['2027-02-25', '2027-02-26'].map(day => askNow(state('2026-12-26'), day, link)), [false, true]);
  assert.equal(askNow(state('never'), '2029-01-01', link), false);
  assert.deepEqual(links([{ url: '' }, { url: 'http://example.com' }, ...link]), link);
  assert.ok(SUPPORT.every(l => !l.url || links([l]).length), 'every link that is filled in works');
});
