import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISE_NAMES, exerciseName, musclesFor, musclesOf, ownChoices } from '../js/logic/exercises.js';
import { MUSCLES, bestLifts, muscleLoad } from '../js/logic/fitness.js';
import { planFrom, startTraining, tickSet, toWorkout } from '../js/logic/training.js';

test('an exercise knows its muscles, however it is written', () => {
  const is = (name, ...muscles) => assert.deepEqual(musclesFor(name), muscles, name);
  is('Barbell Squat', 'quads', 'glutes');
  is('SMITH-MACHINE SQUATS', 'quads', 'glutes');
  is('Push ups', 'chest');
  is('Close-Grip Bench Press', 'triceps', 'chest');
  is('Leg press calf raise', 'calves');
  is('Lying leg curls', 'hamstrings');
  is('Dumbbell incline row', 'lats', 'traps');
  is('Incline treadmill walk', 'cardio');
  is('Bicycle crunch', 'obliques', 'abs');
  is('Cable triceps kickback', 'triceps');
  is('Cable glute kickback', 'glutes');
  is('Side lying leg raise', 'glutes');
  is('Seated chest press', 'chest');
  is('Seated dumbbell press', 'shoulders');
  is('Something else');
  is('');
  for (const name of EXERCISE_NAMES) assert.ok(musclesFor(name).length && musclesFor(name).every(m => MUSCLES[m]), name);
});

test('the name comes out of a pasted link', () => {
  const link = 'https://musclewiki.com/exercise/barbell-squat';
  for (const text of [`[Barbell Squat](${link})`, link, `${link}/?model=m`, `Barbell Squat: ${link}`]) assert.equal(exerciseName(text), 'Barbell Squat');
  assert.equal(exerciseName(' Bench press '), 'Bench press');
  assert.equal(exerciseName('https://%%%'), 'https://%%%');
});

test('every muscle counts, in old workouts too, and stays with the exercise', () => {
  const T = '2026-12-26';
  const old = { name: 'Squat', muscle: 'quads', sets: 3, reps: 5, weight: 100 };
  assert.deepEqual(musclesOf(old), ['quads', 'glutes']);
  assert.deepEqual(musclesOf({ name: 'Squat', muscle: 'calves' }), ['calves'], 'a choice that differs is kept');
  assert.deepEqual(musclesOf({ name: 'Squat', muscle: 'quads', muscles: ['quads'] }), ['quads'], 'glutes were taken off');
  const load = muscleLoad([{ date: T, exercises: [old] }], 7, T);
  assert.deepEqual([load.quads.sets, load.glutes.sets, load.chest.sets], [3, 3, 0]);
  assert.deepEqual(bestLifts([{ date: T, exercises: [old] }])[0].muscles, ['quads', 'glutes']);
  const mine = { ...old, muscles: ['quads', 'hamstrings'] };
  const done = toWorkout(tickSet(startTraining(planFrom({ name: 'Legs', exercises: [mine] }), []), 0, 0), T);
  assert.deepEqual(done.exercises[0].muscles, ['quads', 'hamstrings']);
  const own = ownChoices([{ createdAt: '2026-12-01', exercises: [mine] }, { createdAt: '2026-12-05', exercises: [{ name: 'squat ', muscles: ['glutes'] }, old] }]);
  assert.deepEqual(own.get('squat'), ['glutes'], 'the newest choice');
});
