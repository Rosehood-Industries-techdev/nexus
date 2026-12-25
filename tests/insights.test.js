import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insights, regularPayments, chainKey } from '../js/logic/insights.js';

let n = 0;
const tx = (date, amount, category, note = '', type = 'expense') => ({ id: String(n += 1), date, amount, category, note, type });
const names = list => list.map(r => r.name);

test('regular payments: monthly, steady and still running', () => {
  const list = [
    tx('2026-09-30', 199, 'Subscriptions', 'NETFLIX.COM 4412*1234'), tx('2026-10-31', 199, 'Subscriptions', 'NETFLIX.COM'), tx('2026-11-30', 229, 'Subscriptions', 'NETFLIX.COM'),
    tx('2026-10-01', 850, 'Other', 'OUTSURANCE DEBIT ORDER'), tx('2026-11-02', 850, 'Other', 'OUTSURANCE DEBIT ORDER'), tx('2026-12-01', 850, 'Other', 'OUTSURANCE DEBIT ORDER'),
    tx('2026-11-05', 60, 'Subscriptions', 'Spotify'), tx('2026-12-05', 60, 'Subscriptions', 'Spotify'),
    tx('2026-07-10', 99, 'Subscriptions', 'Showmax'), tx('2026-08-10', 99, 'Subscriptions', 'Showmax'), tx('2026-09-10', 99, 'Subscriptions', 'Showmax'),
    ...['2026-11-02', '2026-11-09', '2026-11-16', '2026-12-02'].map(d => tx(d, 300, 'Groceries', 'Checkers')),
    ...['2026-10-03', '2026-11-03', '2026-12-03'].map((d, i) => tx(d, [100, 480, 900][i], 'Shopping', 'Takealot')),
    ...['2026-10-04', '2026-11-04', '2026-12-04'].flatMap(d => [tx(d, 140, 'Dining', 'KFC'), tx(d, 600, 'Transport', 'SHELL ROSEBANK')]),
    ...['2026-10-01', '2026-11-01', '2026-12-01'].map(d => tx(d, 500, 'Savings', 'Transfer to savings')),
  ];
  const r = regularPayments(list, '2026-12-25');
  assert.deepEqual(names(r), ['Outsurance Debit Order', 'Netflix.com', 'Spotify']);
  assert.equal(r[1].change, 30, 'the price went up');
  assert.equal(r[1].next, '2026-12-30');
  assert.equal(r[0].change, 0);
  assert.equal(regularPayments([tx('2026-10-31', 10, 'Other', 'Club'), tx('2026-11-30', 10, 'Other', 'Club'), tx('2027-01-31', 10, 'Other', 'Club')], '2027-02-10')[0].next, '2027-02-28', 'short months');
});

test('biggest shops add up branches, without regular payments, fees and savings', () => {
  assert.equal(chainKey('POS PURCHASE CHECKERS SANDTON 123'), chainKey('Checkers Rosebank'));
  assert.notEqual(chainKey('UBER EATS CAPE TOWN'), chainKey('UBER TRIP HELP'));
  assert.notEqual(chainKey('Pizza Hut'), chainKey('Pizza Perfect'));
  const r = insights([tx('2026-12-01', 200, 'Groceries', 'CHECKERS SANDTON'), tx('2026-12-08', 150, 'Groceries', 'CHECKERS ROSEBANK'), tx('2026-12-09', 300, 'Shopping', 'Kiosk'), tx('2026-12-09', 900, 'Savings', 'Savings'), tx('2026-12-10', 65, 'Bank fees', 'MONTHLY FEE'), tx('2026-01-10', 60, 'Bank fees', 'MONTHLY FEE'), tx('2025-12-10', 60, 'Bank fees', 'MONTHLY FEE'), tx('2026-12-11', 5, 'Other')], '2026-12', '2026-12-25');
  assert.deepEqual(r.shops.map(s => [s.name, s.total, s.count]), [['Checkers', 350, 2], ['Kiosk', 300, 1]]);
  assert.deepEqual(r.fees, { month: 65, year: 125, months: 2 });
});

test('unusual amounts and the same amount twice in a day', () => {
  const past = [10, 12, 11, 13].map((a, i) => tx(`2026-11-0${i + 1}`, a * 10, 'Dining', 'Nandos'));
  const r = insights([...past, tx('2026-12-02', 600, 'Dining', 'Nandos'), tx('2026-12-03', 120, 'Dining', 'Nandos'), tx('2026-12-04', 50, 'Other', 'Kiosk'), tx('2026-12-04', 50, 'Other', 'Kiosk')], '2026-12', '2026-12-25');
  assert.deepEqual(r.unusual.map(u => [u.tx.amount, u.usual, u.of]), [[600, 115, 'shop']]);
  assert.deepEqual(r.twice.map(t => [t.tx.note, t.count]), [['Kiosk', 2]]);
});

test('a running month is compared with the same days of the month before', () => {
  const list = [tx('2026-11-05', 100, 'Dining', 'a'), tx('2026-11-28', 500, 'Dining', 'b'), tx('2026-12-05', 180, 'Dining', 'c')];
  const running = insights(list, '2026-12', '2026-12-10').compared;
  assert.deepEqual([running.was, running.change, running.categories], [100, 80, [{ category: 'Dining', change: 80 }]]);
  assert.equal(insights(list, '2026-12', '2027-01-02').compared.change, -420);
  assert.equal(insights(list, '2026-11', '2026-12-10').compared, null);
  assert.equal(insights(list.slice(1), '2026-12', '2026-12-10').compared, null, 'the month before is only partly there');
  assert.equal(insights([tx('2026-12-02', 90, 'Dining', 'KFC')], '2026-12', '2026-12-10').shops[0].name, 'KFC');
  assert.deepEqual(insights([], '2026-12', '2026-12-10').shops, []);
});
