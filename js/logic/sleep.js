// Sleep: one entry per night, under the day it ended.
import { addDays, sum } from '../util.js';

export const RESTED = { 1: 'Exhausted', 2: 'Tired', 3: 'Okay', 4: 'Rested', 5: 'Very rested' };

/** Hours between two HH:MM times, over midnight if needed. Null if one is missing. */
export function hoursBetween(from, to) {
  const minutes = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const a = minutes(from);
  const b = minutes(to);
  if (a === null || b === null || a === b) return null;
  return Math.round((((b - a + 1440) % 1440) / 60) * 100) / 100;
}
export const fmtHours = hours => { const m = Math.round((Number(hours) || 0) * 60); return [m >= 60 || !m ? `${Math.floor(m / 60)}h` : '', m % 60 ? `${m % 60}m` : ''].filter(Boolean).join(' '); };

/** Averages for the nights from `from` to `to`; null where nothing was logged. */
export function sleepAverage(sleeps, from, to) {
  const nights = sleeps.filter(s => s.date >= from && s.date <= to);
  const rated = nights.filter(s => s.rested);
  return { nights: nights.length, hours: nights.length ? sum(nights, s => s.hours) / nights.length : null, rested: rated.length ? sum(rated, s => s.rested) / rated.length : null };
}
export const lastNights = (sleeps, today, count = 7) => Array.from({ length: count }, (_, i) => { const date = addDays(today, i - count + 1); return { date, sleep: sleeps.find(s => s.date === date) }; });
