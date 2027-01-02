// Phone reminders for tasks, habits, regular payments and bank statements. The phone itself shows them, so they need no internet and
// work with Nexus closed. In a browser `canRemind` is false and everything here does nothing.
import { store } from './store.js';
import { isNative, capacitor } from './native.js';
import { confirmDialog, toast } from './ui.js';
import { upcomingReminders, currentReminderIds, momentOf } from './logic/reminders.js';

export const canRemind = isNative;
const Notifications = isNative ? capacitor.registerPlugin('LocalNotifications') : null;
const App = isNative ? capacitor.registerPlugin('App') : null;

const CHANNEL = 'reminders';
const ASKED_KEY = 'nexus:askedExactReminders';
const SYNC_DELAY = 500; // ms; several quick changes are sent to the phone once

/** What the phone currently allows: `on` = notifications, `exact` = at the exact minute. */
export const reminderStatus = { on: false, exact: false };
let onStatusChange = () => {};

async function readStatus() {
  const { display } = await Notifications.checkPermissions();
  const { exact_alarm: exact } = await Notifications.checkExactNotificationSetting();
  const next = { on: display === 'granted', exact: exact === 'granted' };
  const changed = next.on !== reminderStatus.on || next.exact !== reminderStatus.exact;
  Object.assign(reminderStatus, next);
  if (changed) onStatusChange();
}

let lastSent = null;
async function sync() {
  await readStatus();
  if (!reminderStatus.on) { lastSent = null; return; }
  const wanted = upcomingReminders(store.state);

  const current = currentReminderIds(store.state);
  const { notifications: shown } = await Notifications.getDeliveredNotifications();
  const stale = shown.filter(n => n.id && !current.has(Number(n.id))).map(n => Number(n.id));
  if (stale.length) await Notifications.removeDeliveredNotificationsById({ ids: stale });

  const signature = JSON.stringify([reminderStatus.exact, wanted]);
  if (signature === lastSent) return;
  const ids = new Set(wanted.map(r => r.id));
  const { notifications: waiting } = await Notifications.getPending();
  const cancelled = waiting.filter(n => !ids.has(Number(n.id))).map(n => ({ id: Number(n.id) }));
  if (cancelled.length) await Notifications.cancel({ notifications: cancelled });
  if (wanted.length) {
    await Notifications.schedule({
      notifications: wanted.map(r => ({
        id: r.id,
        title: r.title,
        body: r.body,
        channelId: CHANNEL,
        extra: { page: r.page },
        schedule: { at: r.at, allowWhileIdle: true },
        // Asking for exact timing without permission would throw the user into Android's settings.
        isExactNotification: reminderStatus.exact,
      })),
    });
  }
  lastSent = signature;
}

let queue = Promise.resolve();
let timer = null;
function syncNow() {
  clearTimeout(timer);
  timer = null;
  queue = queue.then(sync).catch(error => console.warn('Reminders could not be updated:', error?.message || error));
  return queue;
}

/** Starts keeping the phone's reminders in step with the data. `go(page)` opens a page when one is tapped. */
export function startReminders({ go, statusChanged }) {
  if (!canRemind) return;
  onStatusChange = statusChanged;
  Notifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    if (notification?.extra?.page) go(notification.extra.page);
  });
  Notifications.createChannel({ id: CHANNEL, name: 'Reminders', description: 'Tasks, habits and bills', importance: 4, visibility: 0 })
    .catch(() => {})
    .then(syncNow);
  store.subscribe(({ state }) => {
    if (!state) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, SYNC_DELAY);
  });
  // Leaving: send what is waiting. Returning: the day, the clock or Android's settings may have changed.
  App.addListener('appStateChange', ({ isActive }) => { if (isActive || timer) syncNow(); });
}

/** Asks Android for permission to show notifications. */
export async function turnOnReminders() {
  if (!canRemind) return;
  const { display } = await Notifications.requestPermissions();
  await syncNow();
  if (display !== 'granted') toast('Notifications are off for Nexus. Turn them on in your phone\'s Settings, under Apps, Nexus, Notifications.', { timeout: 9000 });
}

/** Opens Android's "Alarms & reminders" setting for Nexus. */
export async function allowExactReminders() {
  await Notifications.changeExactNotificationSetting();
  await syncNow();
}

/** Call after saving something with a reminder: asks for what is still needed, the first time only. */
export async function reminderSaved(time, day) {
  if (!canRemind || !time) return;
  if (day && momentOf(day, time) <= new Date()) toast('That time has already passed, so this reminder will not show.', { timeout: 7000 });
  await turnOnReminders();
  if (!reminderStatus.on || reminderStatus.exact || localStorage.getItem(ASKED_KEY)) return;
  try { localStorage.setItem(ASKED_KEY, '1'); } catch { /* full: then it may ask once more */ }
  const yes = await confirmDialog('Android may show reminders some minutes late to save battery. To get them on the minute, allow "Alarms & reminders" for Nexus on the next screen.', { title: 'Reminders right on time?', confirmLabel: 'Open setting', danger: false });
  if (yes) await allowExactReminders();
}
