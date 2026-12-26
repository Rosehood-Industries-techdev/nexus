import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertMark, billsBetween, budgetAlerts, crossed, currentPlan, latestPay, newAlerts, paydayNudge, planProgress, proposePlan } from '../js/logic/budgets.js';
import { monthNudge, monthReview } from '../js/logic/month.js';
import { fit, isPhotoId, sortUnused, usedPhotos, GRACE_DAYS } from '../js/logic/photos.js';
import { createStore, normalize } from '../js/store.js';

let n = 0;
const tx = (date, amount, category, note = '', more = {}) => ({ id: String(n += 1), date, amount, category, note, type: ['Salary', 'From savings'].includes(category) ? 'income' : 'expense', createdAt: `${date}T10:00:00.000Z`, ...more });
const life = ['2026-10', '2026-11', '2026-12'].flatMap(m => [tx(`${m}-01`, 6500, 'Housing', 'Rent'), tx(`${m}-07`, 850, 'Insurance', 'Outsurance'), tx(`${m}-25`, 15000, 'Salary', 'ACME SALARY')]);
const with_ = (transactions, more = {}) => normalize({ transactions, ...more });

test('budget warnings: over, near, and a bill still to come', () => {
  const budgets = [{ id: 'g', category: 'Groceries', limit: 1000, kind: 'need' }, { id: 'd', category: 'Dining', limit: 500, kind: 'want' }, { id: 'h', category: 'Housing', limit: 6500, kind: 'need' }, { id: 's', category: 'Savings', limit: 100, kind: 'saving' }, { id: 'i', category: 'Insurance', limit: 900, kind: 'need' }];
  const list = [tx('2026-09-07', 850, 'Insurance', 'Outsurance'), ...life.filter(t => t.date <= '2026-12-02'), tx('2026-12-02', 500, 'Groceries'), tx('2026-12-02', 300, 'Groceries'), tx('2026-12-02', 510, 'Dining'), tx('2026-12-02', 100, 'Insurance'), tx('2026-12-02', 100, 'Savings')];
  const state = with_(list, { budgets });
  const a = budgetAlerts(state, '2026-12-03');
  assert.deepEqual(a.map(x => [x.category, x.level]), [['Dining', 'over'], ['Groceries', 'near'], ['Insurance', 'coming']], 'rent paid once is no warning');
  const g = a[1];
  assert.deepEqual([g.left, g.daysLeft, g.perDay], [200, 29, 6.9]);
  assert.deepEqual(budgetAlerts(with_(list, { budgets, settings: { budgetWarnAt: 0 } }), '2026-12-03'), []);
  assert.deepEqual(budgetAlerts(with_(list, { budgets, settings: { budgetWarnAt: 90 } }), '2026-12-03').map(x => x.category), ['Dining', 'Insurance']);
  assert.deepEqual(budgetAlerts(state, '2027-01-01'), [], 'a new month starts clean');
});

test('a warning that was waved away returns only when it gets worse, and is said once', () => {
  const budgets = [{ id: 'g', category: 'Groceries', limit: 1000, kind: 'need' }];
  const T = '2026-12-10';
  const at = list => with_(list, { budgets });
  const some = [tx('2026-12-02', 500, 'Groceries'), tx('2026-12-03', 200, 'Groceries')];
  const near = [...some, tx(T, 150, 'Groceries')];
  assert.equal(crossed(at(some), at(near), 'Groceries', T).level, 'near');
  assert.equal(crossed(at(near), at([...near, tx(T, 10, 'Groceries')]), 'Groceries', T), null);
  const seen = at(near);
  seen.money.quiet = [alertMark(newAlerts(seen, T)[0], T)];
  assert.deepEqual(newAlerts(seen, T), []);
  seen.transactions = [...near, tx(T, 400, 'Groceries')];
  assert.equal(newAlerts(seen, T)[0].level, 'over');
});

test('the pay to plan, and when to offer it', () => {
  assert.deepEqual(latestPay(life, '2026-12-28'), { amount: 15000, start: '2026-12-25', end: '2027-01-25' });
  assert.equal(latestPay([], '2026-12-28').amount, null);
  assert.equal(latestPay([tx('2026-10-25', 9000, 'Salary', 'x')], '2026-12-28').amount, null, 'too long ago');
  assert.equal(latestPay([...life, tx('2026-12-25', 1000, 'Salary', 'bonus')], '2026-12-28').amount, 16000);
  const state = with_(life);
  assert.equal(paydayNudge(state, '2026-12-28').amount, 15000);
  state.money.planSkipped = '2026-12-25';
  assert.equal(paydayNudge(state, '2026-12-28'), null);
  state.money.planSkipped = null;
  state.money.plan = { start: '2026-12-24', end: '2027-01-25', income: 15000, bills: [], goals: {} };
  assert.equal(paydayNudge(state, '2026-12-28'), null, 'already planned');
  assert.ok(currentPlan(state, '2027-01-24'));
  assert.equal(currentPlan(state, '2027-01-25'), null);
});

test('a plan takes the bills first, then daily life, and shares the rest among the goals', () => {
  const goals = [{ id: 'a', name: 'Holiday', target: 12000, start: 0, from: '2026-12-01', by: '2027-12-25', adds: [] }, { id: 'b', name: 'Laptop', target: 24000, start: 0, from: '2026-12-01', by: '2027-12-25', adds: [] }, { id: 'c', name: 'Some day', target: 500, start: 0, from: '2026-12-01', adds: [] }];
  const pay = { amount: 15000, start: '2026-12-25', end: '2027-01-25' };
  const roomy = proposePlan(with_(life, { goals, budgets: [{ id: 'g', category: 'Groceries', limit: 3000 }, { id: 'h', category: 'Housing', limit: 6500 }] }), pay, '2026-12-28');
  assert.deepEqual(roomy.bills.map(b => [b.name, b.date]), [['Rent', '2027-01-01'], ['Outsurance', '2027-01-07']]);
  assert.deepEqual([roomy.billTotal, roomy.usual, roomy.short], [7350, 3000, false], 'rent is not counted twice');
  assert.deepEqual(roomy.goals.map(g => g.amount), [1000, 2000, 0]);
  const tight = proposePlan(with_(life, { goals, budgets: [{ id: 'g', category: 'Groceries', limit: 6150 }] }), pay, '2026-12-28');
  assert.equal(tight.short, true);
  assert.deepEqual(tight.goals.map(g => g.amount), [500, 1000, 0]);
  const none = proposePlan(with_(life, { goals }), { ...pay, amount: 5000 }, '2026-12-28');
  assert.deepEqual(none.goals.map(g => g.amount), [0, 0, 0], 'never more than there is');
});

test('how a plan is going', () => {
  const goals = [{ id: 'a', name: 'Holiday', target: 12000, start: 0, from: '2026-12-01', by: '2027-12-25', adds: [] }];
  const plan = { start: '2026-12-25', end: '2027-01-25', income: 15000, bills: [{ key: billsBetween(life, '2026-12-25', '2027-01-25', '2026-12-28')[0].key, name: 'Rent', amount: 6500 }], goals: { a: 1000, gone: 500 } };
  const list = [...life, tx('2026-12-26', 500, 'Groceries', 'Checkers'), tx('2027-01-01', 6700, 'Housing', 'Rent'), tx('2027-01-02', 400, 'Savings', '', { goal: 'a' }), tx('2027-01-20', 999, 'Dining', 'later')];
  const p = planProgress(plan, with_(list, { goals }), '2027-01-05');
  assert.deepEqual([p.bills[0].paid, p.bills[0].amount], [true, 6700], 'the real amount counts');
  assert.deepEqual(p.savings.map(s => [s.name, s.saved]), [['Holiday', 400]], 'a deleted goal frees its money');
  assert.deepEqual([p.forLife, p.spent, p.left, p.daysLeft, p.perDay], [7300, 500, 6800, 20, 340]);
});

test('month in review', () => {
  const list = [...life, tx('2026-11-10', 1000, 'Groceries', 'Checkers'), tx('2026-12-10', 1500, 'Groceries', 'Checkers'), tx('2026-11-11', 700, 'Travel', 'Bus'), tx('2026-12-12', 2000, 'Savings', '', { goal: 'a' })];
  const goals = [{ id: 'a', name: 'Holiday', target: 12000, start: 0, from: '2026-12-01', adds: [] }];
  const budgets = [{ id: 'g', category: 'Groceries', limit: 1200, kind: 'need' }, { id: 'h', category: 'Housing', limit: 6500, kind: 'need' }];
  const state = with_(list, { goals, budgets });
  const r = monthReview(state, '2026-12', '2027-01-02');
  assert.equal(r.upTo, null);
  assert.deepEqual([r.income, r.expense, r.saved], [15000, 8850, 2000]);
  assert.equal(r.categories.find(c => c.category === 'Groceries').change, 500);
  assert.deepEqual([r.budgets.kept.map(b => b.category), r.budgets.over.map(b => b.category)], [['Housing'], ['Groceries']]);
  assert.deepEqual(r.goals.map(g => g.amount), [2000]);
  assert.equal(r.quietDays, 28);
  assert.equal(r.biggest[0].category, 'Housing');
  const now = monthReview(state, '2026-12', '2026-12-15');
  assert.deepEqual([now.upTo, now.before], ['2026-12-15', null], 'half a month is not compared with a whole one');
  const bank = with_(list.map(t => ({ ...t, bank: `main|${t.date}|1|x|1`, imported: true })));
  assert.equal(monthReview(bank, '2026-12', '2027-01-02').upTo, '2026-12-25');
  assert.equal(monthReview(state, '2020-01', '2027-01-02').count, 0);
  assert.equal(monthNudge(state, new Date(2027, 0, 3)), '2026-12');
  assert.equal(monthNudge(state, new Date(2027, 0, 9)), null);
  assert.equal(monthNudge({ ...state, settings: { ...state.settings, monthSeen: '2026-12' } }, new Date(2027, 0, 3)), null);
});

test('photos: unused ones wait before they go, and backups keep them out of the document', () => {
  assert.deepEqual([...usedPhotos([{ photos: ['aaaaaa'] }, {}])], ['aaaaaa']);
  const now = 1e12;
  const day = 86400000;
  const first = sortUnused(['aaaaaa', 'bbbbbb'], [{ photos: ['aaaaaa'] }], {}, now);
  assert.deepEqual(first, { seen: { bbbbbb: now }, remove: [] });
  assert.deepEqual(sortUnused(['bbbbbb'], [], first.seen, now + (GRACE_DAYS + 1) * day).remove, ['bbbbbb']);
  assert.deepEqual(sortUnused(['bbbbbb'], [{ photos: ['bbbbbb'] }], first.seen, now + 99 * day), { seen: {}, remove: [] }, 'undo brings it back');
  assert.deepEqual([fit(4000, 3000, 1400), fit(300, 200, 1400)], [[1400, 1050], [300, 200]]);
  assert.equal(isPhotoId('../../secret'), false);
  const s = createStore();
  s.importData({ ...s.exportData(), photoFiles: { aaaaaa: 'x' } });
  assert.equal(s.state.photoFiles, undefined);
});
