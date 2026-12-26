import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insights, regularPayments, monthsAfter } from '../js/logic/insights.js';
import { cashNow, nextPayday, nextStatement, statementNudge, upcomingBills } from '../js/logic/bills.js';
import { suggestBudgets } from '../js/logic/money.js';
import { upcomingReminders, currentReminderIds } from '../js/logic/reminders.js';
import { blankState, createStore, normalize } from '../js/store.js';
import { dateKey } from '../js/util.js';

let n = 0;
const tx = (date, amount, category, note, more = {}) => ({ id: String(n += 1), date, amount, category, note, type: category === 'Salary' ? 'income' : 'expense', createdAt: `${date}T10:00:00.000Z`, ...more });
const months = (list, fn) => list.flatMap(fn);
const M = ['2026-10', '2026-11', '2026-12'];
const life = months(M, m => [tx(`${m}-01`, 6500, 'Housing', 'Rent'), tx(`${m}-07`, 850, 'Other', 'Outsurance'), tx(`${m}-25`, 15000, 'Salary', 'ACME SALARY')]);
const banked = list => list.map(t => ({ ...t, imported: true, bank: `main|${t.date}|1|${t.note}|1` }));

test('bills until payday, and what they leave', () => {
  assert.equal(monthsAfter('2026-12-31', 2), '2027-02-28');
  assert.equal(nextPayday(life, '2026-12-28'), '2027-01-25');
  assert.equal(nextPayday(life, '2027-01-25'), '2027-02-25', 'payday itself: look to the next one');
  const cash = { amount: 9000, date: '2026-12-28', at: '2026-12-28T12:00:00.000Z' };
  const r = upcomingBills(life, { cash }, '2026-12-28');
  assert.deepEqual(r.bills.map(b => [b.name, b.next]), [['Rent', '2027-01-01'], ['Outsurance', '2027-01-07']]);
  assert.deepEqual([r.total, r.now, r.left], [7350, 9000, 1650]);
  assert.deepEqual(upcomingBills(life, { hidden: ['rent'] }, '2026-12-28').bills.map(b => b.name), ['Outsurance']);
  assert.equal(upcomingBills(life, {}, '2026-12-28').left, null, 'no balance, no guess');
  assert.deepEqual(upcomingBills([], {}, '2026-12-28').bills, []);
});

test('the account balance follows what is logged after it was typed in', () => {
  const cash = { amount: 1000, date: '2026-12-10', at: '2026-12-10T12:00:00.000Z' };
  const list = [tx('2026-12-09', 1, 'Other', 'before'), tx('2026-12-10', 2, 'Other', 'same morning'), tx('2026-12-10', 30, 'Other', 'same evening', { createdAt: '2026-12-10T18:00:00.000Z' }), tx('2026-12-10', 4, 'Other', 'statement', { createdAt: '2026-12-12T18:00:00.000Z', imported: true }), tx('2026-12-11', 500, 'Salary', 'pay'), tx('2026-12-20', 7, 'Other', 'future')];
  assert.equal(cashNow(cash, list, '2026-12-12'), 1470);
});

test('between statements, a bill is expected again instead of counted as stopped', () => {
  const list = banked(life); // the last statement ends on 25 December
  assert.deepEqual(regularPayments(list, '2027-01-20').map(b => [b.name, b.next]), [['Rent', '2027-02-01'], ['Outsurance', '2027-02-07']]);
  assert.deepEqual(regularPayments(life, '2027-01-20'), [], 'logged by hand: it stopped');
  const noRent = [...list, ...banked([tx('2027-01-24', 10, 'Other', 'Kiosk')])];
  assert.deepEqual(regularPayments(noRent, '2027-01-26'), [], 'the new statement does not have them');
  assert.deepEqual(regularPayments(list, '2027-04-20'), [], 'no statements for months: no guessing');
  // The comparison stops where the statement stops.
  const half = banked([tx('2026-11-01', 5, 'Other', 'x'), tx('2026-11-10', 100, 'Dining', 'a'), tx('2026-11-20', 900, 'Dining', 'b'), tx('2026-12-10', 100, 'Dining', 'c')]);
  assert.equal(insights(half, '2026-12', '2026-12-24').compared.was, 105);
});

test('budget suggestions come from full months and skip what already has one', () => {
  const list = [...months(['2026-09', '2026-10', '2026-11'], (m, i) => [tx(`${m}-01`, 6500, 'Housing', 'Rent'), tx(`${m}-26`, [1900, 9000, 1936][i], 'Groceries', 'Checkers'), tx(`${m}-05`, 500, 'Savings', 'Save')]), tx('2026-10-12', 3000, 'Travel', 'Flight'), tx('2026-12-02', 50, 'Dining', 'KFC')];
  const s = suggestBudgets([{ category: 'Housing' }], list, '2026-12');
  assert.deepEqual(s.map(x => [x.category, x.usual, x.limit, x.kind]), [['Groceries', 1936, 2000, 'need']], 'one trip and one odd month do not count');
  assert.deepEqual(suggestBudgets([], [tx('2026-11-20', 50, 'Dining', 'KFC')], '2026-12'), [], 'a part of a month is not enough');
});

test('reminders for bills and the next statement', () => {
  const at = (y, m, d, h) => new Date(y, m - 1, d, h);
  const state = { ...blankState(), transactions: [...life, ...M.map(m => tx(`${m}-01`, 99, 'Subscriptions', 'Netflix'))] };
  const list = upcomingReminders(state, at(2026, 12, 28, 12));
  assert.deepEqual(list.map(r => [dateKey(r.at), r.at.getHours(), r.page]), [['2026-12-30', 9, 'wealth'], ['2027-01-05', 9, 'wealth']]);
  assert.match(list[0].title, /^2 payments are due/);
  assert.ok(!/\d{3}/.test(list.map(r => r.title + r.body).join().replace(/20\d\d/g, '')), 'no amounts');
  assert.ok(currentReminderIds(state, at(2026, 12, 31, 12)).has(list[0].id), 'stays until the day');
  assert.ok(!currentReminderIds(state, at(2027, 1, 2, 12)).has(list[0].id));
  assert.deepEqual(upcomingReminders({ ...state, settings: { ...state.settings, billReminder: 0 } }, at(2026, 12, 28, 12)), []);

  const bank = { ...blankState(), transactions: banked([tx('2026-12-24', 5, 'Other', 'Kiosk')]) };
  assert.deepEqual(nextStatement(bank.transactions), { last: '2026-12-24', due: '2027-01-26' });
  assert.deepEqual(upcomingReminders(bank, at(2026, 12, 28, 12)).map(r => [dateKey(r.at), r.page]), [['2027-01-26', 'statements']]);
  assert.equal(statementNudge(bank, '2027-01-25'), null);
  assert.equal(statementNudge(bank, '2027-01-26').last, '2026-12-24');
  assert.equal(statementNudge({ ...bank, money: { snoozedUntil: '2027-02-02T00:00:00Z' } }, '2027-01-27', Date.parse('2027-01-27')), null);
  assert.equal(nextStatement(life), null, 'never used statements: never asked');
});

test('the balance and hidden bills are kept in backups and removed with the data', () => {
  assert.deepEqual(normalize({ money: { hidden: 'x' } }).money, { plan: null, planSkipped: null, quiet: [], cash: null, hidden: [], snoozedUntil: null, categories: { expense: [], income: [] } });
  const s = createStore();
  s.setMoney({ hidden: ['rent'] });
  assert.deepEqual(s.exportData().money.hidden, ['rent']);
  s.reset();
  assert.deepEqual(s.state.money.hidden, []);
});

test('money reminders come at the chosen time, or at nine', async () => {
  const { upcomingReminders } = await import('../js/logic/reminders.js');
  const transactions = ['2026-09-20', '2026-10-20', '2026-11-20'].map((date, i) => ({ id: String(i), type: 'expense', category: 'Subscriptions', note: 'Netflix', amount: 199, date }));
  const at = moneyRemindAt => { const s = normalize({ transactions, settings: { billReminder: 1, statementReminder: false, moneyRemindAt } }); const [r] = upcomingReminders(s, new Date(2026, 11, 10)); return [r.at.getDate(), r.at.getHours(), r.at.getMinutes()]; };
  assert.deepEqual(at('19:15'), [19, 19, 15]);
  assert.deepEqual(at(''), [19, 9, 0]);
  assert.deepEqual(at(undefined), [19, 9, 0]);
});
