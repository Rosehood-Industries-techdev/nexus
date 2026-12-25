// Habit rules. A habit stores the days it was done as YYYY-MM-DD keys.
// Daily habits are due every day; weekly habits need `target` done-days per Monday-based week.
import { addDays, todayKey, weekStart, daysBetween } from '../util.js';

const doneSet = habit => new Set(habit.completions || []);

export const isDone = (habit, key = todayKey()) => doneSet(habit).has(key);

/** Returns the new completions list with the day switched on or off. */
export function toggleDay(habit, key = todayKey()) {
  const set = doneSet(habit);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return [...set].sort();
}

export const weekCount = (habit, key = todayKey()) => {
  const start = weekStart(key);
  const set = doneSet(habit);
  let count = 0;
  for (let i = 0; i < 7; i += 1) if (set.has(addDays(start, i))) count += 1;
  return count;
};

const weeklyTarget = habit => Math.min(7, Math.max(1, Number(habit.target) || 1));

/** Whether the habit still needs doing today (drives the dashboard's "due" list). */
export function isDueToday(habit, today = todayKey()) {
  if (habit.frequency === 'weekly') return !isDone(habit, today) && weekCount(habit, today) < weeklyTarget(habit);
  return true;
}

/**
 * Current streak: consecutive days (daily) or consecutive weeks that met the target (weekly).
 * Today or this week not being finished yet does not break the streak.
 */
export function currentStreak(habit, today = todayKey()) {
  const set = doneSet(habit);
  if (habit.frequency === 'weekly') {
    const target = weeklyTarget(habit);
    let week = weekStart(today);
    let streak = weekCount(habit, week) >= target ? 1 : 0;
    week = addDays(week, -7);
    while (weekCount(habit, week) >= target) {
      streak += 1;
      week = addDays(week, -7);
    }
    return streak;
  }
  let day = set.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (set.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

/** Longest run of consecutive done-days ever (daily habits) or weeks (weekly habits). */
export function bestStreak(habit) {
  const days = [...doneSet(habit)].sort();
  if (!days.length) return 0;
  if (habit.frequency === 'weekly') {
    const target = weeklyTarget(habit);
    const weeks = [...new Set(days.map(weekStart))].filter(w => weekCount(habit, w) >= target).sort();
    let best = 0;
    let run = 0;
    weeks.forEach((w, i) => {
      run = i > 0 && daysBetween(weeks[i - 1], w) === 7 ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  }
  let best = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** Share of the last `days` days that were done (for daily habits) or of the weekly target (weekly). */
export function completionRate(habit, days = 30, today = todayKey()) {
  const set = doneSet(habit);
  let done = 0;
  for (let i = 0; i < days; i += 1) if (set.has(addDays(today, -i))) done += 1;
  const expected = habit.frequency === 'weekly' ? (days / 7) * weeklyTarget(habit) : days;
  return Math.min(100, Math.round((done / expected) * 100));
}

export const streakUnit = habit => (habit.frequency === 'weekly' ? 'week' : 'day');
