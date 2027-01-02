import { test } from 'node:test';
import assert from 'node:assert/strict';

import { dateKey, addDays, weekStart, addMonths, daysBetween, relDay, pct } from '../js/util.js';
import { createStore, validateBackup, COLLECTIONS, blankState, STORAGE_KEY } from '../js/store.js';
import { toggleDay, currentStreak, bestStreak, completionRate, isDueToday, weekCount } from '../js/logic/habits.js';
import { taskView, sortTasks, nextDue, nextOccurrence, isOverdue, doneOn } from '../js/logic/tasks.js';
import { monthTotals, cashflow, budgetProgress, rule503020, balance, categoryList, nameProblem, tidyName, renameCategory, removeCategory, suggestBudgets as budgetIdeas } from '../js/logic/money.js';
import { estimate1RM, muscleLoad, bestLifts, workoutVolume, mealTotals, convertWeight } from '../js/logic/fitness.js';
import { computeXP, levelInfo, xpForNext, achievementStatus } from '../js/logic/leveling.js';
import { upcomingReminders, currentReminderIds, reminderId, REMINDER_LIMIT } from '../js/logic/reminders.js';
import { createLock, pinMatches, waitAfter, secondsLeft, shouldLock } from '../js/logic/lock.js';
import { widgetData, applyTicks } from '../js/logic/widget.js';
import { finishTimer } from '../js/logic/timer.js';
import { isNewer, checkDue, updateToShow } from '../js/logic/updates.js';
import { backupNudge, copyWait, isDue, lostMuch, markOf, sortFiles } from '../js/logic/backup.js';
import { sampleData } from '../js/sample.js';

const T = '2026-12-16'; // a Wednesday

test('dates use local calendar keys', () => {
  assert.equal(dateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekStart(T), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // Sunday belongs to the week starting Monday
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(daysBetween('2026-12-01', T), 15);
  assert.equal(relDay(T, T), 'Today');
  assert.equal(relDay('2026-12-17', T), 'Tomorrow');
  assert.equal(relDay('2026-12-13', T), '3 days ago');
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(5, 0), 0);
});

test('store adds, updates, removes and restores', () => {
  const store = createStore();
  let notified = 0;
  store.subscribe(() => { notified += 1; });
  const a = store.add('tasks', { title: 'A' });
  const b = store.add('tasks', { title: 'B' });
  assert.deepEqual(store.list('tasks').map(t => t.title), ['B', 'A']);
  store.update('tasks', a.id, { title: 'A2' });
  assert.equal(store.find('tasks', a.id).title, 'A2');
  assert.ok(store.find('tasks', a.id).updatedAt);
  const removed = store.remove('tasks', b.id);
  assert.equal(store.list('tasks').length, 1);
  store.restore(removed);
  assert.deepEqual(store.list('tasks').map(t => t.title), ['B', 'A2']);
  store.update('tasks', a.id, { title: 'quiet' }, { silent: true });
  assert.equal(notified, 5);
  assert.throws(() => store.add('nope', {}));
});

test('store persists to storage and survives corrupt data', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const first = createStore(storage);
  first.add('books', { title: 'Saved' });
  first.setSettings({ currency: 'EUR' });
  const second = createStore(storage);
  assert.equal(second.list('books')[0].title, 'Saved');
  assert.equal(second.state.settings.currency, 'EUR');
  mem.set('nexus:data', '{not json');
  assert.deepEqual(createStore(storage).list('books'), []);
});

test('backups round-trip and bad files are rejected', () => {
  const store = createStore();
  store.add('notes', { title: 'Hello' });
  const data = JSON.parse(JSON.stringify(store.exportData()));
  const other = createStore();
  other.importData(data);
  assert.equal(other.list('notes')[0].title, 'Hello');
  assert.throws(() => validateBackup({ books: [] }), /not a Nexus backup/);
  assert.throws(() => validateBackup({ app: 'nexus', version: 99 }), /newer version/);
  assert.throws(() => validateBackup({ app: 'nexus', version: 1, tasks: 'x' }), /damaged/);
  const filled = validateBackup({ app: 'nexus', version: 1 });
  for (const c of COLLECTIONS) assert.ok(Array.isArray(filled[c]));
});

test('reset keeps settings but clears data', () => {
  const store = createStore();
  store.setSettings({ theme: 'light' });
  store.add('habits', { name: 'x' });
  store.reset();
  assert.equal(store.list('habits').length, 0);
  assert.equal(store.state.settings.theme, 'light');
});

test('daily habit streaks', () => {
  const h = { frequency: 'daily', completions: [addDays(T, -3), addDays(T, -2), addDays(T, -1)] };
  assert.equal(currentStreak(h, T), 3, 'today not done yet does not break the streak');
  h.completions = toggleDay(h, T);
  assert.equal(currentStreak(h, T), 4);
  h.completions = toggleDay(h, T);
  assert.equal(currentStreak(h, T), 3, 'toggling twice undoes');
  assert.equal(currentStreak({ completions: [addDays(T, -2)] }, T), 0);
  assert.equal(bestStreak({ completions: ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07'] }), 3);
  assert.equal(completionRate({ completions: [T, addDays(T, -1)] }, 10, T), 20);
});

test('weekly habit targets and streaks', () => {
  const h = { frequency: 'weekly', target: 2, completions: ['2026-12-07', '2026-12-09', '2026-11-30', '2026-12-02', '2026-12-14'] };
  assert.equal(weekCount(h, T), 1);
  assert.equal(isDueToday(h, T), true);
  assert.equal(currentStreak(h, T), 2, 'this week not finished yet; two full weeks before it');
  h.completions.push('2026-12-15');
  assert.equal(isDueToday(h, T), false, 'target met for the week');
  assert.equal(currentStreak(h, T), 3);
  assert.equal(bestStreak(h), 3);
});

test('task views, ordering and repeats', () => {
  const tasks = [
    { id: 1, title: 'late', due: '2026-12-10', status: 'todo', priority: 'low' },
    { id: 2, title: 'today high', due: T, status: 'todo', priority: 'high' },
    { id: 3, title: 'today low', due: T, status: 'todo', priority: 'low' },
    { id: 4, title: 'later', due: '2026-12-20', status: 'todo' },
    { id: 5, title: 'someday', due: '', status: 'todo' },
    { id: 6, title: 'done', due: T, status: 'done', completedAt: '2026-12-16T10:00:00Z' },
  ];
  assert.deepEqual(sortTasks(taskView(tasks, 'today', T)).map(t => t.id), [1, 2, 3]);
  assert.deepEqual(taskView(tasks, 'upcoming', T).map(t => t.id), [4]);
  assert.deepEqual(taskView(tasks, 'someday', T).map(t => t.id), [5]);
  assert.deepEqual(taskView(tasks, 'done', T).map(t => t.id), [6]);
  assert.equal(isOverdue(tasks[0], T), true);
  assert.equal(nextDue('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(nextDue(T, 'weekly'), '2026-12-23');
  assert.equal(nextDue(T, 'none'), null);
  const next = nextOccurrence({ id: 'x', title: 'Pay rent', due: T, repeat: 'monthly', status: 'done', completedAt: 'now', subtasks: [{ id: 's', title: 'a', done: true }] }, T);
  assert.equal(next.due, '2027-01-16');
  assert.equal(next.status, 'todo');
  assert.equal(next.id, undefined);
  assert.equal(next.subtasks[0].done, false);
});

test('data that cannot be read is kept aside instead of overwritten', () => {
  const open = raw => {
    const mem = new Map([[STORAGE_KEY, raw]]);
    return createStore({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) });
  };
  const cut = open('{"tasks":[{"title":"precious"');
  cut.add('tasks', { title: 'new' });
  assert.equal(cut.foundDamage, true);
  assert.match(cut.damagedCopy(), /precious/);
  cut.discardDamagedCopy();
  assert.equal(cut.damagedCopy(), null);

  const partly = open('{"tasks":{"broken":1},"notes":[{"id":"n","title":"fine"}]}');
  assert.equal(partly.list('notes')[0].title, 'fine', 'readable sections still load');
  assert.match(partly.damagedCopy(), /broken/);

  const good = open(JSON.stringify(blankState()));
  assert.equal(good.foundDamage, false);
  assert.equal(good.damagedCopy(), null);
});

test('switching weight unit converts logged weights and back again', () => {
  const store = createStore();
  store.add('workouts', { name: 'Legs', exercises: [{ name: 'Squat', weight: 100 }, { name: 'Pull-up', weight: 0 }] });
  store.add('weights', { weight: 78.6 });
  store.setWeightUnit('lb');
  assert.equal(store.state.settings.weightUnit, 'lb');
  assert.equal(store.list('workouts')[0].exercises[0].weight, 220.46);
  store.setWeightUnit('kg');
  assert.deepEqual(store.list('workouts')[0].exercises.map(e => e.weight), [100, 0]);
  assert.equal(store.list('weights')[0].weight, 78.6);
  for (let tenths = 0; tenths <= 5000; tenths += 1) {
    const w = tenths / 10;
    assert.equal(convertWeight(convertWeight(w, 'kg', 'lb'), 'lb', 'kg'), w, `${w} kg`);
    assert.equal(convertWeight(convertWeight(w, 'lb', 'kg'), 'kg', 'lb'), w, `${w} lb`);
  }
  assert.equal(convertWeight(null, 'kg', 'lb'), null);
});

test('a repeating task finished late skips the missed dates', () => {
  const next = (due, repeat) => nextOccurrence({ title: 'x', due, repeat, nextId: 'old' }, T);
  assert.equal(next('2026-12-11', 'daily').due, '2026-12-17');
  assert.equal(next('2026-12-07', 'weekly').due, '2026-12-21', 'keeps its weekday');
  assert.equal(next('2026-10-31', 'monthly').due, '2026-12-31', 'keeps its day of the month');
  assert.equal(next(T, 'daily').due, '2026-12-17');
  assert.equal(next('2026-12-18', 'daily').due, '2026-12-19', 'finished early');
  assert.equal(next(T, 'daily').nextId, undefined);
});

test('"done today" follows the local clock, also just after midnight', () => {
  const early = new Date(2026, 11, 16, 0, 30).toISOString();
  assert.equal(doneOn({ status: 'done', completedAt: early }, T), true);
  assert.equal(doneOn({ status: 'done', completedAt: early }, '2026-12-15'), false);
  assert.equal(doneOn({ status: 'todo', completedAt: null }, T), false);
});

test('reminders: tasks on their due date, habits on the days still needed', () => {
  const now = new Date(2026, 11, 16, 12, 0); // Wednesday noon
  const state = {
    ...blankState(),
    tasks: [
      { id: 'a', title: 'Later today', due: T, remindAt: '18:30', status: 'todo' },
      { id: 'b', title: 'Passed', due: T, remindAt: '08:00', status: 'todo' },
      { id: 'c', title: 'Done', due: T, remindAt: '18:30', status: 'done' },
      { id: 'd', title: 'No time', due: T, remindAt: '', status: 'todo' },
      { id: 'e', title: 'No date', due: '', remindAt: '18:30', status: 'todo' },
      { id: 'f', title: 'Far off', due: '2027-06-01', remindAt: '09:00', status: 'todo' },
    ],
  };
  const list = upcomingReminders(state, now);
  assert.deepEqual(list.map(r => r.title), ['Later today', 'Far off']);
  assert.equal(list[0].at.getTime(), new Date(2026, 11, 16, 18, 30).getTime(), 'on the local clock');
  assert.deepEqual([...currentReminderIds(state, now)].sort(), [reminderId('a', T), reminderId('b', T)].sort());

  const daily = { id: 'h', name: 'Walk', frequency: 'daily', remindAt: '18:00', completions: [] };
  const days = h => upcomingReminders({ ...blankState(), habits: [h] }, now).map(r => dateKey(r.at));
  assert.equal(days(daily).length, 30);
  assert.equal(days(daily)[0], T);
  assert.equal(days({ ...daily, completions: [T] })[0], '2026-12-17', 'done today: no reminder today');
  const weekly = { ...daily, frequency: 'weekly', target: 2, completions: ['2026-12-14', '2026-12-15'] };
  assert.equal(days(weekly)[0], '2026-12-21', 'target met: quiet until next Monday');

  const many = Array.from({ length: 20 }, (_, i) => ({ ...daily, id: `h${i}` }));
  const all = upcomingReminders({ ...blankState(), habits: many }, now);
  assert.equal(all.length, REMINDER_LIMIT);
  assert.equal(new Set(all.map(r => r.id)).size, all.length, 'ids do not clash');
  assert.ok(all.every(r => Number.isInteger(r.id) && r.id > 0 && r.id < 2 ** 31));
});

test('PIN lock: only the right PIN matches and wrong tries slow down', async () => {
  const lock = await createLock('0412', 5);
  assert.ok(!JSON.stringify(lock).includes('0412'), 'the PIN itself is not kept');
  assert.equal(await pinMatches(lock, '0412'), true);
  assert.equal(await pinMatches(lock, '412'), false);
  assert.notEqual((await createLock('0412')).hash, lock.hash, 'same PIN, different hash');
  for (const bad of ['123', '123456789', '12a4', '']) await assert.rejects(createLock(bad));
  assert.deepEqual([1, 4, 5, 6, 50].map(waitAfter), [0, 0, 30, 60, 900]);
  assert.equal(secondsLeft({ waitUntil: 31000 }, 1000), 30);
  assert.equal(secondsLeft({ waitUntil: 9e15 }, 1000), 900, 'a changed clock cannot lock for ever');
  assert.equal(shouldLock(lock, 1000, 1000 + 299999), false);
  assert.equal(shouldLock(lock, 1000, 1000 + 300000), true);
  assert.equal(shouldLock(lock, 5000, 1000), true, 'clock turned back');
  assert.equal(shouldLock(null, 1000, 9e9), false);
});

test('the lock stays on the device: not in backups, not removed by a restore or reset', async () => {
  const store = createStore();
  store.setLock(await createLock('1234'));
  store.setBackup({ lastAt: '2026-01-01T00:00:00Z' });
  const data = JSON.parse(JSON.stringify(store.exportData()));
  assert.equal('lock' in data, false);
  assert.equal('backup' in data, false);
  store.importData({ ...data, lock: null });
  assert.ok(store.state.lock);
  store.replace(blankState());
  assert.ok(store.state.lock);
  store.reset();
  assert.ok(store.state.lock);
  const other = createStore();
  other.importData({ ...data, lock: { hash: 'x' } });
  assert.equal(other.state.lock, null, 'a backup cannot bring a lock along');
});

test('backup reminders: only when there is something new worth keeping', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const ago = days => new Date(now - days * 86400000).toISOString();
  const state = (count, age, backup = null) => ({ ...blankState(), backup, tasks: Array.from({ length: count }, () => ({ createdAt: ago(age) })) });
  assert.equal(backupNudge(state(3, 60), now), null, 'hardly any data');
  assert.equal(backupNudge(state(20, 2), now), null, 'only just started');
  assert.deepEqual(backupNudge(state(20, 8), now), { days: null });
  assert.equal(backupNudge(state(20, 8, { snoozedUntil: ago(-3) }), now), null, 'asked for later');
  assert.equal(backupNudge(state(20, 5, { lastAt: ago(10) }), now), null, 'recent backup');
  assert.deepEqual(backupNudge(state(20, 5, { lastAt: ago(31) }), now), { days: 31 });
  assert.equal(backupNudge(state(20, 50, { lastAt: ago(31) }), now), null, 'nothing new since');
});

test('money totals, budgets and the 50/30/20 check', () => {
  const tx = [
    { type: 'income', amount: 3000, category: 'Salary', date: '2026-12-01' },
    { type: 'expense', amount: 1200, category: 'Housing', date: '2026-12-01' },
    { type: 'expense', amount: 300, category: 'Dining', date: '2026-12-05' },
    { type: 'expense', amount: 600, category: 'Savings', date: '2026-12-06' },
    { type: 'expense', amount: 100, category: 'Dining', date: '2026-11-20' },
  ];
  const m = monthTotals(tx, '2026-12');
  assert.equal(m.income, 3000);
  assert.equal(m.expense, 1500, 'savings are not spending');
  assert.equal(m.saved, 600);
  const back = monthTotals([...tx, { type: 'income', amount: 700, category: 'From savings', date: '2026-12-07' }], '2026-12');
  assert.deepEqual([back.income, back.expense, back.saved, back.net, back.byCategory.Savings], [3000, 1500, -100, 1600, undefined], 'nor is taking them back income');
  assert.equal(m.net, 900);
  assert.equal(m.byCategory.Dining, 300);
  assert.equal(balance(tx), 800);
  const flow = cashflow(tx, '2026-12', 2);
  assert.deepEqual(flow.map(f => f.month), ['2026-11', '2026-12']);
  assert.equal(flow[0].expense, 100);
  const [dining] = budgetProgress([{ category: 'Dining', limit: 250 }], tx, '2026-12');
  assert.equal(dining.over, true);
  assert.equal(dining.remaining, -50);
  const rule = rule503020([{ category: 'Housing', kind: 'need' }], tx, '2026-12');
  assert.deepEqual(rule.map(r => r.actualPct), [40, 10, 20]);
});

test('fitness: volume, 1RM, muscle load and best lifts', () => {
  assert.equal(estimate1RM(100, 1), 100);
  assert.equal(estimate1RM(100, 10), 133);
  const workouts = [
    { date: T, exercises: [{ name: 'Bench press', muscle: 'chest', sets: 4, reps: 8, weight: 70 }, { name: 'Squat', muscle: 'quads', sets: 3, reps: 5, weight: 100 }] },
    { date: addDays(T, -10), exercises: [{ name: 'bench press', muscle: 'chest', sets: 3, reps: 3, weight: 85 }] },
  ];
  assert.equal(workoutVolume(workouts[0]), 4 * 8 * 70 + 3 * 5 * 100);
  const load = muscleLoad(workouts, 7, T);
  assert.equal(load.chest.sets, 4);
  assert.equal(load.lats.level, 0);
  assert.ok(load.chest.level >= 1 && load.chest.level <= 5);
  assert.equal(muscleLoad(workouts, 30, T).chest.sets, 7);
  const best = bestLifts(workouts);
  assert.equal(best.find(b => b.name.toLowerCase() === 'bench press').weight, 85, 'same exercise matched case-insensitively');
  assert.deepEqual(mealTotals([{ calories: 500, protein: 30 }, { calories: '200', carbs: 10 }]), { calories: 700, protein: 30, carbs: 10, fat: 0 });
});

test('leveling: XP comes from data and levels need more XP each time', () => {
  assert.equal(xpForNext(1), 100);
  assert.equal(xpForNext(2), 175);
  assert.deepEqual(levelInfo(0), { level: 1, current: 0, needed: 100, progress: 0 });
  assert.equal(levelInfo(100).level, 2);
  assert.equal(levelInfo(274).level, 2);
  assert.equal(levelInfo(275).level, 3);
  const empty = computeXP(blankState());
  assert.equal(empty.total, 0);
  const state = { ...blankState(), books: [{ status: 'finished', pages: 300 }], tasks: [{ status: 'done' }, { status: 'todo' }] };
  const xp = computeXP(state);
  assert.equal(xp.areas.mind, 130);
  assert.equal(xp.areas.journal, 15);
  assert.equal(xp.total, 145);
  const badges = achievementStatus(state);
  assert.equal(badges.find(b => b.id === 'first-book').unlocked, true);
  assert.equal(badges.find(b => b.id === 'bookworm').progress, 10);
});

test('example data has the full shape and sensible content', () => {
  const data = sampleData(T);
  const store = createStore();
  store.replace(data);
  for (const c of COLLECTIONS) assert.ok(Array.isArray(store.state[c]), c);
  assert.ok(data.workouts.length >= 15);
  assert.ok(data.workouts.every(w => w.date <= T), 'no workouts in the future');
  assert.ok(data.transactions.every(t => t.date <= T), 'no transactions in the future');
  const ids = Object.values(data).filter(Array.isArray).flat().map(x => x.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  assert.ok(computeXP(data).total > 1000);
});

test('own categories: names, renaming and removing', () => {
  const own = { expense: ['Pets'], income: [] };
  assert.deepEqual(categoryList('expense', own).slice(-2), ['Pets', 'Other']);
  assert.equal(tidyName('  side   job '), 'Side job');
  assert.equal(nameProblem('Side job', 'income', own), '');
  for (const name of ['', 'pets', 'groceries', 'savings', 'from savings', 'skip', '-x', 'x'.repeat(25)]) assert.ok(nameProblem(name, 'expense', own), name);
  assert.equal(nameProblem('PETS', 'expense', own, 'Pets'), '', 'its own name in other letters is fine');
  const state = { money: { hidden: [], categories: own }, transactions: [{ type: 'expense', category: 'Pets' }, { type: 'income', category: 'Pets' }], budgets: [{ category: 'Pets', limit: 5 }], bankRules: [{ key: 'expense|vet', category: 'Pets' }] };
  const renamed = renameCategory(state, 'expense', 'Pets', 'Dogs');
  assert.deepEqual([renamed.money.categories.expense, renamed.transactions.map(t => t.category), renamed.budgets[0].category, renamed.bankRules[0].category], [['Dogs'], ['Dogs', 'Pets'], 'Dogs', 'Dogs']);
  const removed = removeCategory(state, 'expense', 'Pets');
  assert.deepEqual([removed.money.categories.expense, removed.transactions.map(t => t.category), removed.budgets, removed.bankRules], [[], ['Other', 'Pets'], [], []]);
  const spent = ['2026-11-01', '2026-11-30'].map(date => ({ type: 'expense', category: 'Pets', amount: 50, date }));
  assert.deepEqual(budgetIdeas([], spent, '2026-12').map(s => [s.category, s.limit]), [['Pets', 100]]);
});

test('automatic backups: when, what to keep, and not replacing a good copy with little', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const ago = hours => new Date(now - hours * 3600000).toISOString();
  const state = (count, backup = null) => ({ ...blankState(), backup, tasks: Array.from({ length: count }, () => ({ createdAt: ago(1) })) });
  assert.equal(isDue(state(1), undefined, 'a', now), true, 'the first one');
  assert.equal(isDue(state(0), undefined, 'a', now), false, 'an empty app never replaces a backup');
  assert.equal(isDue(state(5, { examples: true }), undefined, 'a', now), false);
  assert.equal(isDue({ ...state(5), settings: { autoBackup: false } }, undefined, 'a', now), false);
  const copy = photoBytes => ({ at: new Date(now - 5 * 3600000).toISOString(), mark: 'b', photoBytes });
  const due = c => isDue(state(5), c, 'a', now, copyWait(c));
  assert.deepEqual([due(copy()), due(copy(1e6)), due(copy(5e6))], [true, true, false], 'a big copy is not uploaded every hour');
  assert.equal(isDue(state(5), { at: ago(5), mark: 'a' }, 'a', now), false, 'nothing changed');
  assert.equal(isDue(state(5), { at: ago(0.5), mark: 'b' }, 'a', now), false, 'less than an hour ago');
  assert.equal(isDue(state(5), { at: ago(2), mark: 'b' }, 'a', now), true);
  assert.equal(isDue(state(5), { at: ago(0.5), mark: 'b', error: 'x' }, 'a', now), true, 'try again after a failure');
  assert.equal(isDue(state(5), { at: ago(-48), mark: 'b' }, 'a', now), true, 'the clock was wrong');
  assert.equal(lostMuch(state(5), { count: 100 }), true);
  assert.equal(lostMuch(state(60), { count: 100 }), false);
  assert.equal(lostMuch(state(1), {}), false);
  const s = createStore(); s.add('tasks', { title: 'x' });
  const a = markOf(s.exportData()); s.setBackup({ lastAt: ago(1) });
  assert.equal(markOf(s.exportData()), a, 'the backup notes themselves are no change');
  s.setProfile({ name: 'y' }); assert.notEqual(markOf(s.exportData()), a);
  const files = Array.from({ length: 10 }, (_, i) => ({ path: String(i), at: ago(i * 24), before: i % 3 === 2 }));
  assert.deepEqual([sortFiles(files).keep.map(f => f.path).join(''), sortFiles(files).remove.map(f => f.path).join('')], ['012345679', '8']);
  assert.deepEqual(backupNudge(state(20, { copy: { at: ago(1), error: 'gone' } }), now), { problem: 'gone' });
  assert.equal(backupNudge({ ...state(20, { copy: { at: ago(1) } }) }, now), null, 'a working copy needs no reminder');
});

test('backup files stay reachable after deleting everything, and a restore keeps the chosen place', () => {
  const s = createStore();
  s.setBackup({ files: [{ path: 'a' }], copy: { uri: 'u' }, examples: true });
  const data = JSON.parse(JSON.stringify(s.exportData()));
  s.importData(data);
  assert.deepEqual([s.state.backup.copy, s.state.backup.examples], [{ uri: 'u' }, false]);
  s.reset();
  assert.deepEqual(s.state.backup, { files: [{ path: 'a' }] });
});

test('updates: comparing versions, once a day, and putting one off', () => {
  assert.equal(isNewer('1.1.10', '1.1.9'), true);
  assert.equal(isNewer('1.2', '1.1.99'), true);
  for (const [a, b] of [['1.1.9', '1.1.9'], ['1.1.8', '1.1.9'], ['1.1', '1.1.0'], ['', '1.1'], [undefined, '1.1'], ['junk', '1.1']]) assert.equal(isNewer(a, b), false, `${a} ${b}`);
  const now = 1e12, day = 86400000;
  assert.deepEqual([checkDue(0, now), checkDue(now - day / 2, now), checkDue(now - day, now), checkDue(now + day, now)], [true, false, true, true]);
  const latest = { version: '1.1.10' };
  assert.equal(updateToShow({ latest }, '1.1.9', now), latest);
  assert.equal(updateToShow({ latest }, '1.1.10', now), null);
  assert.equal(updateToShow({ latest }, '', now), null);
  assert.equal(updateToShow({ latest, later: { version: '1.1.10', until: now + 1 } }, '1.1.9', now), null);
  assert.equal(updateToShow({ latest, later: { version: '1.1.9', until: now + 1 } }, '1.1.8', now), latest, 'a newer one is mentioned again');
});

test('widget: what it is given', () => {
  const today = '2026-12-25'; // a Friday
  const state = { ...blankState(),
    habits: [{ id: 'a', name: 'Read', frequency: 'daily', color: 'blue', completions: ['2026-12-20', '2026-12-24', today] }, { id: 'b', name: 'Run', frequency: 'weekly', target: 9, completions: [] }],
    tasks: [{ id: 't1', title: 'Soon', due: '2026-12-28', status: 'todo', notes: 'private' }, { id: 't2', title: 'Late', due: '2026-12-20', repeat: 'weekly', status: 'todo' }, { id: 't3', title: 'No date', due: '', status: 'todo' }, { id: 't4', title: 'Far', due: '2027-06-01', status: 'todo' },
      { id: 't5', title: 'Done', due: today, status: 'done', completedAt: new Date(2026, 11, 25, 9).toISOString() }, { id: 't6', title: 'Old', due: '2026-12-01', status: 'done', completedAt: new Date(2026, 11, 1, 9).toISOString() }] };
  const data = widgetData(state, today);
  assert.deepEqual(data.habits.map(h => [h.id, h.weekly, h.done]), [['a', 0, ['2026-12-24', today]], ['b', 7, []]], 'this week only');
  assert.deepEqual(data.tasks.map(t => [t.id, t.done]), [['t2', undefined], ['t5', today], ['t1', undefined]]);
  assert.deepEqual(data.tasks[0].later.slice(0, 2), ['2026-12-27', '2027-01-03']);
  assert.ok(!JSON.stringify(data).includes('private'));

  const locked = widgetData({ ...state, lock: { hash: 'x' } }, today);
  assert.deepEqual(Object.keys(locked).sort(), ['accent', 'locked', 'theme', 'timer'], 'no names with the app lock on');
  assert.equal(widgetData({ ...state, lock: { hash: 'x' }, settings: { ...state.settings, widgetWhenLocked: true } }, today).habits.length, 2);
});

test('widget: ticks go into the data once, on the day they were made', () => {
  const s = createStore();
  const h = s.add('habits', { name: 'Read', frequency: 'daily', completions: [] });
  const once = s.add('tasks', { title: 'Once', due: '2026-12-20', status: 'todo', repeat: 'none' });
  const daily = s.add('tasks', { title: 'Daily', due: '2026-12-20', status: 'todo', repeat: 'daily' });
  const at = d => new Date(2026, 11, d, 21).toISOString();
  const tick = (seq, kind, id, d, on = true) => ({ seq, kind, id, day: `2026-12-${d}`, on, at: at(d) });
  const ticks = [tick(3, 'task', daily.id, 21), tick(1, 'habit', h.id, 20), tick(2, 'task', daily.id, 20), tick(4, 'task', once.id, 21), tick(5, 'habit', 'gone', 21), tick(6, 'task', 'gone', 21)];
  const check = () => {
    assert.deepEqual(s.find('habits', h.id).completions, ['2026-12-20']);
    assert.equal(s.find('tasks', once.id).completedAt, at(21));
    assert.deepEqual(s.state.tasks.filter(t => t.title === 'Daily').map(t => [t.due, t.status]).sort(), [['2026-12-20', 'done'], ['2026-12-21', 'done'], ['2026-12-22', 'todo']]);
  };
  applyTicks(s, ticks);
  check();
  applyTicks(s, ticks);
  check();
  applyTicks(s, [tick(7, 'task', daily.id, 21, false), tick(8, 'habit', h.id, 20, false), tick(9, 'task', once.id, 21, false)]);
  assert.deepEqual(s.state.tasks.filter(t => t.title === 'Daily').map(t => [t.due, t.status]).sort(), [['2026-12-20', 'done'], ['2026-12-21', 'todo']]);
  assert.deepEqual([s.find('habits', h.id).completions, s.find('tasks', once.id).status], [[], 'todo']);
});

test('focus timer: started and stopped in Nexus or on the widget', () => {
  const s = createStore();
  const start = new Date(2026, 11, 25, 23, 50).getTime();
  const at = min => new Date(start + min * 60000).toISOString();
  const event = (seq, on, min, startedAt = start) => ({ seq, kind: 'timer', id: 'study', day: '2026-12-25', on, at: at(min), startedAt });
  assert.equal(finishTimer(s), null);

  applyTicks(s, [event(1, true, 0)]);
  assert.deepEqual(s.state.timer, { activity: 'study', startedAt: start });
  assert.deepEqual(widgetData(s.state).timer, s.state.timer);
  applyTicks(s, [event(2, false, 25, start + 5)]);
  assert.ok(s.state.timer, 'a stop for another session changes nothing');

  const both = [event(1, true, 0), event(3, false, 25)];
  applyTicks(s, both);
  applyTicks(s, both);
  assert.equal(s.state.timer, null);
  assert.deepEqual(s.state.sessions.map(x => [x.activity, x.minutes, x.date]), [['study', 25, '2026-12-25']], 'saved once, on the day it started');

  s.setTimer({ activity: 'work', startedAt: start });
  assert.deepEqual(finishTimer(s, start + 20000), { activity: 'work', minutes: 0 });
  assert.equal(s.state.sessions.length, 1, 'too short to save');
});

test('a monthly task on the 31st stays on the last day, also after a shorter month', () => {
  const follow = (task, times) => Array.from({ length: times }, () => (task = nextOccurrence(task, task.due)).due);
  const start = { id: 'r', title: 'Rent', due: '2027-01-31', repeat: 'monthly', status: 'todo' };
  assert.deepEqual(follow(start, 5), ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
  assert.deepEqual(follow({ ...start, due: '2027-01-30' }, 2), ['2027-02-28', '2027-03-30']);
  assert.deepEqual(follow({ ...start, due: '2027-02-28' }, 2), ['2027-03-28', '2027-04-28'], 'chosen on the 28th means the 28th');
  const february = nextOccurrence(start, '2027-01-31');
  assert.equal(nextOccurrence({ ...february, due: '2027-03-10' }, '2027-03-10').due, '2027-04-10', 'moved by hand: the new day counts');
  assert.ok(!('monthDay' in nextOccurrence({ ...start, due: '2027-01-15' }, '2027-01-15')));
});

test('amounts that add up to exactly the budget are not over it, and nothing shows as minus zero', () => {
  const spent = [100.1, 200.2].map((amount, i) => ({ id: String(i), type: 'expense', category: 'Dining', amount, date: '2027-01-02' }));
  const [b] = budgetProgress([{ category: 'Dining', limit: 300.3 }], spent, '2027-01');
  assert.deepEqual([b.spent, b.remaining, b.over], [300.3, 0, false]);
  const totals = monthTotals([...spent, { type: 'income', category: 'Salary', amount: 300.3, date: '2027-01-01' }], '2027-01');
  assert.ok(Object.is(totals.net, 0));
});
