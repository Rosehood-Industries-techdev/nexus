// What the phone's home screen widgets need to know, and putting its ticks into the data.
// They work while Nexus is closed: ticks are kept in a list of their own (WidgetData.java) until Nexus picks them up here.
import { addDays, dateKey, todayKey, weekStart } from '../util.js';
import { isDone, isQuit, setDone } from './habits.js';
import { finishTimer } from './timer.js';
import { completeTask, doneOn, nextDue, reopenTask, sortTasks } from './tasks.js';

const COLORS = { violet: '#8b5cf6', blue: '#3b82f6', emerald: '#10b981', amber: '#f59e0b', rose: '#f43f5e', cyan: '#06b6d4' };
const DAYS_AHEAD = 60; // the widget keeps working this long without Nexus being opened
const MOST = 50; // of each kind

/** Dates on which a repeating task comes back, so the widget can show the next one by itself. */
function comingDates(task, today) {
  const last = addDays(today, DAYS_AHEAD);
  const dates = [];
  for (let i = 1, due = nextDue(task.due, task.repeat); due && due <= last; i += 1, due = nextDue(task.due, task.repeat, i)) if (due > today) dates.push(due);
  return dates;
}

/** With the app lock on, names stay off the home screen unless the user chose otherwise. The timer has none. */
export function widgetData(state, today = todayKey()) {
  const { theme, accent, widgetWhenLocked } = state.settings;
  const { timer } = state;
  const look = { theme, accent: COLORS[accent] || COLORS.violet, timer: timer && { activity: timer.activity, startedAt: timer.startedAt } };
  if (state.lock && !widgetWhenLocked) return { ...look, locked: true };
  const monday = weekStart(today);
  const last = addDays(today, DAYS_AHEAD);
  // Done or not does not change the order: a row that moves while someone is ticking gets the wrong tap.
  return {
    ...look,
    habits: state.habits.filter(h => !isQuit(h)).slice(0, MOST).map(h => ({
      ...(h.rests?.some(d => d >= today) && { off: h.rests.filter(d => d >= today && d <= last) }), // days off: not shown then
      id: h.id, name: h.name, color: COLORS[h.color] || COLORS.violet,
      weekly: h.frequency === 'weekly' ? Math.min(7, Math.max(1, Number(h.target) || 1)) : 0,
      done: (h.completions || []).filter(d => d >= monday),
    })),
    tasks: sortTasks(state.tasks.filter(t => (t.status === 'done' ? doneOn(t, today) : t.due && t.due <= last))).slice(0, MOST)
      .map(t => ({ id: t.id, name: t.title, due: t.due || today, ...(t.status === 'done' ? { done: today, later: [] } : { later: comingDates(t, today) }) })),
  };
}

/**
 * Puts ticks from the widget into the store: { seq, kind, id, day, on, at }, `day` being the day they were made.
 * For the timer, `id` is the activity and `startedAt` says which session it is about.
 * Each one sets a state instead of flipping it, so doing it twice changes nothing.
 */
export function applyTicks(store, ticks) {
  for (const { kind, id, day, on, at, startedAt } of [...ticks].sort((a, b) => a.seq - b.seq)) {
    if (kind === 'timer') {
      const { timer } = store.state;
      if (on && !timer && !store.state.sessions.some(s => s.startedAt === startedAt)) store.setTimer({ activity: id, startedAt });
      else if (!on && timer?.startedAt === startedAt) finishTimer(store, Date.parse(at));
      continue;
    }
    if (kind === 'habit') {
      const habit = store.find('habits', id);
      if (habit && isDone(habit, day) !== on) store.update('habits', id, setDone(habit, day, on));
      continue;
    }
    let task = store.find('tasks', id);
    // A repeating task ticked on several days: each tick is for the copy that was open that day.
    while (task?.status === 'done' && task.nextId && task.completedAt && dateKey(new Date(task.completedAt)) < day) task = store.find('tasks', task.nextId);
    if (!task) continue;
    if (on && task.status !== 'done') completeTask(store, task.id, { at: new Date(at), day });
    else if (!on && doneOn(task, day)) reopenTask(store, task.id);
  }
}
