// A whole year of one habit, or of all of them together.
import { addDays, dateKey, daysBetween } from '../util.js';
import { countOn, goalOf, isDone, isQuit, isRest } from './habits.js';
import { monthDays } from './journal.js';

/** The first day there is anything to show for a habit. */
export function firstDay(habit) {
  const days = [habit.createdAt && dateKey(new Date(habit.createdAt)), habit.since, ...(habit.completions || []), ...Object.keys(habit.counts || {}), ...(habit.slips || [])].filter(Boolean);
  return days.sort()[0] || null;
}

/** 0 to 4: how much was done that day. 'off', 'slip' and 'none' are days off, slips, and days outside the habit's life. */
function mark(habits, day, today, starts) {
  if (day > today) return 'none';
  if (habits.length === 1) {
    const [h] = habits;
    if (isQuit(h)) return day < h.since ? 'none' : (h.slips || []).includes(day) ? 'slip' : 4;
    if (isDone(h, day)) return 4;
    if (isRest(h, day)) return 'off';
    const part = countOn(h, day) / goalOf(h);
    return part > 0 ? Math.max(1, Math.min(3, Math.ceil(part * 3))) : starts[0] && day < starts[0] ? 'none' : 0;
  }
  const alive = habits.filter((h, i) => starts[i] && starts[i] <= day);
  if (!alive.length) return 'none';
  const done = alive.filter(h => isDone(h, day)).length;
  return done ? Math.min(4, Math.ceil((done / alive.length) * 4)) : 0;
}

/**
 * { months: [{ key, days: [null | { day, mark }], done, of }], done, of, share, run }.
 * `done` counts days with the habit done (or any habit), `of` the days that could have been, and `run` is the longest row in the year.
 */
export function habitYear(habits, year, today) {
  const starts = habits.map(firstDay);
  let last = null;
  let row = 0;
  let run = 0;
  const months = Array.from({ length: 12 }, (_, m) => {
    const key = `${year}-${String(m + 1).padStart(2, '0')}`;
    let done = 0;
    let of = 0;
    const days = monthDays(key).map(day => {
      if (!day) return null;
      const what = mark(habits, day, today, starts);
      const full = habits.length === 1 ? what === 4 : what > 0;
      if (full) {
        done += 1;
        row = last && daysBetween(last, day) === 1 ? row + 1 : 1;
        run = Math.max(run, row);
        last = day;
      } else if (what === 'off' && last === addDays(day, -1)) last = day; // a day off does not break a row
      if (what !== 'none' && what !== 'off' && !(day === today && !full)) of += 1;
      return { day, mark: what };
    });
    return { key, days, done, of };
  });
  const done = months.reduce((t, m) => t + m.done, 0);
  const of = months.reduce((t, m) => t + m.of, 0);
  return { months, done, of, share: of ? Math.round((done / of) * 100) : 0, run };
}

/** Years to look back at, oldest first. */
export function habitYears(habits, today) {
  const first = habits.map(firstDay).filter(Boolean).sort()[0] || today;
  const now = Number(today.slice(0, 4));
  return Array.from({ length: Math.max(1, now - Number(first.slice(0, 4)) + 1) }, (_, i) => Math.min(now, Number(first.slice(0, 4))) + i);
}
