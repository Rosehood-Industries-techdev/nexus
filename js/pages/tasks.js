import { store } from '../store.js';
import { html, icon, empty, openForm, toast, fieldError } from '../ui.js';
import { todayKey, relDay, uid, addDays, daysBetween, fmtDate, fmtTime } from '../util.js';
import { PRIORITIES, REPEATS, taskView, sortTasks, isOverdue, completeTask, doneOn, reopenTask, subtaskProgress } from '../logic/tasks.js';
import { refresh } from '../app.js';
import { canRemind, reminderSaved } from '../reminders.js';
import { ideaActions, taskSuggestions } from './ideas.js';
import { isPlan } from '../logic/plan-text.js';
import { splitTask } from './plan-review.js';
import { pageHeader, primaryButton, segmented, removeWithUndo, openFromParams } from './common.js';

const VIEWS = { today: 'Today', upcoming: 'Upcoming', someday: 'No date', all: 'All open', done: 'Done' };
let view = 'today';

const fields = [
  { name: 'title', label: 'Task', required: true, placeholder: 'What needs doing?' },
  { name: 'due', label: 'Due date', type: 'date', half: true },
  { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, half: true, more: true },
  { name: 'project', label: 'Project or area', half: true, placeholder: 'e.g. Work', list: 'project-list', more: true },
  { name: 'repeat', label: 'Repeat', type: 'select', options: REPEATS, half: true, more: true },
  // Only the phone app can show reminders.
  ...(canRemind ? [{ name: 'remindAt', label: 'Remind me at', type: 'time', hint: 'On the due date.' }] : []),
  { name: 'subtasks', label: 'Checklist', type: 'textarea', rows: 3, placeholder: 'One step per line', hint: 'Each line becomes a step you can tick off.', more: true },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, more: true },
];

/** Turns the checklist textarea back into subtasks, keeping ticks on steps that did not change. */
function toSubtasks(text, previous = []) {
  return String(text || '').split('\n').map(s => s.trim()).filter(Boolean).map(title => {
    const old = previous.find(p => p.title === title);
    return old || { id: uid(), title, done: false };
  });
}

function edit(task, defaults = {}) {
  const projects = [...new Set(store.state.tasks.map(t => t.project).filter(Boolean))];
  const result = openForm({
    openMore: !!task,
    title: task ? 'Edit task' : 'New task',
    fields,
    values: task ? { ...task, subtasks: (task.subtasks || []).map(s => s.title).join('\n') } : { priority: 'medium', repeat: 'none', ...defaults },
    submitLabel: task ? 'Save changes' : 'Add task',
    onSubmit: (data, form) => {
      if (data.remindAt && !data.due) return fieldError(form, 'due', 'Pick a due date for the reminder.');
      const record = { ...data, subtasks: toSubtasks(data.subtasks, task?.subtasks) };
      if (task?.monthDay && data.due !== task.due) record.monthDay = null; // a day chosen now is the one meant
      task ? store.update('tasks', task.id, record) : store.add('tasks', { ...record, status: 'todo' });
      if (data.remindAt && (data.remindAt !== task?.remindAt || data.due !== task?.due)) setTimeout(() => reminderSaved(data.remindAt, data.due), 0);
    },
    onDelete: task ? () => removeWithUndo('tasks', task.id, 'Task') : null,
  });
  // Suggest existing projects while typing.
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  if (dialog && projects.length) {
    const list = document.createElement('datalist');
    list.id = 'project-list';
    list.innerHTML = projects.map(p => `<option value="${p.replace(/"/g, '&quot;')}"></option>`).join('');
    dialog.append(list);
  }
  return result;
}

export const addTask = () => edit(null, { due: todayKey() });

export function toggleTask(id) {
  const task = store.find('tasks', id);
  if (!task) return;
  if (task.status === 'done') { reopenTask(store, id); return; }
  const next = completeTask(store, id);
  if (next) {
    // "today", "tomorrow", "in 3 days" read well in lowercase; a date keeps its capital: "on Dec 29".
    const soon = Math.abs(daysBetween(todayKey(), next.due)) < 7;
    toast(`Done. Next one is due ${soon ? relDay(next.due).toLowerCase() : `on ${fmtDate(next.due)}`}.`);
  }
}

export function taskRow(t, { compact = false } = {}) {
  const done = t.status === 'done';
  const sub = subtaskProgress(t);
  const overdue = isOverdue(t);
  return html`<li class="task ${done ? 'done' : ''} prio-${t.priority || 'medium'}">
    <button class="checkbox ${done ? 'on' : ''}" data-action="toggle" data-id="${t.id}" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${t.title}">${done ? icon('tick') : ''}</button>
    <div class="task-main">
      <button class="task-title link ${t.title.length > 160 ? 'long' : ''}" data-action="edit" data-id="${t.id}">${t.title}</button>
      <div class="task-meta">
        ${t.due ? html`<span class="${overdue ? 'overdue' : ''}">${icon('calendar')} ${overdue ? 'Overdue · ' : ''}${relDay(t.due)}</span>` : ''}
        ${t.remindAt && t.due && !done ? html`<span title="Reminder">${icon('bell')} ${fmtTime(t.remindAt)}</span>` : ''}
        ${t.priority === 'high' && !done ? html`<span class="pill high">High</span>` : ''}
        ${t.project ? html`<span>${t.project}</span>` : ''}
        ${t.repeat && t.repeat !== 'none' ? html`<span title="${REPEATS[t.repeat]}">↻ ${REPEATS[t.repeat].replace('Every ', '')}</span>` : ''}
        ${sub.total ? html`<span>${sub.done}/${sub.total} steps</span>` : ''}
      </div>
      ${!compact && !done && t.title.length > 100 && isPlan(t.title, new Date(t.createdAt)) ? html`<button class="btn sm task-split" data-action="split" data-id="${t.id}">${icon('spark')} Split into smaller tasks</button>` : ''}
      ${!compact && sub.total && !done ? html`<ul class="subtasks">${t.subtasks.map(s => html`<li>
        <button class="checkbox sm ${s.done ? 'on' : ''}" data-action="subtask" data-id="${t.id}" data-sub="${s.id}" role="checkbox" aria-checked="${!!s.done}" aria-label="${s.title}">${s.done ? icon('tick') : ''}</button>
        <span class="${s.done ? 'struck' : ''}">${s.title}</span></li>`)}</ul>` : ''}
    </div>
  </li>`;
}

export default {
  title: 'Tasks',
  render({ state }) {
    const today = todayKey();
    const counts = Object.fromEntries(Object.keys(VIEWS).map(v => [v, taskView(state.tasks, v, today).length]));
    const list = view === 'done' ? taskView(state.tasks, 'done', today).slice(0, 100) : sortTasks(taskView(state.tasks, view, today));
    const labels = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, k === 'done' ? v : `${v}${counts[k] ? ` ${counts[k]}` : ''}`]));
    const overdue = state.tasks.filter(t => isOverdue(t, today)).length;

    let body;
    if (!state.tasks.length) {
      body = empty({ iconName: 'check', title: 'Nothing on your list', text: 'Type a task above, or add one with a due date and checklist.', action: { id: 'add', label: 'New task' } });
      if (view === 'today') body = html`${taskSuggestions(state)}`;
    } else if (!list.length) {
      const messages = { today: 'All clear for today. Nice work.', upcoming: 'Nothing scheduled ahead.', someday: 'Every task has a date.', all: 'No open tasks.', done: 'Finished tasks will show here.' };
      body = html`<div class="empty compact"><div class="empty-icon">${icon('tick')}</div><p>${messages[view]}</p></div>${view === 'today' && !state.tasks.some(t => doneOn(t, today)) ? taskSuggestions(state) : ''}`;
    } else if (view === 'upcoming') {
      const groups = {};
      list.forEach(t => { (groups[t.due] ||= []).push(t); });
      body = Object.entries(groups).map(([due, items]) => html`<h3 class="group-title">${relDay(due)}</h3><ul class="task-list">${items.map(t => taskRow(t))}</ul>`);
    } else {
      body = html`<ul class="task-list">${list.map(t => taskRow(t))}</ul>`;
    }

    return html`
      ${pageHeader({ eyebrow: 'My day', title: 'Tasks', subtitle: overdue ? `${overdue} overdue. Pick one and clear it first.` : 'Plan the day and keep moving.', actions: primaryButton('add', 'New task') })}
      <div class="panel">
        <div class="quick-add">
          <button class="icon-btn" data-action="quick" aria-label="Add this task">${icon('plus')}</button>
          <input enterkeyhint="done" type="text" placeholder="Add a task for ${view === 'upcoming' ? 'tomorrow' : view === 'someday' ? 'someday' : 'today'}" data-enter="quick" data-focus-key="quick-task" aria-label="Quick add task">
        </div>
        <div class="toolbar flush">${segmented('view', labels, view, 'Task views')}</div>
        ${body}
        ${view === 'today' ? html`<button class="btn sm ideas-link" data-action="ideas" data-tab="tasks">${icon('spark')} Ideas for simple tasks</button>` : ''}
      </div>`;
  },
  mount(root, { params }) { openFromParams(params, 'tasks', t => edit(t)); },
  actions: {
    ...ideaActions,
    add: () => edit(null, { due: view === 'today' ? todayKey() : view === 'upcoming' ? addDays(todayKey(), 1) : '' }),
    quick: el => {
      const input = el.closest('.quick-add').querySelector('input');
      input.focus(); // keeps the keyboard up for the next one
      const title = input.value.trim();
      if (!title) return;
      const due = view === 'someday' ? '' : view === 'upcoming' ? addDays(todayKey(), 1) : todayKey();
      store.add('tasks', { title, due, priority: 'medium', repeat: 'none', status: 'todo', subtasks: [] });
    },
    view: el => { view = el.dataset.value; refresh(); },
    split: el => { splitTask(store.find('tasks', el.dataset.id)); },
    toggle: el => toggleTask(el.dataset.id),
    edit: el => edit(store.find('tasks', el.dataset.id)),
    subtask: el => {
      store.update('tasks', el.dataset.id, t => ({ subtasks: t.subtasks.map(s => (s.id === el.dataset.sub ? { ...s, done: !s.done } : s)) }));
    },
  },
};
