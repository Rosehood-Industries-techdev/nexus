// When to suggest a backup: only if there is something worth keeping that is not in the last one.
import { COLLECTIONS } from '../collections.js';

const DAY = 86400000;
export const BACKUP_DAYS = 30;     // since the last backup
export const FIRST_BACKUP_DAYS = 7; // since the first thing was logged, if there has never been one
export const SNOOZE_DAYS = 7;
const WORTH_KEEPING = 10;          // items

const time = value => Date.parse(value || '') || 0;

/** Null when no nudge is due, otherwise { days } since the last backup (`days: null` if there has never been one). */
export function backupNudge(state, now = Date.now()) {
  const { lastAt, snoozedUntil } = state.backup || {};
  if (time(snoozedUntil) > now) return null;
  const items = COLLECTIONS.flatMap(name => state[name]);
  if (items.length < WORTH_KEEPING) return null;
  if (!lastAt) {
    const first = Math.min(...items.map(i => time(i.createdAt)).filter(Boolean), now);
    return now - first >= FIRST_BACKUP_DAYS * DAY ? { days: null } : null;
  }
  const last = time(lastAt);
  const changed = items.some(i => Math.max(time(i.createdAt), time(i.updatedAt)) > last);
  const days = Math.floor((now - last) / DAY);
  return changed && days >= BACKUP_DAYS ? { days } : null;
}

export const snoozeUntil = (now = Date.now()) => new Date(now + SNOOZE_DAYS * DAY).toISOString();
