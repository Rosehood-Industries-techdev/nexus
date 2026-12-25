// Training rules: volume, muscle load for the body map, and personal bests found in workouts.
import { addDays, todayKey } from '../util.js';

export const MUSCLES = {
  chest: 'Chest', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', traps: 'Traps', lats: 'Lats', lowerBack: 'Lower back',
  glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves', cardio: 'Cardio',
};

/** Common exercises and the muscle they mainly train, used to prefill the workout form. */
export const EXERCISES = {
  'Bench press': 'chest', 'Incline dumbbell press': 'chest', 'Push-up': 'chest', 'Chest fly': 'chest',
  'Overhead press': 'shoulders', 'Lateral raise': 'shoulders', 'Face pull': 'shoulders',
  'Barbell curl': 'biceps', 'Hammer curl': 'biceps', 'Triceps pushdown': 'triceps', 'Dips': 'triceps', 'Skull crusher': 'triceps',
  'Wrist curl': 'forearms', 'Plank': 'abs', 'Crunch': 'abs', 'Hanging leg raise': 'abs', 'Russian twist': 'obliques',
  'Shrug': 'traps', 'Pull-up': 'lats', 'Lat pulldown': 'lats', 'Barbell row': 'lats', 'Seated row': 'lats',
  'Deadlift': 'lowerBack', 'Back extension': 'lowerBack', 'Hip thrust': 'glutes', 'Squat': 'quads', 'Leg press': 'quads',
  'Lunge': 'quads', 'Leg extension': 'quads', 'Romanian deadlift': 'hamstrings', 'Leg curl': 'hamstrings',
  'Calf raise': 'calves', 'Running': 'cardio', 'Cycling': 'cardio', 'Rowing': 'cardio',
};

const n = v => Number(v) || 0;

const LB_PER_KG = 2.2046226218;

/** Converts a weight, keeping two decimals. Snaps to one decimal when that close, so kg → lb → kg gives back the same number. */
export function convertWeight(value, from, to) {
  if (from === to || value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return value;
  const exact = Number(value) * (to === 'lb' ? LB_PER_KG : 1 / LB_PER_KG);
  const tenth = Math.round(exact * 10) / 10;
  // The two tolerances are the same real weight, so rounding one way is always undone on the way back.
  return Math.abs(exact - tenth) <= (to === 'lb' ? 0.01345 : 0.0061) ? tenth : Math.round(exact * 100) / 100;
}

/** The workouts, plans and weigh-ins of `state`, converted from one unit to the other. */
const convertAll = (items, from, to) => (items || []).map(x => ({ ...x, weight: convertWeight(x.weight, from, to) }));
const convertLists = (items, from, to) => (items || []).map(w => ({ ...w, exercises: convertAll(w.exercises, from, to) }));
export const convertWeights = (state, from, to) => ({
  workouts: convertLists(state.workouts, from, to),
  plans: convertLists(state.plans, from, to),
  training: state.training && { ...state.training, exercises: state.training.exercises.map(e => ({ ...e, sets: convertAll(e.sets, from, to), last: e.last && { ...e.last, groups: convertAll(e.last.groups, from, to) } })) },
  weights: state.weights.map(w => ({ ...w, weight: convertWeight(w.weight, from, to) })),
});

export const exerciseVolume = ex => n(ex.sets) * n(ex.reps) * n(ex.weight);
export const workoutVolume = workout => (workout.exercises || []).reduce((total, ex) => total + exerciseVolume(ex), 0);
export const workoutSets = workout => (workout.exercises || []).reduce((total, ex) => total + n(ex.sets), 0);

/** Epley estimate of a one-rep max. */
export const estimate1RM = (weight, reps) => (n(reps) <= 1 ? n(weight) : Math.round(n(weight) * (1 + n(reps) / 30)));

/** Sets per muscle over the last `days` days, with a 0–5 intensity level for the body map. */
export function muscleLoad(workouts, days = 7, today = todayKey()) {
  const from = addDays(today, -(days - 1));
  const sets = Object.fromEntries(Object.keys(MUSCLES).map(m => [m, 0]));
  for (const w of workouts) {
    if (!w.date || w.date < from || w.date > today) continue;
    for (const ex of w.exercises || []) if (ex.muscle in sets) sets[ex.muscle] += n(ex.sets);
  }
  // About 10–20 weekly sets per muscle is a typical productive range; scale to the period.
  const full = 16 * (days / 7);
  return Object.fromEntries(Object.entries(sets).map(([m, s]) => [m, { sets: s, level: s === 0 ? 0 : Math.min(5, Math.ceil((s / full) * 5)) }]));
}

/** Best lift per exercise found in logged workouts, by estimated one-rep max. */
export function bestLifts(workouts) {
  const best = {};
  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      if (!ex.name || n(ex.weight) <= 0) continue;
      const e1rm = estimate1RM(ex.weight, ex.reps);
      const key = ex.name.trim().toLowerCase();
      if (!best[key] || e1rm > best[key].e1rm) best[key] = { name: ex.name.trim(), weight: n(ex.weight), reps: n(ex.reps), e1rm, date: w.date, muscle: ex.muscle };
    }
  }
  return Object.values(best).sort((a, b) => b.e1rm - a.e1rm);
}

export const mealTotals = meals => meals.reduce(
  (t, m) => ({ calories: t.calories + n(m.calories), protein: t.protein + n(m.protein), carbs: t.carbs + n(m.carbs), fat: t.fat + n(m.fat) }),
  { calories: 0, protein: 0, carbs: 0, fat: 0 },
);
