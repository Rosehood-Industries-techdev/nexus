import { test } from 'node:test';
import assert from 'node:assert/strict';

import { addDays } from '../js/util.js';
import { createStore, blankState } from '../js/store.js';
import { averageMood, dropBlankEntries, monthDays, onThisDay, questionFor, saveEntry, writingStreak } from '../js/logic/journal.js';
import { bestStreak, completionRate, countOn, currentStreak, daysFree, isDone, isDueToday, longestFree, setCount, setDone, weekTarget } from '../js/logic/habits.js';
import { applyTicks, widgetData } from '../js/logic/widget.js';
import { upcomingReminders } from '../js/logic/reminders.js';

import { foodNamed, portionOf, rememberFood, shown, toPer100 } from '../js/logic/meals.js';
import { fmtHours, hoursBetween, sleepAverage } from '../js/logic/sleep.js';
import { addSet, describeGroups, lastTime, planFrom, setNumber, setsLeft, startTraining, tickSet, toWorkout } from '../js/logic/training.js';
import { workoutVolume } from '../js/logic/fitness.js';
import { answer, decks, dueCards, nextInterval, readMany } from '../js/logic/cards.js';
import { readingProgress } from '../js/logic/reading.js';
import { goalProgress, unsorted } from '../js/logic/goals.js';
import { clearDifference, patterns, reviewNudge, reviewWeek, weekReview } from '../js/logic/review.js';
import { sampleData } from '../js/sample.js';
import { computeXP, achievementStatus } from '../js/logic/leveling.js';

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

test('meals: any label becomes values per 100 g, and a portion is worked out from them', () => {
  const chicken = toPer100({ calories: 165, protein: 31, carbs: 0, fat: 3.6 });
  assert.deepEqual(portionOf(chicken, 180), { calories: 297, protein: 55.8, carbs: 0, fat: 6.5 });
  const bar = toPer100({ calories: 837, protein: 5, carbs: '', fat: null }, { per: 40, energy: 'kj' });
  assert.deepEqual([bar.calories, bar.protein, bar.carbs, bar.fat], [500.12, 12.5, null, null], 'empty is not zero');
  assert.deepEqual(portionOf(bar, 40), { calories: 200, protein: 5, carbs: null, fat: null });
  assert.equal(shown(toPer100({ calories: 1500 }, { energy: 'kj' }), 'kj').calories, 1500, 'shown as it was typed');
  assert.equal(toPer100({ calories: 50 }, { per: 0 }).calories, 50);
  for (let kj = 1; kj <= 4000; kj += 1) assert.equal(shown(toPer100({ calories: kj }, { energy: 'kj' }), 'kj').calories, kj);

  const s = createStore();
  rememberFood(s, ' Oats ', toPer100({ calories: 380 }));
  rememberFood(s, 'oats', toPer100({ calories: 389, protein: 17 }));
  rememberFood(s, 'Nothing', toPer100({}));
  assert.deepEqual(s.state.foods.map(f => [f.name, f.per100.calories, f.per100.protein]), [['Oats', 389, 17]]);
  assert.equal(foodNamed(s.state.foods, 'OATS ').name, 'Oats');
});

test('sleep: hours over midnight and averages', () => {
  assert.equal(hoursBetween('22:45', '06:15'), 7.5);
  assert.equal(hoursBetween('01:00', '08:20'), 7.33);
  assert.equal(hoursBetween('', '08:00'), null);
  assert.deepEqual([fmtHours(7.5), fmtHours(8), fmtHours(7.33), fmtHours(7.999), fmtHours(0.75), fmtHours(0)], ['7h 30m', '8h', '7h 20m', '8h', '45m', '0h']);
  const nights = [{ date: T, hours: 8, rested: 4 }, { date: addDays(T, -1), hours: 6, rested: null }, { date: addDays(T, -9), hours: 2 }];
  assert.deepEqual(sleepAverage(nights, addDays(T, -6), T), { nights: 2, hours: 7, rested: 4 });
  assert.deepEqual(sleepAverage([], T, T), { nights: 0, hours: null, rested: null });
});

test('workout plans: start with last time, tick off sets, save what was done', () => {
  const old = [{ date: '2026-12-01', exercises: [{ name: 'Squat', sets: 3, reps: 5, weight: 60 }] },
    { date: '2026-12-09', exercises: [{ name: 'squat ', sets: 2, reps: 5, weight: 80 }, { name: 'Squat', sets: 1, reps: 3, weight: 85 }] }];
  assert.equal(describeGroups(lastTime(old, 'Squat').groups, 'kg'), '2 × 5 at 80 kg, 1 × 3 at 85 kg');
  assert.equal(lastTime(old, 'Row'), null);

  const plan = { id: 'p', name: 'Legs', rest: 60, exercises: [{ name: 'Squat', muscle: 'quads', sets: 4, reps: 8, weight: 50 }, { name: 'Plank', muscle: 'abs', sets: 1, reps: 1, weight: 0 }] };
  const start = Date.UTC(2026, 11, 16, 10);
  let t = startTraining(plan, old, start);
  assert.deepEqual(t.exercises[0].sets.map(s => [s.weight, s.reps]), [[80, 5], [80, 5], [85, 3], [85, 3]]);
  t = setNumber(t, 0, 0, 'weight', '82.5');
  assert.deepEqual(t.exercises[0].sets.map(s => s.weight), [82.5, 82.5, 85, 85], 'only the sets that had the same weight follow');
  t = tickSet(t, 0, 0, start + 1000);
  assert.equal(t.restUntil, start + 61000);
  assert.deepEqual(upcomingReminders({ ...blankState(), training: t }, new Date(start + 2000)).map(r => [r.title, r.body]), [['Rest is over', 'Next: Squat']]);
  t = tickSet(tickSet(t, 0, 1), 0, 2);
  t = tickSet(tickSet(t, 0, 2), 0, 2);
  assert.equal(setsLeft(addSet(t, 1)), 3);
  const w = toWorkout(t, T, start + 40 * 60000);
  assert.deepEqual(w.exercises.map(e => [e.name, e.sets, e.reps, e.weight]), [['Squat', 2, 5, 82.5], ['Squat', 1, 3, 85]], 'sets that were not ticked are left out');
  assert.equal(w.duration, 40);
  assert.equal(workoutVolume(w), 2 * 5 * 82.5 + 3 * 85);
  assert.equal(toWorkout(t, T, start + 20 * 3600000).duration, null, 'left open for hours');
  t = tickSet(tickSet(t, 0, 3), 1, 0);
  assert.equal(t.restUntil, null, 'no rest after the last set');
  assert.deepEqual(planFrom(w).exercises.map(e => [e.name, e.sets]), [['Squat', 3]]);

  const s = createStore();
  s.add('plans', plan);
  s.setTraining(startTraining(plan, old));
  s.setWeightUnit('lb');
  assert.deepEqual([s.state.plans[0].exercises[0].weight, s.state.training.exercises[0].sets[0].weight], [110.23, 176.37]);
  s.setWeightUnit('kg');
  assert.deepEqual([s.state.plans[0].exercises[0].weight, s.state.training.exercises[0].sets[0].weight], [50, 80]);
});

test('flashcards come back later the better they are known', () => {
  let c = { id: 'a', deck: 'Spanish', front: 'perro', back: 'dog', due: T, interval: 0, reviews: 0 };
  const seen = [];
  for (let day = T, i = 0; i < 6; i += 1) { c = { ...c, ...answer(c, 'good', day) }; day = c.due; seen.push(c.interval); }
  assert.deepEqual(seen, [2, 5, 13, 33, 83, 208]);
  assert.equal(nextInterval({ ...c, interval: 300 }, 'easy'), 365, 'never longer than a year');
  for (const interval of [0, 1, 2, 5, 40, 100]) {
    const [hard, good, easy] = ['hard', 'good', 'easy'].map(g => nextInterval({ ...c, interval }, g));
    assert.ok(interval < hard && hard <= good && good < easy, `${interval}: ${hard}, ${good}, ${easy}`);
  }
  const lost = { ...c, ...answer(c, 'again', T) };
  assert.deepEqual([lost.interval, lost.due, lost.lapses, lost.ease], [0, T, 1, 2.3]);
  let hard = c;
  for (let i = 0; i < 20; i += 1) hard = { ...hard, ...answer(hard, 'again', T) };
  assert.equal(hard.ease, 1.3);

  const cards = [{ id: 1, deck: 'B', due: T, reviews: 0 }, { id: 2, deck: 'A', due: addDays(T, -2), reviews: 3, interval: 30 }, { id: 3, deck: 'A', due: addDays(T, 1), reviews: 1, interval: 1 }, { id: 4, deck: 'A', due: T, reviews: 1, interval: 4 }];
  assert.deepEqual(dueCards(cards, T).map(x => x.id), [2, 4, 1], 'new ones last');
  assert.deepEqual(dueCards(cards, T, 'A').map(x => x.id), [2, 4]);
  assert.deepEqual(decks(cards, T), [{ name: 'A', count: 3, due: 2, known: 1 }, { name: 'B', count: 1, due: 1, known: 0 }]);
  assert.deepEqual(readMany('perro = dog\n\nbuenos días – good morning\n self-made = a = b\ngato\tcat\nnothing here'),
    { cards: [{ front: 'perro', back: 'dog' }, { front: 'buenos días', back: 'good morning' }, { front: 'self-made', back: 'a = b' }, { front: 'gato', back: 'cat' }], left: ['nothing here'] });
});

test('reading goal: on track or not', () => {
  const read = d => ({ status: 'finished', finishedAt: d });
  const books = [read('2026-01-10'), read('2026-03-10'), read('2025-12-30'), { status: 'reading' }];
  assert.equal(readingProgress(books, null, T), null);
  const mid = readingProgress(books, { books: 12, year: 2026 }, '2026-07-02');
  assert.deepEqual([mid.done, mid.left, mid.ahead, mid.pace], [2, 10, -4, 18]);
  assert.equal(readingProgress(books.slice(0, 1), { books: 12, year: 2026 }, '2026-01-20').ahead, 1);
  const soon = readingProgress(books, { books: 10, year: 2027 }, T);
  assert.deepEqual([soon.year, soon.started, soon.done], [2027, false, 0]);
  assert.equal(readingProgress(books, { books: 2, year: 2026 }, T).pace, null, 'reached');
  assert.equal(readingProgress([], { books: 12, year: 2026 }, '2028-01-01').year, 2028, 'the goal goes on every year');
});

test('savings goals grow with savings payments, once each', () => {
  const save = (id, date, amount, more = {}) => ({ id, date, amount, type: 'expense', category: 'Savings', ...more });
  const take = (id, date, amount, more = {}) => ({ id, date, amount, type: 'income', category: 'From savings', ...more });
  const trip = { id: 'trip', target: 5000, start: 1000, from: '2026-10-01', by: '2027-03-16', auto: true, adds: [{ id: 'x', date: '2026-10-05', amount: 100 }] };
  const car = { id: 'car', target: 200, start: 0, from: '2026-11-01', adds: [] };
  const goals = [trip, car];
  const tx = [save(1, '2026-09-20', 999), save(2, '2026-10-01', 999), save(3, '2026-11-02', 500), take(4, '2026-11-10', 200), save(5, '2026-12-01', 250, { goal: 'car' }),
    save(6, '2026-12-02', 70, { goal: 'none' }), save(7, '2026-12-03', 30, { goal: 'deleted' }), { id: 8, date: '2026-12-04', amount: 40, type: 'expense', category: 'Groceries', goal: 'trip' }];
  const p = goalProgress(trip, goals, tx, T);
  assert.equal(p.saved, 1000 + 100 + 500 - 200 + 30);
  assert.deepEqual([p.left, p.months, p.perMonth], [3570, 3, 1190]);
  assert.ok(p.pace > 0 && p.reached > '2027-03-16', 'at this pace it is late');
  const c = goalProgress(car, goals, tx, T);
  assert.deepEqual([c.saved, c.done, c.perMonth], [250, true, null]);
  assert.deepEqual(unsorted(goals, tx), []);
  assert.deepEqual(unsorted([{ ...trip, auto: false }, car], tx).map(t => t.id), [7, 4, 3]);
  assert.deepEqual(unsorted([], tx), []);
  assert.equal(goalProgress({ ...trip, by: '2026-12-01' }, goals, tx, T).late, true);
  assert.equal(goalProgress({ id: 'new', target: 10, start: 0, from: T, adds: [] }, goals, tx, T).pace, null, 'too early to say');
});

test('the widget knows about days off', () => {
  const s = { ...blankState(), habits: [{ id: 'a', name: 'Walk', frequency: 'daily', rests: [addDays(T, -1), T, addDays(T, 200)] }, { id: 'b', name: 'Read', frequency: 'daily' }] };
  assert.deepEqual(widgetData(s, T).habits.map(h => h.off), [[T], undefined]);
});

test('weekly review: a week in numbers', () => {
  const s = { ...blankState(),
    notes: [{ journalDate: '2026-12-14', mood: 4, body: 'x' }, { journalDate: T, mood: 2 }],
    sleeps: [{ date: '2026-12-14', hours: 8 }, { date: '2026-12-15', hours: 6 }],
    habits: [{ createdAt: '2026-12-15T08:00:00', frequency: 'daily', completions: ['2026-12-15'] }, { createdAt: '2026-12-01T08:00:00', frequency: 'daily', completions: ['2026-12-14'], rests: ['2026-12-15'] }, { frequency: 'quit', since: '2026-12-01' }],
    workouts: [{ date: '2026-12-15', exercises: [{ sets: 3 }] }, { date: '2026-12-13', exercises: [] }],
    sessions: [{ date: T, minutes: 30 }] };
  const r = weekReview(s, '2026-12-14', T);
  assert.deepEqual([r.mood, r.sleep, r.habits, r.workouts, r.sets, r.focus, r.wrote], [3, 7, 1, 1, 3, 30, 1], 'days off and today still open do not count against habits');
  assert.equal(r.days.filter(d => d.ahead).length, 4);
  assert.equal(weekReview(s, '2026-12-07', T).workouts, 1);

  assert.equal(reviewWeek(new Date(2026, 11, 20, 16)), null);
  assert.equal(reviewWeek(new Date(2026, 11, 20, 18)), '2026-12-14');
  assert.equal(reviewWeek(new Date(2026, 11, 21, 8)), '2026-12-14');
  assert.equal(reviewWeek(new Date(2026, 11, 23, 8)), null);
  const monday = new Date(2026, 11, 21, 8);
  assert.equal(reviewNudge(s, monday), '2026-12-14');
  assert.equal(reviewNudge({ ...s, settings: { ...s.settings, reviewSeen: '2026-12-14' } }, monday), null);
  assert.equal(reviewNudge(blankState(), monday), null);
});

test('patterns only show when they are clear', () => {
  assert.equal(clearDifference([5, 5, 5], [1, 1, 1]), null, 'too few days');
  assert.equal(clearDifference([3, 4, 3, 5, 2, 3, 4], [3, 3, 4, 2, 4, 3, 3]), null);
  assert.deepEqual(clearDifference(Array(7).fill(4), Array(7).fill(3)), { a: 4, b: 3 });
  assert.deepEqual(patterns(blankState(), T), []);
  const s = blankState();
  for (let i = 0; i < 30; i += 1) { s.sleeps.push({ date: addDays(T, -i), hours: i % 2 ? 8 : 6 }); s.notes.push({ journalDate: addDays(T, -i), mood: i % 2 ? 4 : 2 + (i % 3 === 0) }); }
  const [p, ...others] = patterns(s, T);
  assert.deepEqual([p.id, p.a, p.split, p.days, others.length], ['sleep-mood', 4, 8, 30, 0]);
  // Random moods should almost never look like a pattern.
  let seed = 42;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let wrong = 0;
  for (let round = 0; round < 60; round += 1) {
    const x = blankState();
    for (let i = 0; i < 60; i += 1) { x.sleeps.push({ date: addDays(T, -i), hours: 6 + Math.floor(rnd() * 6) / 2 }); x.notes.push({ journalDate: addDays(T, -i), mood: 1 + Math.floor(rnd() * 5) }); }
    wrong += patterns(x, T).length;
  }
  assert.ok(wrong <= 4, `${wrong} of 60`);
});

test('the example data shows the new parts, and levels count them', () => {
  const s = sampleData(T);
  assert.ok(s.sleeps.length && s.cards.length && s.goals.length && s.plans.length);
  assert.ok(patterns(s, T).some(p => p.id === 'sleep-mood'));
  const labels = computeXP(s).sources.map(x => x.label);
  for (const l of ['Nights logged', 'Journal and moods', 'Flashcards gone through']) assert.ok(labels.includes(l), l);
  assert.ok(achievementStatus(s).find(a => a.id === 'rested').unlocked);
});
