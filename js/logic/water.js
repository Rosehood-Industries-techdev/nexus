// Water: one record a day, { date, drinks: [ml, ml, …] }.
import { addDays, fmtExact } from '../util.js';

const n = v => Math.max(0, Number(v) || 0);
export const MOST_AT_ONCE = 5000; // ml, to catch a typing mistake

export const waterOn = (waters, date) => waters.filter(w => w.date === date).reduce((t, w) => t + (w.drinks || []).reduce((s, ml) => s + n(ml), 0), 0);

/** "750 ml", or "1.25 L" from a litre up. */
export const fmtWater = ml => (n(ml) < 1000 ? `${Math.round(n(ml))} ml` : `${fmtExact(n(ml) / 1000)} L`);

export function addWater(store, date, ml) {
  const amount = Math.min(MOST_AT_ONCE, Math.round(n(ml)));
  if (!amount) return;
  const day = store.state.waters.find(w => w.date === date);
  if (day) store.update('waters', day.id, now => ({ drinks: [...(now.drinks || []), amount] }));
  else store.add('waters', { date, drinks: [amount] });
}

/** Takes the last drink of a day off again. */
export function undoWater(store, date) {
  const day = store.state.waters.find(w => w.date === date && w.drinks?.length);
  if (!day) return;
  if (day.drinks.length > 1) store.update('waters', day.id, { drinks: day.drinks.slice(0, -1) });
  else store.remove('waters', day.id);
}

export const waterWeek = (waters, today) => Array.from({ length: 7 }, (_, i) => { const date = addDays(today, i - 6); return { date, ml: waterOn(waters, date) }; });

/* ---------- Reminders ---------- */
const CHECKS = [0.25, 0.5, 0.75, 0.9]; // parts of the waking day: spread out, and none right before bed
const QUIET = 60; // minutes after a drink
export const LEAST_DAY = 120; // minutes between the first and the last time
const DAYS_AHEAD = 3; // then the phone goes quiet if Nexus is not used any more
export const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * Reminders for the moments when less was drunk than fits the time of day: [{ day, time, ml, goal }].
 * It is worked out again after every drink, so keeping up means hearing nothing.
 */
export function waterChecks({ waters, settings }, today, now = new Date()) {
  const { waterTarget: goal, waterGlass: glass, waterFrom: from, waterUntil: until } = settings;
  if (!settings.waterReminders || !goal || !(minutesOf(until) - minutesOf(from) >= LEAST_DAY)) return [];
  const record = waters.find(w => w.date === today);
  const last = record && (record.updatedAt || record.createdAt);
  const list = [];
  for (let i = 0; i < DAYS_AHEAD; i += 1) {
    const day = addDays(today, i);
    const ml = waterOn(waters, day);
    for (const part of CHECKS) {
      const at = Math.round((minutesOf(from) + part * (minutesOf(until) - minutesOf(from))) / 5) * 5;
      if (ml > goal * part - glass / 2) continue;
      const time = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
      if (!i && last) {
        const moment = new Date(now);
        moment.setHours(Math.floor(at / 60), at % 60, 0, 0);
        if (moment - new Date(last) < QUIET * 60_000) continue; // also clears one that was answered with a drink
      }
      list.push({ day, time, ml, goal });
    }
  }
  return list;
}
