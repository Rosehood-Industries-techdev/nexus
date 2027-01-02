// Habit rules. A habit stores the days it was done as YYYY-MM-DD keys.
// Daily habits are due every day; weekly habits need `target` done-days per Monday-based week.
// `goal`: how many times (or how much) makes a day done, with the day's amounts in `counts`. `rests`: days off, which never break a streak.
// `frequency: 'quit'` is a habit to break: `since` is the day it was given up and `slips` are the days it happened anyway.
import { addDays, todayKey, weekStart, daysBetween } from '../util.js';

// Pages ask about the same days many times, so the set of a list is kept with it, until the list changes.
const sets = new WeakMap();
const setOf = list => {
  if (!list) return new Set();
  let known = sets.get(list);
  if (known?.length !== list.length) { known = { length: list.length, set: new Set(list) }; sets.set(list, known); }
  return known.set;
};
const doneSet = habit => setOf(habit.completions);
const restSet = habit => setOf(habit.rests);

export const isQuit = habit => habit.frequency === 'quit';
export const isDone = (habit, key = todayKey()) => doneSet(habit).has(key);
export const isRest = (habit, key = todayKey()) => (habit.rests || []).includes(key);

/** Returns the new completions list with the day switched on or off. */
export function toggleDay(habit, key = todayKey()) {
  const set = new Set(habit.completions || []);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return [...set].sort();
}

/* ---------- Counting ---------- */
export const goalOf = habit => (isQuit(habit) ? 1 : Math.max(1, Number(habit.goal) || 1));
export const countOn = (habit, key = todayKey()) => habit.counts?.[key] ?? (isDone(habit, key) ? goalOf(habit) : 0);

/** The change that sets a day's amount, which also decides whether the day is done. */
export function setCount(habit, key, count) {
  const amount = Math.max(0, Math.round((Number(count) || 0) * 100) / 100);
  const { [key]: old, ...counts } = habit.counts || {};
  if (amount) counts[key] = amount;
  return { counts, completions: (amount >= goalOf(habit)) === isDone(habit, key) ? habit.completions || [] : toggleDay(habit, key) };
}
/** The change that makes a day done or not done. */
export function setDone(habit, key, on) {
  if (goalOf(habit) > 1) return setCount(habit, key, on ? Math.max(goalOf(habit), countOn(habit, key)) : 0);
  return isDone(habit, key) === on ? { completions: habit.completions || [] } : { completions: toggleDay(habit, key) };
}

/* ---------- Weeks ---------- */
export const weekCount = (habit, key = todayKey()) => {
  const start = weekStart(key);
  const set = doneSet(habit);
  let count = 0;
  for (let i = 0; i < 7; i += 1) if (set.has(addDays(start, i))) count += 1;
  return count;
};

const weeklyTarget = habit => Math.min(7, Math.max(1, Number(habit.target) || 1));
/** Days off make the week's target smaller, down to nothing for a whole week off. */
export function weekTarget(habit, key = todayKey()) {
  const start = weekStart(key);
  const rests = restSet(habit);
  let off = 0;
  for (let i = 0; i < 7; i += 1) if (rests.has(addDays(start, i))) off += 1;
  return Math.round((weeklyTarget(habit) * (7 - off)) / 7);
}

/** Whether the habit still needs doing today (drives the dashboard's "due" list). */
export function isDueToday(habit, today = todayKey()) {
  if (isQuit(habit) || (isRest(habit, today) && !isDone(habit, today))) return false;
  if (habit.frequency === 'weekly') return !isDone(habit, today) && weekCount(habit, today) < weekTarget(habit, today);
  return true;
}

/* ---------- Habits to break ---------- */
const slipsOf = habit => [...new Set(habit.slips || [])].filter(d => d >= habit.since).sort();
/** Whole days since it was given up, or since it last happened. */
export const daysFree = (habit, today = todayKey()) => Math.max(0, daysBetween(slipsOf(habit).filter(d => d <= today).at(-1) || habit.since || today, today));
export function longestFree(habit, today = todayKey()) {
  const marks = [habit.since || today, ...slipsOf(habit).filter(d => d <= today), today];
  return Math.max(0, ...marks.slice(1).map((d, i) => daysBetween(marks[i], d)));
}

/* ---------- Streaks ---------- */
/**
 * Current streak: consecutive days (daily) or consecutive weeks that met the target (weekly).
 * Today or this week not being finished yet does not break the streak, and neither do days off.
 */
export function currentStreak(habit, today = todayKey()) {
  if (isQuit(habit)) return daysFree(habit, today);
  const set = doneSet(habit);
  if (!set.size) return 0;
  const first = [...set].sort()[0];
  if (habit.frequency === 'weekly') {
    let week = weekStart(today);
    let streak = weekCount(habit, week) >= Math.max(1, weekTarget(habit, week)) ? 1 : 0;
    for (week = addDays(week, -7); week >= weekStart(first); week = addDays(week, -7)) {
      const count = weekCount(habit, week);
      if (count < weekTarget(habit, week)) break;
      if (count) streak += 1;
    }
    return streak;
  }
  const rests = restSet(habit);
  let streak = 0;
  for (let day = set.has(today) ? today : addDays(today, -1); day >= first; day = addDays(day, -1)) {
    if (set.has(day)) streak += 1;
    else if (!rests.has(day)) break;
  }
  return streak;
}

/** Longest run of consecutive done-days ever (daily habits) or weeks (weekly habits). */
export function bestStreak(habit, today = todayKey()) {
  if (isQuit(habit)) return longestFree(habit, today);
  const days = [...doneSet(habit)].sort();
  if (!days.length) return 0;
  let best = 0;
  let run = 0;
  if (habit.frequency === 'weekly') {
    for (let week = weekStart(days[0]); week <= weekStart(days.at(-1)); week = addDays(week, 7)) {
      const count = weekCount(habit, week);
      if (count < weekTarget(habit, week)) run = 0;
      else if (count) run += 1;
      best = Math.max(best, run);
    }
    return best;
  }
  const rests = restSet(habit);
  days.forEach((day, i) => {
    let gap = i ? addDays(days[i - 1], 1) : day;
    while (gap < day && rests.has(gap)) gap = addDays(gap, 1);
    run = i && gap === day ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/** Share of the last `days` days that were done (for daily habits) or of the weekly target (weekly). Days off do not count against it. */
export function completionRate(habit, days = 30, today = todayKey()) {
  const set = doneSet(habit);
  const rests = restSet(habit);
  let done = 0;
  let off = 0;
  for (let i = 0; i < days; i += 1) {
    const day = addDays(today, -i);
    if (set.has(day)) done += 1;
    else if (rests.has(day)) off += 1;
  }
  const expected = habit.frequency === 'weekly' ? ((days - off) / 7) * weeklyTarget(habit) : days - off;
  return expected > 0 ? Math.min(100, Math.round((done / expected) * 100)) : 100;
}

export const streakUnit = habit => (habit.frequency === 'weekly' ? 'week' : 'day');

/** All days from `from` to `to`, for a day off or a holiday. */
export function daysFrom(from, to) {
  const days = [];
  for (let day = from; day <= to && days.length < 366; day = addDays(day, 1)) days.push(day);
  return days;
}
