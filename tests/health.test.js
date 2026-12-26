import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalize } from '../js/store.js';
import { recipePortion, recipeTotals, withoutValues } from '../js/logic/recipes.js';
import { histories, newBests, pointsOf, progressList, trend } from '../js/logic/progress.js';
import { hasHealth, healthWeek } from '../js/logic/health-week.js';
import { readSpoken, saveSpoken } from '../js/logic/spoken.js';

const per = (calories, protein = null, carbs = null, fat = null) => ({ calories, protein, carbs, fat });
const curry = { name: 'Chicken curry', servings: 4, cooked: 1000, items: [{ name: 'Chicken', grams: 500, per100: per(100, 20) }, { name: 'Rice', grams: 200, per100: per(360, 7, 79) }, { name: 'Salt', grams: 5, per100: per(null) }] };

test('recipes: a serving, a weighed plate, and foods that change', () => {
  assert.deepEqual(recipeTotals(curry, []), { calories: 1220, protein: 114, carbs: 158, fat: null });
  assert.deepEqual(recipePortion(curry, [], { servings: 1 }), { calories: 305, protein: 28.5, carbs: 39.5, fat: null, grams: null, per100: null, servings: 1 });
  assert.equal(recipePortion(curry, [], { servings: 0.5 }).calories, 153);
  const plate = recipePortion(curry, [], { grams: 250 });
  assert.deepEqual([plate.calories, plate.protein, plate.grams, plate.servings, plate.per100.calories], [305, 28.5, 250, null, 122]);
  assert.equal(recipePortion({ ...curry, cooked: null }, [], { servings: 1, grams: 250 }).calories, 305, 'no weight known: servings');
  assert.equal(recipePortion(curry, [{ name: ' chicken ', per100: per(200, 20) }], { servings: 1 }).calories, 430, 'the food as it is now');
  assert.deepEqual(withoutValues(curry, []), ['Salt']);
  assert.deepEqual(recipeTotals({ items: [] }, []), per(null));
  assert.deepEqual(normalize({ foods: [] }).recipes, [], 'older data has no recipes');
});

test('a recipe can be said', () => {
  const store = createStore();
  store.add('recipes', curry);
  const say = text => readSpoken(text, store.state, new Date('2026-12-26T13:00'))[0];
  assert.deepEqual([say('I had chicken curry').calories, say('I ate two servings of chicken curry').calories, say('I had a bowl of chicken curry').servings, say('I ate 250 g of chicken curry').grams], [305, 610, 1, 250]);
  assert.equal(say('I ate chicken curry with 700 calories').calories, 700);
  assert.equal(say('I ate a bowl of soup').name, 'Bowl of soup');
  saveSpoken(store, [say('I had chicken curry')]);
  assert.deepEqual([store.state.meals[0].name, store.state.meals[0].servings, store.state.meals[0].calories], ['Chicken curry', 1, 305]);
});

const ex = (name, sets, reps, weight = 0, more = {}) => ({ name, sets, reps, weight, ...more });
const workouts = [
  { date: '2026-12-22', exercises: [ex('Squats', 1, 5, 105, { muscles: ['quads', 'glutes'] }), ex('Squat', 3, 5, 100), ex('Push-up', 3, 15), ex('Heavy bag', 4, 3, 0, { rounds: true }), ex('Deadlift', 1, 5, 100)] },
  { date: '2026-12-01', exercises: [ex('squat ', 3, 5, 97.5), ex('Push-ups', 3, 12), ex('Heavy bag', 3, 3, 0, { rounds: true }), ex('Pull-up', 3, 8)] },
  { date: '2026-12-10', exercises: [ex('Squat', 0, 5, 200), ex('Pull-up', 3, 5, 10), ex('', 3, 5, 10)] },
];
test('progress follows an exercise, however its name is written', () => {
  const all = histories(workouts);
  const squat = all.get('squat');
  assert.deepEqual(squat.points.map(p => [p.date, p.weight, p.volume, p.groups.length]), [['2026-12-01', 97.5, 1462.5, 1], ['2026-12-22', 105, 2025, 2]]);
  const t = trend(pointsOf(squat, 'weight'));
  assert.deepEqual([t.first.value, t.best.value, t.change], [97.5, 105, 7.5]);
  assert.deepEqual([all.get('push up').kind, all.get('heavy bag').kind, all.get('pull up').kind], ['reps', 'rounds', 'weight']);
  assert.equal(pointsOf(all.get('heavy bag'), 'total').at(-1).value, 12, 'minutes');
  assert.deepEqual(progressList(workouts).map(h => h.name).sort(), ['Heavy bag', 'Push-up', 'Squat'], 'one weighted day is no line yet');
  assert.equal(trend([]), null);
  assert.deepEqual(newBests(workouts, '2026-12-21', '2026-12-27').map(b => [b.name, b.before, b.value]), [['Squat', 114, 123], ['Push-up', 12, 15]], 'the first deadlift is no record');
});

test('health week: averages only what was logged, and leaves today open', () => {
  const store = createStore();
  store.setSettings({ sleepTarget: 8, calorieTarget: 2000, proteinTarget: 100, waterTarget: 2000 });
  const today = '2026-12-24'; // Thursday
  store.add('meals', { date: '2026-12-21', calories: 1900, protein: 110 });
  store.add('meals', { date: '2026-12-22', calories: 2500, protein: null });
  store.add('meals', { date: today, calories: 300, protein: 10 });
  store.add('waters', { date: '2026-12-22', drinks: [1000, 1000] });
  store.add('sleeps', { date: today, hours: 8.5 });
  store.add('sleeps', { date: '2026-12-22', hours: 6.5 });
  store.add('weights', { date: '2026-12-10', weight: 80.4 });
  store.add('weights', { date: '2026-12-23', weight: 79.9 });
  workouts.forEach(w => store.add('workouts', { ...w, duration: 40 }));
  const w = healthWeek(store.state, '2026-12-21', today);
  assert.deepEqual([w.calories.mean, w.calories.hit, w.calories.days], [2200, 1, 2]);
  assert.deepEqual([w.protein.mean, w.protein.hit, w.protein.days], [110, 1, 1]);
  assert.deepEqual([w.sleep.mean, w.sleep.hit, w.water.hit], [7.5, 1, 1]);
  assert.deepEqual([w.workouts, w.minutes, w.weight.change, w.weight.since], [1, 40, -0.5, '2026-12-10']);
  assert.deepEqual([w.days[3].calories, w.days[4].ahead], [300, true]);
  assert.ok(w.trained.some(t => t.muscle === 'quads') && w.untrained.includes('biceps'));
  assert.equal(w.bests.length, 2);
  assert.equal(hasHealth(w), true);
  assert.equal(hasHealth(healthWeek(store.state, '2026-11-02', today)), false);
  store.setSettings({ waterTarget: 0 });
  assert.equal(healthWeek(store.state, '2026-12-21', today).water.hit, null, 'no goal, no score');
});
