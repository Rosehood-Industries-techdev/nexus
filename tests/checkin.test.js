import test from 'node:test';
import assert from 'node:assert/strict';
import { blankState } from '../js/store.js';
import { checkinDay, checkinDays, checkinDue } from '../js/logic/checkin.js';
import { currentReminderIds, upcomingReminders } from '../js/logic/reminders.js';
import { waterChecks } from '../js/logic/water.js';

const today = '2026-12-26';
const at = (h, m = 0) => new Date(2026, 11, 26, h, m);
const make = (settings, rest = {}) => { const s = blankState(); return { ...s, ...rest, settings: { ...s.settings, billReminder: 0, statementReminder: false, ...settings } }; };
const drunk = (ml, when) => [{ id: 'w', date: today, drinks: [ml], createdAt: when.toISOString() }];
const times = (state, now) => waterChecks(state, today, now).filter(c => c.day === today).map(c => c.time);

test('water: reminders only for the moments when you are behind', () => {
  const on = { waterReminders: true };
  assert.deepEqual(times(make({}), at(7)), []);
  assert.deepEqual(times(make(on), at(7)), ['11:00', '14:00', '17:00', '18:50']);
  assert.deepEqual(times(make(on, { waters: drunk(1000, at(9)) }), at(9)), ['17:00', '18:50']);
  assert.deepEqual(times(make(on, { waters: drunk(2000, at(9)) }), at(9)), []);
  // A drink buys an hour of quiet.
  assert.deepEqual(times(make(on, { waters: drunk(250, at(10, 30)) }), at(10, 31)), ['14:00', '17:00', '18:50']);
  assert.deepEqual(times(make({ ...on, waterTarget: 0 }), at(7)), []);
  assert.deepEqual(times(make({ ...on, waterFrom: '10:00', waterUntil: '11:00' }), at(7)), []);
});

test('water: planned for three days only, and an old notice goes when you drink', () => {
  const state = make({ waterReminders: true });
  const plan = upcomingReminders(state, at(12));
  assert.equal(plan.length, 3 + 4 + 4);
  assert.ok(plan.every(r => r.page === 'meals' && r.at > at(12)));
  assert.equal(new Set(plan.map(r => r.id)).size, plan.length);
  assert.equal(currentReminderIds(state, at(14, 5)).size, 1);
  assert.equal(currentReminderIds(make({ waterReminders: true }, { waters: drunk(250, at(14, 10)) }), at(14, 11)).size, 0);
});

test('check-in: a card from the chosen time, once a day', () => {
  assert.equal(checkinDue(make({}), at(19, 59)), false);
  assert.equal(checkinDue(make({}), at(20)), true);
  assert.equal(checkinDue(make({ checkInDone: today }), at(20)), false);
  assert.equal(checkinDue(make({ checkIn: 'off' }), at(20)), false);
});

test('check-in: a notification only when asked for', () => {
  assert.deepEqual(checkinDays(make({}), today), []);
  assert.equal(checkinDays(make({ checkIn: 'remind' }), today).length, 7);
  const plan = upcomingReminders(make({ checkIn: 'remind', checkInDone: today }), at(12));
  assert.equal(plan.length, 6);
  assert.deepEqual([plan[0].page, plan[0].at.getDate(), plan[0].at.getHours()], ['checkin', 27, 20]);
  assert.equal(currentReminderIds(make({ checkIn: 'remind' }), at(20, 5)).size, 1);
  assert.equal(currentReminderIds(make({ checkIn: 'remind', checkInDone: today }), at(20, 5)).size, 0);
});

test('check-in: what is left today', () => {
  const day = checkinDay(make({}, {
    habits: [{ id: 'a', frequency: 'daily', completions: [today] }, { id: 'b', frequency: 'daily' }, { id: 'c', frequency: 'quit', since: today }, { id: 'd', frequency: 'daily', rests: [today] }],
    tasks: [{ id: 't', title: 'Now', due: today, status: 'todo' }, { id: 'u', title: 'Later', due: '2026-12-28', status: 'todo' }],
    transactions: [{ type: 'expense', amount: 5, date: today }, { type: 'income', amount: 9, date: today }],
  }), today);
  assert.deepEqual([day.habits.map(h => h.id), day.tasks.map(t => t.id), day.spent.length], [['a', 'b'], ['t'], 1]);
});
