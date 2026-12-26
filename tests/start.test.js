import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalize } from '../js/store.js';
import { addWater, fmtWater, undoWater, waterOn, waterWeek } from '../js/logic/water.js';
import { ALL_PLANS, PLAN_GROUPS, planAmount, planToKeep } from '../js/logic/plan-ideas.js';
import { HABIT_IDEAS, TASK_IDEAS, habitFrom, hardHabit, tasksForNow } from '../js/logic/ideas.js';
import { inRounds, musclesFor } from '../js/logic/exercises.js';
import { MUSCLES, workoutVolume } from '../js/logic/fitness.js';
import { describeGroups, endRound, lastTime, planFrom, startRound, startTraining, tickSet, toWorkout } from '../js/logic/training.js';
import { currentReminderIds, upcomingReminders } from '../js/logic/reminders.js';
import { currentStreak, daysFree } from '../js/logic/habits.js';
import { addDays } from '../js/util.js';

const T = '2026-12-26';

test('water adds up per day, and the last drink can be taken off', () => {
  const store = createStore();
  addWater(store, T, '250');
  addWater(store, T, 500);
  addWater(store, '2026-12-25', 330);
  addWater(store, T, -5);
  addWater(store, T, 'x');
  assert.equal(waterOn(store.state.waters, T), 750);
  assert.equal(store.state.waters.length, 2);
  assert.deepEqual(waterWeek(store.state.waters, T).slice(-2).map(d => d.ml), [330, 750]);
  undoWater(store, T);
  assert.equal(waterOn(store.state.waters, T), 250);
  undoWater(store, T);
  undoWater(store, T);
  assert.equal(store.state.waters.length, 1);
  addWater(store, T, 25000);
  assert.equal(waterOn(store.state.waters, T), 5000, 'a typing mistake is limited');
  assert.deepEqual([fmtWater(0), fmtWater(750), fmtWater(1000), fmtWater(1250)], ['0 ml', '750 ml', '1 L', '1.25 L']);
  assert.deepEqual(normalize({ habits: [] }).waters, [], 'older data has no water yet');
});

test('boxing has muscles and goes in rounds, other exercises do not', () => {
  for (const name of ['Jab', 'Cross', 'Jab-cross', 'Lead hook', 'Uppercuts', 'Heavy bag', 'Heavy bag work', 'Punching bag', 'Shadowboxing', 'Shadow boxing', 'Sparring', 'Focus mitts', 'Pad work', 'Speed bag', 'Slips and rolls', 'Bob and weave', 'Boxing', 'Boxing footwork', 'Kickboxing', 'Skipping rope', 'Jump rope', 'Body shots']) assert.ok(inRounds(name) && musclesFor(name).length, name);
  for (const name of ['Box jump', 'Box squat', 'Cable crossover', 'Cross-body hammer curl', 'Cross trainer', 'Hook grip deadlift', 'Dumbbell punches', 'Bench press', 'Heavy bag carry', 'Squat', 'Jumping jacks', '']) assert.ok(!inRounds(name), name);
  assert.deepEqual(musclesFor('Hook grip deadlift'), ['lowerBack', 'glutes', 'hamstrings']);
  assert.deepEqual(musclesFor('Cable crossover'), ['chest']);
  assert.deepEqual(musclesFor('Cross-body hammer curl'), ['biceps', 'forearms']);
});

test('a round is timed, ticked off, and followed by the rest', () => {
  const at = Date.parse('2026-12-26T10:00:00');
  const bag = { name: 'Heavy bag', muscles: ['shoulders'], muscle: 'shoulders', rounds: true, sets: 2, reps: 3, weight: 0 };
  let t = startTraining({ name: 'Box', rest: 60, exercises: [bag] }, [{ date: T, exercises: [{ name: 'Heavy bag', sets: 3, reps: 12, weight: 20 }] }], at);
  assert.equal(t.exercises[0].last, null, 'sets of reps from before are not minutes');
  t = startRound(t, 0, 0, at);
  assert.equal(t.round.until, at + 180000);
  const state = { ...normalize({}), training: t };
  assert.deepEqual(upcomingReminders(state, new Date(at)).map(r => [r.title, +r.at - at]), [['Time is up', 180000], ['Rest is over', 240000]]);
  const roundId = upcomingReminders(state, new Date(at))[0].id;
  t = endRound(t);
  assert.deepEqual([t.round, t.exercises[0].sets[0].done, t.restUntil], [null, true, at + 240000]);
  assert.ok(currentReminderIds({ ...state, training: { ...t, roundedAt: at + 180000 } }, new Date(at + 181000)).has(roundId));
  t = startRound(t, 0, 1, at + 240000);
  assert.equal(t.restUntil, null);
  assert.equal(tickSet(t, 0, 1).round, null, 'ticking it by hand stops the clock');
  assert.ok(tickSet(t, 0, 0).round, 'another set does not');
  t = endRound(t);
  assert.equal(t.restUntil, null, 'no rest after the last');
  const done = toWorkout(t, T);
  assert.deepEqual([done.exercises.length, done.exercises[0].sets, done.exercises[0].reps, done.exercises[0].rounds, workoutVolume(done)], [1, 2, 3, true, 0]);
  assert.equal(planFrom(done).exercises[0].rounds, true);
  const last = lastTime([done], 'heavy bag', true);
  assert.equal(describeGroups(last.groups, 'kg', true), '2 × 3 min');
  const none = startTraining({ name: 'Box', exercises: [{ ...bag, reps: 0 }] }, [], at);
  assert.equal(startRound(none, 0, 0, at), none, 'no minutes, no clock');
});

test('every ready-made plan can be added and started', () => {
  assert.equal(new Set(ALL_PLANS.map(p => p.name)).size, ALL_PLANS.length);
  assert.equal(new Set(PLAN_GROUPS.map(g => g.id)).size, PLAN_GROUPS.length);
  for (const p of ALL_PLANS) for (const e of p.exercises) {
    assert.ok(e.sets > 0 && e.reps > 0, e.name);
    assert.ok(/stretch/.test(e.name) || (e.muscles.length && e.muscles.every(m => MUSCLES[m])), `${p.name}: ${e.name}`);
    if (inRounds(e.name)) assert.ok(e.rounds, `${p.name}: ${e.name} goes by time`);
  }
  const kept = planToKeep(ALL_PLANS[0]);
  kept.exercises[0].muscles.push('x');
  assert.ok(!ALL_PLANS[0].exercises[0].muscles.includes('x'));
  assert.ok(startTraining(kept, []).exercises.length);
  assert.deepEqual([{ sets: 3, reps: 10 }, { sets: 2, reps: 0.33, rounds: true }, { sets: 1, reps: 20, rounds: true }].map(planAmount), ['3 × 10', '2 × 20 s', '1 × 20 min']);
});

test('ideas are ready to use, and tasks already there are left out', () => {
  const names = HABIT_IDEAS.flatMap(g => g.items.map(i => i.name));
  assert.equal(new Set(names).size, names.length);
  for (const idea of HABIT_IDEAS.flatMap(g => g.items)) {
    const habit = habitFrom(idea, T);
    assert.equal(currentStreak(habit, T), 0);
    if (habit.frequency === 'quit') assert.equal(daysFree(habit, addDays(T, 2)), 2);
  }
  const first = tasksForNow([], T);
  assert.equal(first.length, 3);
  assert.deepEqual(tasksForNow([], T), first, 'the same all day');
  assert.notDeepEqual(tasksForNow([], T, 1), first);
  assert.ok(!tasksForNow([{ title: first[0], status: 'todo' }], T).includes(first[0]));
  assert.ok(!tasksForNow([{ title: first[0], status: 'done', completedAt: `${T}T08:00:00` }], T).includes(first[0]));
  assert.deepEqual(tasksForNow(TASK_IDEAS.flatMap(g => g.items).map(title => ({ title, status: 'todo' })), T), []);
});

test('a habit that is hard to keep up gets one gentle hint', () => {
  const habit = { id: 'h', name: 'Run', frequency: 'daily', createdAt: `${addDays(T, -20)}T09:00:00`, completions: [addDays(T, -3)] };
  assert.equal(hardHabit([habit], T)?.id, 'h');
  assert.equal(hardHabit([{ ...habit, createdAt: `${addDays(T, -5)}T09:00:00` }], T), null, 'too new');
  assert.equal(hardHabit([{ ...habit, hintedAt: addDays(T, -5) }], T), null, 'mentioned lately');
  assert.equal(hardHabit([{ ...habit, rests: [T] }], T), null, 'on a day off');
  assert.equal(hardHabit([{ ...habit, completions: Array.from({ length: 14 }, (_, i) => addDays(T, -i)) }], T), null, 'going well');
});
