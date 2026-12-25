// Ending a focus session. Shared by the timer in Nexus and the one on the home screen (widget.js).
import { dateKey } from '../util.js';

/** Stops the running timer at `end` and saves the session. Returns { activity, minutes }, with 0 for one too short to save, or null. */
export function finishTimer(store, end = Date.now()) {
  const { timer } = store.state;
  if (!timer) return null;
  const { activity, startedAt } = timer;
  const minutes = Math.round(Math.max(0, Math.floor((end - startedAt) / 1000)) / 60);
  store.setTimer(null);
  if (minutes) store.add('sessions', { activity, minutes, date: dateKey(new Date(startedAt)), startedAt });
  return { activity, minutes };
}
