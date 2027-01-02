// Task rules: filtering into views, ordering, and rolling repeating tasks forward.
import { addDays, todayKey, parseKey, dateKey } from '../util.js';

export const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };
export const REPEATS = { none: 'Does not repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

export const isOverdue = (task, today = todayKey()) => task.status !== 'done' && !!task.due && task.due < today;

export function taskView(tasks, view, today = todayKey()) {
  const open = tasks.filter(t => t.status !== 'done');
  switch (view) {
    case 'today': return open.filter(t => t.due && t.due <= today);
    case 'upcoming': return open.filter(t => t.due && t.due > today);
    case 'someday': return open.filter(t => !t.due);
    case 'done': return tasks.filter(t => t.status === 'done').sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
    default: return open;
  }
}

/** Overdue first, then by due date, then by priority, then by reminder time. Tasks without a date go last. */
export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => {
    if (a.due !== b.due) {
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due.localeCompare(b.due);
    }
    return (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1) || (a.due ? (a.remindAt || '99').localeCompare(b.remindAt || '99') : 0);
  });
}

/** The day of the month a monthly task is meant for: the 31st stays the 31st, also after a shorter month. */
function monthDay({ due, monthDay: wanted }) {
  const d = parseKey(due || todayKey());
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return wanted > d.getDate() && d.getDate() === last ? wanted : d.getDate();
}

/** The date `times` repeats after `due`, or null if the task does not repeat. `day`: see monthDay. */
export function nextDue(due, repeat, times = 1, day = monthDay({ due })) {
  const base = due || todayKey();
  if (repeat === 'daily') return addDays(base, times);
  if (repeat === 'weekly') return addDays(base, 7 * times);
  if (repeat === 'monthly') {
    const d = parseKey(base);
    d.setDate(1);
    d.setMonth(d.getMonth() + times);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return dateKey(d);
  }
  return null;
}

/**
 * The copy of a repeating task that should appear once the current one is finished, or null.
 * A task finished late skips the dates already missed, so the next one is always after today.
 */
export function nextOccurrence(task, today = todayKey()) {
  let times = 1;
  const day = monthDay(task);
  let due = nextDue(task.due, task.repeat, 1, day);
  if (!due) return null;
  while (due <= today) {
    times += 1;
    due = nextDue(task.due, task.repeat, times, day);
  }
  const { id, createdAt, updatedAt, completedAt, nextId, monthDay: old, ...rest } = task;
  return { ...rest, ...(task.repeat === 'monthly' && day > 28 ? { monthDay: day } : {}), due, status: 'todo', subtasks: (task.subtasks || []).map(s => ({ ...s, done: false })) };
}

/** The dates a repeating task comes back on, up to `last`. */
export function comingDates(task, last) {
  const dates = [];
  const day = monthDay(task);
  for (let i = 1, due = nextDue(task.due, task.repeat, 1, day); due && due <= last; i += 1, due = nextDue(task.due, task.repeat, i, day)) dates.push(due);
  return dates;
}

/** Finishes a task, on `day` by the user's own clock, and adds the next one if it repeats. Returns that one, or null. */
export function completeTask(store, id, { at = new Date(), day = todayKey() } = {}) {
  const task = store.find('tasks', id);
  store.update('tasks', id, { status: 'done', completedAt: at.toISOString() });
  const next = store.find('tasks', task.nextId) ? null : nextOccurrence(task, day);
  if (!next) return null;
  const added = store.add('tasks', next);
  store.update('tasks', id, { nextId: added.id });
  return added;
}

/** Opens a finished task again and takes back the next repeat that finishing it created, unless that was edited or done since. */
export function reopenTask(store, id) {
  const { nextId } = store.find('tasks', id);
  const created = nextId && store.find('tasks', nextId);
  if (created && created.status !== 'done' && !created.updatedAt) store.remove('tasks', created.id, { silent: true });
  store.update('tasks', id, { status: 'todo', completedAt: null });
}

/** Whether a finished task was completed on the given day, by the user's own clock. */
export const doneOn = (task, day = todayKey()) => task.status === 'done' && !!task.completedAt && dateKey(new Date(task.completedAt)) === day;

export const subtaskProgress = task => {
  const list = task.subtasks || [];
  return { done: list.filter(s => s.done).length, total: list.length };
};
