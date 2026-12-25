import { test } from 'node:test';
import assert from 'node:assert/strict';

import { addDays } from '../js/util.js';
import { createStore, blankState } from '../js/store.js';
import { averageMood, dropBlankEntries, monthDays, onThisDay, questionFor, saveEntry, writingStreak } from '../js/logic/journal.js';
import { bestStreak, completionRate, countOn, currentStreak, daysFree, isDone, isDueToday, longestFree, setCount, setDone, weekTarget } from '../js/logic/habits.js';
import { applyTicks, widgetData } from '../js/logic/widget.js';
import { upcomingReminders } from '../js/logic/reminders.js';

const T = '2026-12-16'; // a Wednesday

test('journal: one entry per day, and blank ones are not kept', () => {
  const s = createStore();
  assert.equal(saveEntry(s, T, { body: '  ' }), null);
  saveEntry(s, T, { mood: 4 });
  saveEntry(s, T, { body: 'A good day' });
  assert.equal(s.state.notes.length, 1);
  assert.deepEqual([s.state.notes[0].mood, s.state.notes[0].body, s.state.notes[0].journalDate], [4, 'A good day', T]);
  saveEntry(s, addDays(T, -1), { mood: 2 });
  assert.equal(averageMood(s.state.notes, addDays(T, -7), T), 3);
  assert.equal(averageMood(s.state.notes, '2026-01-01', '2026-01-31'), null);
  assert.equal(writingStreak(s.state.notes, addDays(T, 1)), 2, 'today not written yet');
  assert.equal(writingStreak(s.state.notes, addDays(T, 2)), 0);
  saveEntry(s, addDays(T, -1), { mood: null });
  s.add('notes', { title: '', body: '', tags: [] });
  dropBlankEntries(s);
  assert.equal(s.state.notes.length, 2, 'only the blank journal day goes, not other notes');
});

test('journal: this day in earlier months and years, and the calendar', () => {
  const on = (journalDate, body = 'x') => ({ journalDate, body });
  const notes = [on('2026-11-16'), on('2026-09-16', ' '), on('2025-12-16'), on('2023-12-16'), on('2027-12-16'), { body: 'a note' }];
  assert.deepEqual(onThisDay(notes, T).map(m => m.ago), ['A month ago', 'A year ago', '3 years ago']);
  assert.deepEqual(onThisDay([on('2026-06-30')], '2026-07-31'), [], 'there is no 31 June');
  const days = monthDays('2026-12');
  assert.deepEqual([days.length, days[0], days[1], days.at(-1)], [32, null, '2026-12-01', '2026-12-31']);
  assert.notEqual(questionFor(T), questionFor(addDays(T, 1)));
  assert.ok(questionFor('2020-01-01') && questionFor(T, 500));
});

test('habits: days off keep the streak', () => {
  const h = { frequency: 'daily', completions: [-6, -5, -2, -1].map(n => addDays(T, n)), rests: [-4, -3].map(n => addDays(T, n)) };
  assert.equal(currentStreak(h, T), 4);
  assert.equal(bestStreak(h, T), 4);
  assert.equal(currentStreak({ ...h, rests: [addDays(T, -4)] }, T), 2, 'one of the days was not off');
  assert.equal(isDueToday({ ...h, rests: [T] }, T), false);
  assert.equal(completionRate(h, 6, T), 75, '3 of the 4 days that counted');
  assert.equal(currentStreak({ frequency: 'daily', completions: [], rests: [T] }, T), 0);

  const week = { frequency: 'weekly', target: 3, completions: ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-15', '2026-12-16', '2026-12-17'], rests: Array.from({ length: 7 }, (_, i) => addDays('2026-12-07', i)) };
  assert.equal(weekTarget(week, '2026-12-08'), 0);
  assert.equal(currentStreak(week, '2026-12-18'), 2, 'a week off neither counts nor breaks it');
  assert.equal(bestStreak(week), 2);
  assert.equal(weekTarget({ ...week, rests: ['2026-12-14', '2026-12-15'] }, T), 2);
});

test('habits: counting up to a goal', () => {
  let h = { goal: 3, completions: [] };
  const add = n => { h = { ...h, ...setCount(h, T, countOn(h, T) + n) }; };
  add(1); add(1);
  assert.deepEqual([countOn(h, T), isDone(h, T)], [2, false]);
  add(1); add(1);
  assert.deepEqual([countOn(h, T), isDone(h, T)], [4, true]);
  add(-2);
  assert.deepEqual([countOn(h, T), isDone(h, T)], [2, false]);
  h = { ...h, ...setDone(h, T, true) };
  assert.deepEqual([countOn(h, T), h.completions], [3, [T]]);
  h = { ...h, ...setDone(h, T, false) };
  assert.deepEqual([h.counts, h.completions], [{}, []]);
  assert.equal(countOn({ goal: 8, completions: [T] }, T), 8, 'ticked before it had a goal');

  const s = createStore();
  const { id } = s.add('habits', { name: 'Water', frequency: 'daily', goal: 8, completions: [], counts: { [T]: 5 } });
  const tick = on => applyTicks(s, [{ seq: 1, kind: 'habit', id, day: T, on, at: `${T}T10:00:00Z` }]);
  tick(true); tick(true);
  assert.deepEqual([countOn(s.find('habits', id), T), isDone(s.find('habits', id), T)], [8, true], 'the widget finishes it');
  tick(false);
  assert.equal(countOn(s.find('habits', id), T), 0);
});

test('habits to break count the days without', () => {
  const h = { id: 'q', name: 'Smoking', frequency: 'quit', since: '2026-12-01', completions: [], remindAt: '09:00' };
  assert.equal(daysFree(h, T), 15);
  const slipped = { ...h, slips: ['2026-11-01', '2026-12-11'] };
  assert.deepEqual([daysFree(slipped, T), longestFree(slipped, T)], [5, 10], 'slips before giving up do not count');
  assert.deepEqual([currentStreak(h, T), bestStreak(h, T)], [15, 15]);
  assert.equal(daysFree({ ...h, slips: [T] }, T), 0);
  assert.equal(isDueToday(h, T), false);
  const state = { ...blankState(), habits: [h] };
  assert.equal(widgetData(state, T).habits.length, 0);
  assert.equal(upcomingReminders(state, new Date(2026, 11, 16, 8)).length, 0);
});
