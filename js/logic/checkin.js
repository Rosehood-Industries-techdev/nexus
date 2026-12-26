// The evening check-in: one short page to close the day.
import { addDays, dateKey } from '../util.js';
import { isDone, isDueToday, isQuit, isRest } from './habits.js';
import { doneOn, sortTasks, taskView } from './tasks.js';

const clock = at => `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

/** Whether Home should ask for it now: from the chosen time until midnight, once a day. */
export const checkinDue = ({ settings }, now = new Date()) => settings.checkIn !== 'off' && settings.checkInDone !== dateKey(now) && clock(now) >= settings.checkInAt;

/** Evenings to remind on. A few days ahead only, so the phone goes quiet when Nexus is not used any more. */
export const checkinDays = ({ settings }, today, count = 7) => (settings.checkIn === 'remind' ? Array.from({ length: count }, (_, i) => addDays(today, i)).filter(day => day !== settings.checkInDone) : []);

/** What there is to look at today. Tasks done today stay on the page, so a wrong tap can be undone. */
export function checkinDay(state, today) {
  return {
    habits: state.habits.filter(h => !isQuit(h) && (isDueToday(h, today) || isDone(h, today)) && !(isRest(h, today) && !isDone(h, today))),
    tasks: sortTasks(taskView(state.tasks, 'today', today)),
    finished: state.tasks.filter(t => doneOn(t, today)).length,
    spent: state.transactions.filter(t => t.type === 'expense' && t.date === today),
  };
}
