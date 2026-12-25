// The week at a glance, and what tends to go together. Money is left out on purpose: this page is about the person.
import { addDays, dateKey, sum, weekStart } from '../util.js';
import { isDone, isQuit, isRest } from './habits.js';
import { hasText } from './journal.js';
import { workoutSets } from './fitness.js';
import { doneOn } from './tasks.js';

const mean = list => (list.length ? sum(list) / list.length : null);
/** The first day a habit counts from: when it was made, or the first day it was ticked if that was earlier. */
const habitStart = h => [h.createdAt ? dateKey(new Date(h.createdAt)) : null, ...(h.completions || [])].filter(Boolean).sort()[0] || '9999';

/** Everything known about one day; null where nothing was logged. */
export function dayFacts(state, date) {
  const entry = state.notes.find(n => n.journalDate === date);
  const sleep = state.sleeps.find(s => s.date === date);
  const habits = state.habits.filter(h => h.frequency !== 'weekly' && !isQuit(h) && habitStart(h) <= date && (isDone(h, date) || !isRest(h, date)));
  const workouts = state.workouts.filter(w => w.date === date);
  return {
    date, mood: entry?.mood || null, wrote: hasText(entry), sleep: sleep ? Number(sleep.hours) : null, rested: sleep?.rested || null,
    habitsDue: habits.length, habitsDone: habits.filter(h => isDone(h, date)).length,
    workouts: workouts.length, sets: sum(workouts, workoutSets),
    focus: sum(state.sessions.filter(s => s.date === date), s => s.minutes),
    tasks: state.tasks.filter(t => doneOn(t, date)).length,
  };
}

/** One week from Monday, up to today. */
export function weekReview(state, start, today) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map(date => (date <= today ? dayFacts(state, date) : { date, ahead: true }));
  const past = days.filter(d => !d.ahead);
  // Today is not over, so what is still open does not count against it.
  const habitDays = past.filter(d => d.date < today || d.habitsDone);
  const due = sum(habitDays, d => d.habitsDue);
  const has = key => past.map(d => d[key]).filter(v => v !== null);
  return {
    days, mood: mean(has('mood')), sleep: mean(has('sleep')), nights: has('sleep').length, moods: has('mood').length,
    habits: due ? sum(habitDays, d => d.habitsDone) / due : null, habitsDone: sum(past, d => d.habitsDone),
    workouts: sum(past, d => d.workouts), sets: sum(past, d => d.sets), focus: sum(past, d => d.focus), tasks: sum(past, d => d.tasks), wrote: past.filter(d => d.wrote).length,
  };
}
export const hasAnything = r => r.moods + r.nights + r.workouts + r.focus + r.tasks + r.wrote + r.habitsDone > 0;

/* ---------- What goes together ---------- */
const MIN_DAYS = 7; // on each side
const MIN_T = 2.5;  // how clear a difference must be; lower would show many that are only chance

/** The difference between two groups if it is clear enough to mention, or null. */
export function clearDifference(a, b) {
  if (a.length < MIN_DAYS || b.length < MIN_DAYS) return null;
  const spread = list => { const m = mean(list); return sum(list, v => (v - m) ** 2) / (list.length - 1) / list.length; };
  const [ma, mb] = [mean(a), mean(b)];
  const error = Math.sqrt(spread(a) + spread(b));
  if (ma === mb || (error > 0 && Math.abs(ma - mb) / error < MIN_T)) return null;
  return { a: ma, b: mb };
}

/**
 * Pairs of things over the last 90 days that clearly differ: [{ id, a, b, split, days }].
 * `a` is the average on days with the thing, `b` on days without it.
 */
export function patterns(state, today) {
  const days = Array.from({ length: 90 }, (_, i) => dayFacts(state, addDays(today, -i)));
  const nights = days.map(d => d.sleep).filter(v => v !== null).sort((x, y) => x - y);
  const split = nights.length ? Math.round(nights[Math.floor(nights.length / 2)] * 2) / 2 : 0; // the usual night, to the half hour
  const nextSleep = new Map(days.map(d => [addDays(d.date, -1), d.sleep]));
  const any = key => days.some(d => d[key]);
  const checks = [
    ['sleep-mood', days.filter(d => d.sleep !== null), d => d.sleep >= split, d => d.mood],
    ['workout-mood', any('workouts') ? days : [], d => d.workouts > 0, d => d.mood],
    ['habits-mood', days.filter(d => d.habitsDue), d => d.habitsDone / d.habitsDue >= 0.5, d => d.mood],
    ['focus-mood', any('focus') ? days : [], d => d.focus >= 25, d => d.mood],
    ['workout-sleep', any('workouts') ? days : [], d => d.workouts > 0, d => nextSleep.get(d.date) ?? null],
    ['sleep-focus', any('focus') ? days.filter(d => d.sleep !== null && d.date < today) : [], d => d.sleep >= split, d => d.focus],
  ];
  return checks.flatMap(([id, list, test, value]) => {
    const known = list.filter(d => value(d) !== null);
    const found = clearDifference(known.filter(test).map(value), known.filter(d => !test(d)).map(value));
    return found ? [{ id, ...found, split, days: known.length }] : [];
  });
}

/** The week worth looking back on now, as its Monday: this one from Sunday 17:00, the last one on Monday and Tuesday. Null on other days. */
export function reviewWeek(now = new Date()) {
  const today = dateKey(now);
  const day = now.getDay();
  if (day === 0 && now.getHours() >= 17) return weekStart(today);
  return day === 1 || day === 2 ? addDays(weekStart(today), -7) : null;
}
export function reviewNudge(state, now = new Date()) {
  const week = reviewWeek(now);
  return week && state.settings.reviewSeen !== week && hasAnything(weekReview(state, week, dateKey(now))) ? week : null;
}
