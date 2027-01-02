import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, createStore, normalize, STORAGE_KEY } from '../js/store.js';
import { repair } from '../js/logic/repair.js';
import { sampleData } from '../js/sample.js';
import { computeXP } from '../js/logic/leveling.js';
import { upcomingReminders } from '../js/logic/reminders.js';
import { widgetData } from '../js/logic/widget.js';
import { weekReview } from '../js/logic/review.js';
import { healthWeek } from '../js/logic/health-week.js';
import { insights } from '../js/logic/insights.js';
import { todayKey, weekStart } from '../js/util.js';

const copy = v => JSON.parse(JSON.stringify(v));
const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; };

test('healthy data is not touched, also fields this version does not know', () => {
  const data = { ...blankState(), ...sampleData() };
  data.tasks[0].fromTheFuture = { a: [1] };
  const before = copy(data);
  const after = repair(data, blankState());
  assert.deepEqual(copy(after), before);
  for (const [name, list] of Object.entries(data)) if (Array.isArray(list)) assert.equal(after[name], list, name);
});

test('a wrong value in any field never stops the rules the app runs on every change', () => {
  const sample = { ...blankState(), ...sampleData() };
  const today = todayKey();
  const wrong = [undefined, null, 7, -5, 'x', {}, [], [null], true];
  let tried = 0;
  for (const [name, list] of Object.entries(sample)) {
    if (!Array.isArray(list) || !list.length) continue;
    for (const field of new Set(list.flatMap(Object.keys))) for (const value of wrong) {
      const state = normalize({ ...sample, [name]: list.map(item => ({ ...item, [field]: value })) });
      assert.equal(state[name].length, list.length, `${name}.${field} keeps every item`);
      assert.equal(new Set(state[name].map(i => i.id)).size, list.length, `${name}.${field} has ids of its own`);
      try { computeXP(state); upcomingReminders(state); widgetData(state); weekReview(state, weekStart(today), today); healthWeek(state, weekStart(today), today); insights(state.transactions); } catch (error) { assert.fail(`${name}.${field} = ${JSON.stringify(value)}: ${error.message}`); }
      tried += 1;
    }
  }
  assert.ok(tried > 1000, `${tried} tried`);
});

test('settings, the timer and an open workout that cannot be read go back to normal', () => {
  const state = normalize({ settings: { calorieTarget: 'x', homeOpen: 'y', checkInAt: '99:99', theme: 'light', waterTarget: 0 }, timer: { activity: 'nothing', startedAt: 1 }, training: { startedAt: 1, exercises: [{ name: 'Squat', sets: null }] }, money: { cash: { amount: 'x' } } });
  const { calorieTarget, homeOpen, checkInAt, theme, waterTarget } = state.settings;
  assert.deepEqual([calorieTarget, homeOpen, checkInAt, theme, waterTarget], [2200, [], '20:00', 'light', 0]);
  assert.deepEqual([state.timer, state.training, state.money.cash], [null, null, null]);
  const timer = { activity: 'study', startedAt: 5 };
  const training = { name: 'Legs', startedAt: 5, rest: 90, exercises: [{ name: 'Squat', last: null, sets: [{ weight: 50, reps: 5, done: true }] }] };
  const kept = normalize({ timer, training });
  assert.deepEqual([kept.timer, kept.training], [timer, training]);
});

test('two browser tabs: what one saved is taken over by the other, and nothing is lost', () => {
  const storage = memory();
  const a = createStore(storage);
  const b = createStore(storage);
  a.add('tasks', { title: 'from a' });
  let told = 0;
  b.subscribe(({ state }) => { if (state) told += 1; });
  b.reload();
  b.add('tasks', { title: 'from b' });
  assert.equal(told, 2);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)).tasks.map(t => t.title).sort(), ['from a', 'from b']);
  storage.setItem(STORAGE_KEY, '{cut off');
  b.reload();
  assert.equal(b.list('tasks').length, 2, 'damaged storage never replaces what is open');
});
