// One week of health: sleep, training, food, water and weight, with only what was really logged.
import { addDays, sum } from '../util.js';
import { MUSCLES, mealTotals, muscleLoad, workoutSets } from './fitness.js';
import { newBests } from './progress.js';
import { waterOn } from './water.js';

const mean = list => (list.length ? sum(list) / list.length : null);
const filled = v => v !== null && v !== undefined && v !== '';
const WEIGHT_BACK = 35; // days; an older weigh-in says little about this week

function healthDay(state, date) {
  const meals = state.meals.filter(m => m.date === date);
  const totals = mealTotals(meals);
  const workouts = state.workouts.filter(w => w.date === date);
  const sleep = state.sleeps.find(s => s.date === date);
  return {
    date, sleep: sleep ? Number(sleep.hours) : null,
    workouts: workouts.length, sets: sum(workouts, workoutSets), minutes: sum(workouts, w => Number(w.duration) || 0),
    calories: meals.some(m => filled(m.calories)) ? totals.calories : null,
    protein: meals.some(m => filled(m.protein)) ? totals.protein : null,
    water: waterOn(state.waters, date) || null,
  };
}

/** The week from Monday `start`. Food and water of today are shown, but not averaged: the day is not over. */
export function healthWeek(state, start, today) {
  const end = addDays(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map(date => (date <= today ? healthDay(state, date) : { date, ahead: true }));
  const past = days.filter(d => !d.ahead);
  const over = past.filter(d => d.date < today);
  const { sleepTarget, calorieTarget, proteinTarget, waterTarget } = state.settings;
  const known = (list, key, target, reached = v => v >= target) => {
    const values = list.map(d => d[key]).filter(v => v !== null);
    return { mean: mean(values), days: values.length, target: target || 0, hit: target ? values.filter(reached).length : null };
  };
  const weights = [...state.weights].filter(w => w.date <= end && w.date <= today && Number(w.weight)).sort((a, b) => a.date.localeCompare(b.date));
  const latest = weights.filter(w => w.date >= start).at(-1) || null;
  const earlier = latest && weights.filter(w => w.date < start && w.date >= addDays(start, -WEIGHT_BACK)).at(-1);
  const load = muscleLoad(state.workouts, 7, end);
  const muscles = Object.keys(MUSCLES).filter(m => m !== 'cardio');
  return {
    days,
    sleep: known(past, 'sleep', sleepTarget),
    calories: known(over, 'calories', calorieTarget, v => Math.abs(v - calorieTarget) <= calorieTarget * 0.1),
    protein: known(over, 'protein', proteinTarget),
    water: known(over, 'water', waterTarget),
    workouts: sum(past, d => d.workouts), sets: sum(past, d => d.sets), minutes: sum(past, d => d.minutes),
    weight: latest ? { value: Number(latest.weight), date: latest.date, change: earlier ? Math.round((latest.weight - earlier.weight) * 10) / 10 : null, since: earlier?.date || null } : null,
    trained: muscles.filter(m => load[m].sets).sort((a, b) => load[b].sets - load[a].sets).map(m => ({ muscle: m, sets: load[m].sets })),
    untrained: muscles.filter(m => !load[m].sets),
    bests: newBests(state.workouts, start, end),
  };
}
export const hasHealth = w => !!w.weight || w.days.some(d => !d.ahead && (d.sleep !== null || d.workouts || d.calories !== null || d.protein !== null || d.water !== null));
