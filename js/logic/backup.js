// When to back up by itself, and when to suggest a copy: only if there is something worth keeping that is not in the last one.
import { COLLECTIONS } from '../collections.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const BACKUP_DAYS = 30;     // since the last backup
export const FIRST_BACKUP_DAYS = 7; // since the first thing was logged, if there has never been one
export const SNOOZE_DAYS = 7;
export const KEEP_DAYS = 7;        // automatic backups on the phone, one per day
const KEEP_BEFORE_RESTORE = 2;
const WORTH_KEEPING = 10;          // items

const time = value => Date.parse(value || '') || 0;
export const itemCount = state => COLLECTIONS.reduce((n, name) => n + state[name].length, 0);

/* ---------- Automatic backups ---------- */
/** A short mark of the data itself, to see whether anything changed since the last backup. */
export function markOf({ exportedAt, ...data }) {
  const text = JSON.stringify(data);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(hash >>> 0).toString(36)}`;
}

/** How long to wait before replacing the copy in the user's own place: with many photos it is a big upload each time. */
export const copyWait = copy => (copy?.photoBytes > 2e6 ? DAY : HOUR);

/** Is `last` ({ at, mark }) out of date? At most once per `wait`, and never for an empty app or the example data. */
export function isDue(state, last, mark, now = Date.now(), wait = HOUR) {
  if (!state.settings.autoBackup || state.backup?.examples || !itemCount(state)) return false;
  const since = now - time(last?.at);
  return mark !== last?.mark && (since >= wait || since < 0 || !!last?.error);
}

/** Has so much gone since the last copy that replacing it could lose data? Then the user decides. */
export const lostMuch = (state, last) => (last?.count || 0) >= 2 * WORTH_KEEPING && itemCount(state) < last.count / 2;

/** Which files to keep and which to remove. `files`: { path, day, before? }, `before` for those made before a restore. */
export function sortFiles(files) {
  const newest = [...files].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const keep = [...newest.filter(f => !f.before).slice(0, KEEP_DAYS), ...newest.filter(f => f.before).slice(0, KEEP_BEFORE_RESTORE)];
  return { keep: newest.filter(f => keep.includes(f)), remove: newest.filter(f => !keep.includes(f)) };
}

/* ---------- Suggesting a copy ---------- */
/**
 * Null when no nudge is due. `{ problem }` if the copy in the user's own place cannot be kept up to date,
 * otherwise `{ days }` since the last backup (`days: null` if there has never been one).
 */
export function backupNudge(state, now = Date.now()) {
  const { lastAt, snoozedUntil, copy } = state.backup || {};
  if (time(snoozedUntil) > now) return null;
  if (copy?.error) return { problem: copy.error };
  const items = COLLECTIONS.flatMap(name => state[name]);
  if (items.length < WORTH_KEEPING) return null;
  const last = Math.max(time(lastAt), copy && !copy.onPhone ? time(copy.at) : 0);
  if (!last) {
    const first = Math.min(...items.map(i => time(i.createdAt)).filter(Boolean), now);
    return now - first >= FIRST_BACKUP_DAYS * DAY ? { days: null } : null;
  }
  const changed = items.some(i => Math.max(time(i.createdAt), time(i.updatedAt)) > last);
  const days = Math.floor((now - last) / DAY);
  return changed && days >= BACKUP_DAYS ? { days } : null;
}

export const snoozeUntil = (now = Date.now()) => new Date(now + SNOOZE_DAYS * DAY).toISOString();

/* ---------- Before going back to a backup ---------- */
/**
 * What to tell the user first: { text, less }. `found` comes from inspectBackup(), `now` is how many items Nexus holds,
 * `day` is when the backup was made. `less`: the backup holds so much less that it may be the wrong file.
 */
export function restoreWarning({ count, broken }, now, day = null) {
  const items = n => `${n} ${n === 1 ? 'item' : 'items'}`;
  const less = now > 0 && count < now / 2;
  return {
    less,
    text: [
      `This backup${day ? ` from ${day}` : ''} ${count ? `has ${items(count)}` : 'is empty'}. Nexus ${now ? `has ${items(now)}` : 'is empty'} now.`,
      broken ? `${broken === 1 ? 'One item is' : `${broken} items are`} damaged and will be left out.` : '',
      less ? 'That is much less, so check that this is the right file.' : '',
      now ? 'Everything in Nexus is replaced by the backup. Continue?' : 'Continue?',
    ].filter(Boolean).join(' '),
  };
}
