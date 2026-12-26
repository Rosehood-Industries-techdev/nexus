// How an exercise develops over time, from the logged workouts.
import { estimate1RM } from './fitness.js';
import { exerciseKey } from './exercises.js';

const n = v => Number(v) || 0;

/** What can be drawn for each kind of exercise; the first is shown first. */
export const METRICS = {
  weight: { weight: 'Heaviest', e1rm: 'Est. max', volume: 'Volume' },
  reps: { reps: 'Best set', total: 'All reps' },
  rounds: { total: 'Minutes' },
};

/**
 * Every exercise with one point a day: Map of key → { key, name, kind, points }.
 * A point is { date, weight, e1rm, volume, reps, total, groups: [{ sets, reps, weight }] }.
 */
export function histories(workouts) {
  const all = new Map();
  for (const w of [...workouts].filter(w => w.date).sort((a, b) => a.date.localeCompare(b.date))) {
    for (const ex of w.exercises || []) {
      const key = exerciseKey(ex.name);
      const [sets, reps, weight] = [n(ex.sets), n(ex.reps), n(ex.weight)];
      if (!key || !sets || !reps) continue;
      if (!all.has(key)) all.set(key, { key, points: [] });
      const h = all.get(key);
      h.name = ex.name.trim();
      h.rounds = !!ex.rounds;
      let p = h.points.at(-1);
      if (p?.date !== w.date) h.points.push(p = { date: w.date, weight: 0, e1rm: 0, volume: 0, reps: 0, total: 0, groups: [] });
      p.groups.push({ sets, reps, weight });
      p.weight = Math.max(p.weight, weight);
      p.e1rm = Math.max(p.e1rm, weight ? estimate1RM(weight, reps) : 0);
      p.volume += sets * reps * weight;
      p.reps = Math.max(p.reps, reps);
      p.total += sets * reps;
    }
  }
  for (const h of all.values()) h.kind = h.rounds ? 'rounds' : h.points.some(p => p.weight) ? 'weight' : 'reps';
  return all;
}

/** The points of one metric from a day on. A day without weight says nothing about the weight. */
export const pointsOf = (h, metric, from = '') => h.points.filter(p => p.date >= from && p[metric] > 0).map(p => ({ date: p.date, value: p[metric] }));

/** First, latest and best value, or null without points. */
export function trend(points) {
  if (!points.length) return null;
  const best = points.reduce((a, b) => (b.value > a.value ? b : a));
  return { first: points[0], last: points.at(-1), best, change: Math.round((points.at(-1).value - points[0].value) * 100) / 100 };
}

/** Exercises done on two days or more, the latest first. */
export const progressList = workouts => [...histories(workouts).values()]
  .filter(h => pointsOf(h, Object.keys(METRICS[h.kind])[0]).length > 1)
  .sort((a, b) => b.points.at(-1).date.localeCompare(a.points.at(-1).date) || b.points.length - a.points.length || a.name.localeCompare(b.name));

/** Exercises that went better between two days than ever before: [{ name, kind, value, before }]. The first time does not count. */
export function newBests(workouts, from, until) {
  return [...histories(workouts).values()].flatMap(h => {
    const metric = { weight: 'e1rm', reps: 'reps' }[h.kind];
    if (!metric) return [];
    const points = pointsOf(h, metric);
    const before = trend(points.filter(p => p.date < from))?.best;
    const now = trend(points.filter(p => p.date >= from && p.date <= until))?.best;
    return before && now && now.value > before.value ? [{ name: h.name, kind: h.kind, value: now.value, before: before.value }] : [];
  });
}
