// Works out which reminders should be waiting on the phone. Pure rules; js/reminders.js talks to Android.
// Each one is a separate notification, so a habit already done today can be left out for today only.
// The list covers the next 30 days and is refreshed whenever Nexus opens or something changes.
import { addDays, dateKey, fmtDate, parseKey } from '../util.js';
import { regularPayments } from './insights.js';
import { nextStatement } from './bills.js';
import { isDone, isDueToday } from './habits.js';
import { endRound } from './training.js';
import { fmtWater, waterChecks } from './water.js';
import { checkinDays } from './checkin.js';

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

const moneyTime = settings => (isTime(settings.moneyRemindAt) ? settings.moneyRemindAt : '09:00');
/** One notice per due day, so five debit orders on the 1st are one notification. Amounts stay out of it: others may see the screen. */
function billNotices(state, today) {
  const before = Number(state.settings.billReminder) || 0;
  if (!before) return [];
  const days = new Map();
  for (const b of regularPayments(state.transactions, today, { hidden: state.money.hidden })) if (b.next >= today) days.set(b.next, [...(days.get(b.next) || []), b.name]);
  return [...days].map(([due, names]) => ({
    id: reminderId('bills', due), day: addDays(due, -before), due, page: 'wealth',
    title: names.length === 1 ? `${names[0]} is due around ${fmtDate(due)}` : `${names.length} payments are due around ${fmtDate(due)}`,
    body: names.length === 1 ? 'Open Nexus to see what is left after your bills.' : names.join(', '),
  }));
}
function statementNotice(state) {
  const next = state.settings.statementReminder ? nextStatement(state.transactions) : null;
  return next ? [{ id: reminderId('statement', next.due), day: next.due, due: '9999', page: 'statements', title: 'Your new bank statement should be ready', body: `The last one in Nexus ends on ${fmtDate(next.last)}. Import the new one to stay up to date.` }] : [];
}
const moneyNotices = (state, today) => [...billNotices(state, today), ...statementNotice(state)];

/** The end of a rest between sets, so it is heard with the phone locked too. */
function restNotice({ training }) {
  if (training?.round) return roundNotices(training);
  if (!training?.restUntil) return [];
  const next = training.exercises.find(e => e.sets.some(s => !s.done));
  return [{ id: reminderId('rest', training.restUntil), page: 'workouts', title: 'Rest is over', body: next ? `Next: ${next.name}` : training.name, at: new Date(training.restUntil) }];
}
/** The end of a round, and of the rest after it: with the phone locked, Nexus cannot plan that one later. */
function roundNotices(training) {
  const { until } = training.round;
  const after = endRound(training);
  return [{ id: reminderId('round', until), page: 'workouts', title: 'Time is up', body: after.restUntil ? 'Time to rest' : training.name, at: new Date(until) }, ...restNotice({ training: after })];
}

const waterNotices = (state, today, now) => waterChecks(state, today, now).map(c => ({
  id: reminderId('water', `${c.day} ${c.time}`), day: c.day, time: c.time, page: 'meals', title: 'Time for some water',
  body: c.ml ? `You are at ${fmtWater(c.ml)} of ${fmtWater(c.goal)}. A glass now helps you catch up.` : 'A glass now is a good start.',
}));
const checkinNotices = (state, today) => checkinDays(state, today).map(day => ({ id: reminderId('checkin', day), day, time: state.settings.checkInAt, page: 'checkin', title: 'How was your day?', body: 'Your evening check-in takes about a minute.' }));
const timedNotices = (state, today, now) => [...waterNotices(state, today, now), ...checkinNotices(state, today)].filter(n => isTime(n.time));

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
  for (const { id, day, page, title, body } of moneyNotices(state, today)) {
    const at = momentOf(day, moneyTime(state.settings));
    if (at > now) list.push({ id, page, title, body, at });
  }
  for (const { id, day, time, page, title, body } of timedNotices(state, today, now)) {
    const at = momentOf(day, time);
    if (at > now) list.push({ id, page, title, body, at });
  }
  list.push(...restNotice(state).filter(r => r.at > now));
  return list.sort((a, b) => a.at - b.at).slice(0, REMINDER_LIMIT);
}

/** Ids of reminders already shown that still matter. Anything else on the notification screen can be cleared. */
export function currentReminderIds(state, now = new Date()) {
  const today = dateKey(now);
  const rest = state.training?.restedAt || state.training?.restUntil;
  return new Set([
    ...(rest ? [reminderId('rest', rest)] : []),
    ...(state.training?.roundedAt ? [reminderId('round', state.training.roundedAt)] : []),
    ...state.tasks.filter(t => taskReminds(t) && t.due <= today).map(t => reminderId(t.id, t.due)),
    ...state.habits.filter(h => isTime(h.remindAt) && isDueToday(h, today) && !isDone(h, today)).map(h => reminderId(h.id, today)),
    // Only the latest one about water: an older one says nothing new.
    ...waterNotices(state, today, now).filter(n => n.day === today && momentOf(n.day, n.time) <= now).slice(-1).map(n => n.id),
    ...checkinNotices(state, today).filter(n => n.day === today).map(n => n.id),
    ...moneyNotices(state, today).filter(n => n.day <= today && n.due >= today).map(n => n.id),
  ]);
}
