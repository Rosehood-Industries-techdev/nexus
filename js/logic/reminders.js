// Works out which reminders should be waiting on the phone. Pure rules; js/reminders.js talks to Android.
// Each one is a separate notification, so a habit already done today can be left out for today only.
// The list covers the next 30 days and is refreshed whenever Nexus opens or something changes.
import { addDays, dateKey, parseKey } from '../util.js';
import { isDone, isDueToday } from './habits.js';

export const REMINDER_DAYS = 30;
export const REMINDER_LIMIT = 300; // Android allows an app 500 waiting alarms

const isTime = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time || '');

/** The moment of a YYYY-MM-DD day at HH:MM, on the phone's own clock. */
export function momentOf(day, time) {
  const at = parseKey(day);
  const [h, m] = time.split(':').map(Number);
  at.setHours(h, m, 0, 0);
  return at;
}

/** Android needs a whole number per notification: the same item and day always give the same one. */
export function reminderId(itemId, day) {
  let hash = 0;
  for (const c of `${itemId}|${day}`) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0;
  return Math.abs(hash) % 2147483647 || 1;
}

const taskReminds = t => t.status !== 'done' && !!t.due && isTime(t.remindAt);

/** Reminders still to come, soonest first. */
export function upcomingReminders(state, now = new Date()) {
  const list = [];
  const add = (page, item, day, title, body) => {
    const at = momentOf(day, item.remindAt);
    if (at > now) list.push({ id: reminderId(item.id, day), page, title, body, at });
  };
  for (const t of state.tasks) if (taskReminds(t)) add('tasks', t, t.due, t.title, t.project ? `Task · ${t.project}` : 'Task due today');
  const today = dateKey(now);
  for (const h of state.habits) {
    if (!isTime(h.remindAt)) continue;
    for (let i = 0; i < REMINDER_DAYS; i += 1) {
      const day = addDays(today, i);
      if (isDueToday(h, day) && !isDone(h, day)) add('habits', h, day, h.name, h.why || 'Time for your habit');
    }
  }
  return list.sort((a, b) => a.at - b.at).slice(0, REMINDER_LIMIT);
}

/** Ids of reminders already shown that still matter. Anything else on the notification screen can be cleared. */
export function currentReminderIds(state, now = new Date()) {
  const today = dateKey(now);
  return new Set([
    ...state.tasks.filter(t => taskReminds(t) && t.due <= today).map(t => reminderId(t.id, t.due)),
    ...state.habits.filter(h => isTime(h.remindAt) && isDueToday(h, today) && !isDone(h, today)).map(h => reminderId(h.id, today)),
  ]);
}
