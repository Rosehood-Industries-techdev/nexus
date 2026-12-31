import { musclesOf } from './exercises.js';
import { fmtExact } from '../util.js';

// With `rounds` (boxing), a set is a round and its `reps` are minutes. `round`: { x, i, until, length } is the one being timed.
// Workout plans and the workout that is going on now.
// `state.training`: { planId, name, startedAt, rest, restUntil, exercises: [{ name, muscle, muscles, rounds, last, sets: [{ weight, reps, done }] }] }
const n = v => Number(v) || 0;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
export const DEFAULT_REST = 90; // seconds

/** The sets of an exercise in the latest workout that had it, or null. */
export function lastTime(workouts, name, rounds = false) {
  const fits = e => same(e.name, name) && !!e.rounds === !!rounds;
  const latest = workouts.filter(w => (w.exercises || []).some(fits))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  return latest ? { date: latest.date, groups: latest.exercises.filter(fits).map(({ sets, reps, weight }) => ({ sets: n(sets), reps: n(reps), weight: n(weight) })) } : null;
}
export const describeGroups = (groups, unit, rounds = false) => groups.map(g => rounds ? `${g.sets} × ${fmtExact(g.reps)} min` : `${g.sets} × ${g.reps}${g.weight ? ` at ${fmtExact(g.weight)} ${unit}` : ''}`).join(', ');

/** Starts a plan with what was lifted last time filled in, or the plan's own numbers. */
export function startTraining(plan, workouts, now = Date.now()) {
  return {
    planId: plan.id || null, name: plan.name, startedAt: now, rest: plan.rest ?? DEFAULT_REST, restUntil: null,
    exercises: (plan.exercises || []).map(e => {
      const last = lastTime(workouts, e.name, e.rounds);
      const before = (last?.groups || []).flatMap(g => Array.from({ length: g.sets }, () => ({ weight: g.weight, reps: g.reps })));
      return { name: e.name, muscle: e.muscle, muscles: musclesOf(e), ...(e.rounds && { rounds: true }), last,
        sets: Array.from({ length: Math.max(1, n(e.sets)) }, (_, i) => ({ ...(before[i] || before.at(-1) || { weight: n(e.weight), reps: n(e.reps) }), done: false })) };
    }),
  };
}

const change = (training, exercise, fn) => ({ ...training, exercises: training.exercises.map((e, i) => (i === exercise ? { ...e, sets: fn(e.sets) } : e)) });
/** Changes a number. The sets after it that are not done yet and had the same number follow along. */
export const setNumber = (training, exercise, set, key, value) => change(training, exercise, sets => {
  const old = sets[set][key];
  return sets.map((s, i) => (i === set || (i > set && !s.done && s[key] === old) ? { ...s, [key]: Math.max(0, n(value)) } : s));
});
/** Ticks a set off and starts the rest, unless it was the last one. */
export function tickSet(training, exercise, set, now = Date.now()) {
  const next = change(training, exercise, sets => sets.map((s, i) => (i === set ? { ...s, done: !s.done } : s)));
  const on = next.exercises[exercise].sets[set].done;
  const timed = training.round && !(training.round.x === exercise && training.round.i === set) ? training.round : null;
  if (timed) return next; // another round is still going: no rest yet
  return { ...next, round: null, restUntil: on && next.rest && setsLeft(next) ? now + next.rest * 1000 : null };
}
/** Starts timing a round. */
export function startRound(training, x, i, now = Date.now()) {
  const length = Math.round(n(training.exercises[x].sets[i].reps) * 60);
  return length ? { ...training, round: { x, i, until: now + length * 1000, length }, restUntil: null, restedAt: null } : training;
}
/** The time is up: ticks the round off, and the rest starts from that moment. */
export function endRound(training) {
  const { x, i, until } = training.round;
  const open = { ...training, round: null };
  const set = training.exercises[x]?.sets[i];
  return !set || set.done ? open : tickSet(open, x, i, until);
}
export const addSet = (training, exercise) => change(training, exercise, sets => [...sets, { ...sets.at(-1), done: false }]);
export const dropSet = (training, exercise) => change(training, exercise, sets => (sets.length > 1 && !sets.at(-1).done ? sets.slice(0, -1) : sets));
export const setsDone = training => training.exercises.reduce((t, e) => t + e.sets.filter(s => s.done).length, 0);
export const setsLeft = training => training.exercises.reduce((t, e) => t + e.sets.filter(s => !s.done).length, 0);

/** The finished workout: only the sets that were ticked, with equal ones after each other put together. */
export function toWorkout(training, date, now = Date.now()) {
  const exercises = training.exercises.flatMap(e => {
    const groups = [];
    for (const s of e.sets.filter(x => x.done)) {
      const last = groups.at(-1);
      if (last && last.reps === n(s.reps) && last.weight === n(s.weight)) last.sets += 1;
      else groups.push({ name: e.name, muscle: e.muscle, muscles: musclesOf(e), ...(e.rounds && { rounds: true }), sets: 1, reps: n(s.reps), weight: n(s.weight) });
    }
    return groups;
  });
  const minutes = Math.round((now - training.startedAt) / 60000);
  // Left open overnight? Then the time says nothing about the workout.
  return { name: training.name, date, duration: minutes >= 1 && minutes <= 300 ? minutes : null, feeling: '', notes: '', exercises };
}
/** A plan out of a workout: one line per exercise, with all its sets. */
export function planFrom(workout) {
  const lines = [];
  for (const e of workout.exercises || []) {
    const known = lines.find(l => same(l.name, e.name));
    if (known) known.sets += n(e.sets);
    else lines.push({ name: e.name, muscle: e.muscle, muscles: musclesOf(e), ...(e.rounds && { rounds: true }), sets: n(e.sets), reps: n(e.reps), weight: n(e.weight) });
  }
  return { name: workout.name, rest: DEFAULT_REST, exercises: lines };
}
