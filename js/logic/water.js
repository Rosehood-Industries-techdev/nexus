// Water: one record a day, { date, drinks: [ml, ml, …] }.
import { addDays } from '../util.js';

const n = v => Math.max(0, Number(v) || 0);
export const MOST_AT_ONCE = 5000; // ml, to catch a typing mistake

export const waterOn = (waters, date) => waters.filter(w => w.date === date).reduce((t, w) => t + (w.drinks || []).reduce((s, ml) => s + n(ml), 0), 0);

/** "750 ml", or "1.25 L" from a litre up. */
export const fmtWater = ml => (n(ml) < 1000 ? `${Math.round(n(ml))} ml` : `${Math.round(n(ml) / 10) / 100} L`);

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
