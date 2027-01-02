// Shows the tasks found in a plan, by day, so the user can check them before they are added.
import { store } from '../store.js';
import { html, icon, openDialog, toast } from '../ui.js';
import { fmtDate, fmtTime, parseKey, plural, todayKey } from '../util.js';
import { go } from '../app.js';
import { canRemind, reminderSaved } from '../reminders.js';
import { readPlan } from '../logic/plan-text.js';
import { momentOf } from '../logic/reminders.js';

const longDay = key => parseKey(key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function group(day, items, today) {
  const past = day < today;
  return html`<section class="plan-day" data-day="${day}">
    <div class="plan-day-head"><strong data-name>${longDay(day)}</strong><input type="date" value="${day}" data-date aria-label="Day for these tasks"></div>
    <p class="muted small" data-past ${past ? '' : 'hidden'}>This day has passed. Pick a new day, or tick what you still want.</p>
    ${items.map(t => html`<div class="plan-item" data-time="${t.remindAt}" data-repeat="${t.repeat}" ${t.timed ? 'data-timed' : ''}>
      <input type="checkbox" ${past ? '' : 'checked'} aria-label="Add: ${t.title}">
      <input type="text" value="${t.title}" aria-label="Task" autocomplete="off">
      ${t.timed ? html`<span class="plan-clock">${fmtTime(t.remindAt)}</span>` : ''}
    </div>`)}
  </section>`;
}

/**
 * Asks which of `tasks` (see logic/plan-text.js) to add. `replaces` is the id of the one long task they came from.
 * Resolves to whether they were added.
 */
export async function reviewPlan(tasks, { replaces = null } = {}) {
  const today = todayKey();
  // The same words twice on a day are two tasks when their times differ: "Walk" at 06:00 and at 18:00.
  const twins = t => tasks.filter(x => x.due === t.due && same(x.title, t.title)).length > 1;
  const fresh = tasks.filter(t => !store.state.tasks.some(x => x.id !== replaces && x.due === t.due && same(x.title, t.title) && (!twins(t) || !t.timed || x.remindAt === t.remindAt)))
    .map((t, i) => [t, i]).sort(([a, i], [b, j]) => (a.timed && b.timed && a.due === b.due ? a.remindAt.localeCompare(b.remindAt) : 0) || i - j).map(([t]) => t);
  const known = tasks.length - fresh.length;
  if (!fresh.length) {
    toast(known ? 'These tasks are already in Tasks.' : 'No tasks found. Try something like "Monday I have maths and a workout".', { timeout: 7000 });
    return false;
  }
  const days = [...new Set(fresh.map(t => t.due))].sort();
  const result = await openDialog({
    title: `${plural(fresh.length, 'task')} found`,
    submitLabel: 'Add tasks',
    body: html`
      <p class="muted small plan-intro" tabindex="-1" autofocus>Check them before they are added. You can change the words and the day.${known ? ` ${known} more ${known === 1 ? 'is' : 'are'} already in Tasks.` : ''}</p>
      ${canRemind && fresh.some(t => !t.timed) ? html`<div class="plan-remind"><label for="plan-time">${icon('bell')} ${fresh.some(t => t.timed) ? 'Tasks without a time' : 'Remind me at'}</label><input type="time" id="plan-time" value="09:00"></div>` : ''}
      ${days.map(day => group(day, fresh.filter(t => t.due === day), today))}`,
    onOpen: dialog => {
      const count = () => {
        const n = dialog.querySelectorAll('.plan-item [type=checkbox]:checked').length;
        const button = dialog.querySelector('[type=submit]');
        button.textContent = n ? `Add ${plural(n, 'task')}` : 'Add tasks';
        button.disabled = !n;
      };
      dialog.addEventListener('change', event => {
        const input = event.target.closest('[data-date]');
        if (input) {
          const section = input.closest('.plan-day');
          if (!input.value) input.value = section.dataset.day;
          const past = input.value < today;
          section.dataset.day = input.value;
          section.querySelector('[data-name]').textContent = longDay(input.value);
          section.querySelector('[data-past]').hidden = !past;
          if (!past) section.querySelectorAll('[type=checkbox]').forEach(box => { box.checked = true; });
        }
        count();
      });
      count();
    },
    onSubmit: form => {
      const usual = form.querySelector('#plan-time')?.value ?? '';
      const now = new Date().toTimeString().slice(0, 5);
      const chosen = [...form.querySelectorAll('.plan-item')].filter(el => el.querySelector('[type=checkbox]').checked).map(el => {
        const due = el.closest('.plan-day').dataset.day;
        const own = el.dataset.time;
        // A time from the plan itself stays. Today, the usual time may have passed: then it is the "soon" one that came with the task.
        const remindAt = 'timed' in el.dataset ? own : !canRemind ? (own === '09:00' ? '' : own) : own !== '09:00' && due !== today ? own : due === today && usual && usual <= now ? own : usual;
        return { title: el.querySelector('[type=text]').value.trim(), due, remindAt, repeat: el.dataset.repeat };
      }).filter(t => t.title);
      if (!chosen.length) return false;
      setTimeout(() => addPlan(chosen, replaces), 0);
      return true;
    },
  });
  return result === 'saved';
}

function addPlan(tasks, replaces) {
  const quiet = { silent: true };
  const old = replaces && store.remove('tasks', replaces, quiet);
  // The list shows the newest first within a day, so the last one goes in first.
  const ids = [...tasks].reverse().map((t, i) => store.add('tasks', { ...t, priority: 'medium', status: 'todo', subtasks: [], notes: '' }, i < tasks.length - 1 ? quiet : undefined).id);
  const undo = () => {
    ids.forEach((id, i) => store.remove('tasks', id, i < ids.length - 1 || old ? quiet : undefined));
    if (old) store.restore(old);
  };
  const days = new Set(tasks.map(t => t.due)).size;
  toast(`Added ${plural(tasks.length, 'task')}${days > 1 ? ` over ${days} days` : ` for ${fmtDate(tasks[0].due)}`}.`, { timeout: 8000, actionLabel: 'Undo', onAction: undo });
  if (location.hash !== '#/tasks') go('tasks');
  const next = tasks.find(t => t.remindAt && momentOf(t.due, t.remindAt) > new Date());
  if (next) reminderSaved(next.remindAt, next.due);
}

/** Breaks a task that is really a whole plan into its parts. Days count from when it was written. */
export function splitTask(task) {
  return reviewPlan(readPlan(task.title, new Date(task.createdAt)), { replaces: task.id });
}
