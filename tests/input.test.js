import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../js/ui.js';
import { numberProblem, readNumber } from '../js/util.js';
import { CURRENCIES, localCurrency } from '../js/logic/currency.js';
import { readSpoken } from '../js/logic/spoken.js';
import { blankState, createStore, STORAGE_KEY } from '../js/store.js';

test('a comma and a point both work in number fields', () => {
  const cases = { '12,5': '12.5', '12.5': '12.5', '12,50': '12.5', '0,5': '0.5', ',5': '0.5', '0,250': '0.25', '1,250': '1250', '1 250,50': '1250.5', '1,250.50': '1250.5', '1.250,50': '1250.5', '1,250,000': '1250000', '1\u00a0250': '1250', '-50,25': '-50.25', '−5': '-5', '72,125': '72125', '7.125': '7.125', '12,': '12', '12.': '12', ' 7 ': '7', '': '', 0: '0' };
  for (const [typed, plain] of Object.entries(cases)) assert.equal(readNumber(typed), plain, typed);
  assert.equal(readNumber(null), '');
  for (const wrong of ['abc', '1,2,3', '12,5,3', '1.2.3', '12a', '-', ',', '1,25.5']) assert.equal(readNumber(wrong), null, wrong);
});

test('number fields say what is wrong', () => {
  const money = { min: '0.01', step: '0.01' };
  assert.equal(numberProblem('12,50', money), '');
  assert.equal(numberProblem('19,99', money), '');
  assert.equal(numberProblem('', money), '');
  for (const wrong of ['0', '-50', '12.345', 'x']) assert.ok(numberProblem(wrong, money), wrong);
  assert.match(numberProblem('2,5', { min: 1, max: 7 }), /whole/);
  assert.match(numberProblem('8', { min: 1, max: 7 }), /7 or less/);
  assert.equal(numberProblem('2,75', { step: 0.25 }), '');
  assert.equal(numberProblem('72,35', { min: 1, step: 'any' }), '');
});

test('new users start with the currency of their country', () => {
  assert.equal(localCurrency('Africa/Johannesburg', ['en-US']), 'ZAR', 'the time zone says more than the language');
  assert.equal(localCurrency('Europe/London', ['en-US']), 'GBP');
  assert.equal(localCurrency('Europe/Berlin', []), 'EUR');
  assert.equal(localCurrency('America/New_York', ['en-US']), 'USD');
  assert.equal(localCurrency('Etc/UTC', ['en', 'en-ZA']), 'ZAR');
  assert.equal(localCurrency('Asia/Dubai', ['ar']), 'USD');
  assert.equal(localCurrency('', []), 'USD');
  for (const zone of Intl.supportedValuesOf('timeZone')) assert.ok(CURRENCIES.includes(localCurrency(zone, [])), zone);

  const storage = saved => { const map = new Map(saved ? [[STORAGE_KEY, saved]] : []); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) }; };
  assert.equal(createStore(storage(), { newUser: { currency: 'ZAR' } }).state.settings.currency, 'ZAR');
  assert.equal(createStore(storage(JSON.stringify(blankState())), { newUser: { currency: 'ZAR' } }).state.settings.currency, 'USD', 'who already uses Nexus keeps their own');
});

const now = new Date('2026-12-31T09:00');
const state = { ...blankState(), habits: [{ id: 'r', name: 'Read 20 pages', frequency: 'daily' }, { id: 'm', name: 'Meditate 10 minutes', frequency: 'daily' }] };
const read = text => readSpoken(text, state, now);

test('several expenses in one sentence stay apart', () => {
  const amounts = text => read(text).map(e => [e.kind, e.amount, e.note]);
  assert.deepEqual(amounts('spent 45 rand on taxi and 30 on lunch'), [['expense', 45, 'Taxi'], ['expense', 30, 'Lunch']]);
  assert.deepEqual(amounts('spent 50 on bread 20 on milk and 15 on eggs'), [['expense', 50, 'Bread'], ['expense', 20, 'Milk'], ['expense', 15, 'Eggs']]);
  assert.deepEqual(amounts('spent 45,50 on taxi and R30 on lunch for Sam'), [['expense', 45.5, 'Taxi'], ['expense', 30, 'Lunch for Sam']]);
  assert.deepEqual(amounts('spent 100 on 2 pizzas'), [['expense', 100, '2 pizzas']]);
  assert.deepEqual(amounts('spent 30 on bread for 2 days'), [['expense', 30, 'Bread for 2 days']]);
});

test('going to bed and waking up is one night', () => {
  const [night, ...rest] = read('went to bed at 22:30 and woke up at 6');
  assert.deepEqual([night.kind, night.bed, night.up, night.hours, rest.length], ['sleep', '22:30', '06:00', 7.5, 0]);
  assert.deepEqual(read('last night I went to sleep at 11pm and woke up at 6:30 am and felt great').map(e => [e.kind, e.day]), [['sleep', '2026-12-31'], ['mood', '2026-12-31']]);
  assert.equal(read('I need to buy two breads')[0].title, 'Buy two breads', 'other sentences keep their own words');
});

test('minutes do not tick off a habit in pages', () => {
  assert.equal(read('read for 30 minutes')[0].kind, 'focus', 'it is reading time');
  assert.equal(read('read 20 pages')[0].kind, 'habit');
  assert.equal(read('meditated for 15 minutes')[0].kind, 'habit');
});

test('a state that is off is written out for screen readers', () => {
  assert.equal(String(html`<b aria-checked="${false}" class="${false}">${false}</b>`), '<b aria-checked="false" class=""></b>');
});
