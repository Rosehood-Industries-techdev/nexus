// Ideas to start with: habits, simple tasks and the directory of workout plans. One tap adds one.
import { store } from '../store.js';
import { html, icon, openDialog, toast } from '../ui.js';
import { plural, todayKey } from '../util.js';
import { isQuit } from '../logic/habits.js';
import { ALL_PLANS, PLAN_GROUPS, planAmount, planToKeep } from '../logic/plan-ideas.js';
import { HABIT_IDEAS, TASK_IDEAS, habitFrom, hasNamed, tasksForNow } from '../logic/ideas.js';
import { refresh } from '../app.js';
import { segmented } from './common.js';

const habitNamed = name => HABIT_IDEAS.flatMap(g => g.items).find(i => i.name === name);
const openTasks = () => store.state.tasks.filter(t => t.status !== 'done');

const addButton = ({ name, added, action }) => html`<button type="button" class="btn sm" data-action="${action}" data-name="${name}" ${added ? 'disabled' : ''} aria-label="${added ? 'Added' : 'Add'}: ${name}">${added ? html`${icon('tick')} Added` : html`${icon('plus')} Add`}</button>`;
const line = ({ name, sub, added, action }) => html`<li>
  <span class="idea-text">${name}${sub ? html`<span class="muted small">${sub}</span>` : ''}</span>
  ${addButton({ name, added, action })}</li>`;

const habitLine = i => line({ name: i.name, sub: `${i.frequency === 'weekly' ? `${i.target} days a week. ` : ''}${i.tip}`, added: hasNamed(store.state.habits, i.name), action: 'idea-habit' });
const taskLine = title => line({ name: title, added: hasNamed(openTasks(), title), action: 'idea-task' });

function addHabitIdea(name) {
  if (hasNamed(store.state.habits, name)) return;
  const habit = store.add('habits', habitFrom(habitNamed(name)));
  const doing = store.state.habits.filter(h => !isQuit(h)).length;
  toast(doing > 3 ? `Added. You now have ${plural(doing, 'habit')}. A few you keep are worth more than many.` : 'Added. You can start today.', { timeout: 7000, actionLabel: 'Undo', onAction: () => store.remove('habits', habit.id) });
}
function addTaskIdea(title) {
  if (hasNamed(openTasks(), title)) return;
  store.add('tasks', { title, due: todayKey(), priority: 'low', repeat: 'none', status: 'todo', subtasks: [] });
}

/** A dialog with a list that is drawn again after every tap. */
function openList(title, draw, onTap) {
  return openDialog({
    title,
    body: html`<div class="ideas">${draw()}</div>`,
    onOpen: dialog => {
      dialog.querySelector('.dialog-foot [data-close]').textContent = 'Done';
      dialog.addEventListener('click', event => {
        const el = event.target.closest('[data-action]');
        if (!el) return;
        event.stopPropagation();
        onTap(el, dialog);
        dialog.querySelector('.ideas').innerHTML = String(draw());
      });
    },
  });
}

export function openIdeas(start = 'habits') {
  let tab = start;
  return openList('Ideas to start with', () => html`
    ${segmented('idea-tab', { habits: 'Habits', tasks: 'Simple tasks' }, tab, 'Kind of idea')}
    ${tab === 'habits' ? html`<p class="muted small">Start with one, and make it so small you can do it on a bad day. Do it right after something you already do, like brushing your teeth. Missed a day? Just go on tomorrow.</p>
      ${HABIT_IDEAS.map(g => html`<h3 class="group-title">${g.group}</h3><ul class="plain-list">${g.items.map(habitLine)}</ul>`)}`
    : html`<p class="muted small">Nothing going on? Pick one small thing. It goes on your list for today.</p>
      ${TASK_IDEAS.map(g => html`<h3 class="group-title">${g.group}</h3><ul class="plain-list">${g.items.map(taskLine)}</ul>`)}`}`,
  el => {
    if (el.dataset.action === 'idea-tab') tab = el.dataset.value;
    else ideaActions[el.dataset.action]?.(el);
  });
}

/** The directory of ready-made plans: first the kinds of workout and sports, then the plans of one. */
export function openPlans() {
  let group = null;
  return openList('Ready-made plans', () => (group ? html`
    <button type="button" class="btn sm" data-action="plan-groups">${icon('left')} All workouts and sports</button>
    <h3 class="plan-group">${group.name}</h3>
    ${group.plans.map(p => html`<article class="ready-plan">
      <div><h4>${p.name}</h4><p class="muted small">${p.tip}</p></div>
      ${addButton({ name: p.name, added: hasNamed(store.state.plans, p.name), action: 'idea-plan' })}
      <ul class="muted small">${p.exercises.map(e => html`<li><span>${e.name}</span><span>${planAmount(e)}</span></li>`)}</ul></article>`)}`
  : html`<p class="muted small">Pick a workout or a sport. A plan you add shows under Plans, and you can change everything in it. Warm up first, and stop if something hurts.</p>
    <div class="plan-groups">${PLAN_GROUPS.map(g => html`<button type="button" class="plan-kind" data-action="plan-group" data-id="${g.id}">${icon(g.icon)}<span>${g.name}<small class="muted">${plural(g.plans.length, 'plan')}</small></span>${icon('right')}</button>`)}</div>`),
  (el, dialog) => {
    if (el.dataset.action === 'idea-plan') {
      const plan = ALL_PLANS.find(p => p.name === el.dataset.name);
      if (plan && !hasNamed(store.state.plans, plan.name)) store.add('plans', planToKeep(plan));
      return;
    }
    group = el.dataset.action === 'plan-group' ? PLAN_GROUPS.find(g => g.id === el.dataset.id) : null;
    dialog.querySelector('.dialog-body').scrollTop = 0;
  });
}

/** A few habits to begin with, for the page that has none yet. */
export const firstHabits = () => html`<ul class="plain-list">${HABIT_IDEAS[0].items.map(habitLine)}</ul>`;

let turn = 0;
/** Three simple tasks, for a day with nothing on it. */
export const taskSuggestions = state => {
  const titles = tasksForNow(state.tasks, todayKey(), turn);
  return titles.length ? html`<div class="suggest">
    <p class="muted small">Nothing going on? Try something small:</p>
    <ul class="plain-list compact">${titles.map(taskLine)}</ul>
    <button class="link small" data-action="idea-other">Show others</button></div>` : '';
};

/** For every page that shows ideas. */
export const ideaActions = {
  ideas: el => { openIdeas(el.dataset.tab); },
  'idea-habit': el => addHabitIdea(el.dataset.name),
  'idea-task': el => addTaskIdea(el.dataset.name),
  'idea-other': () => { turn += 1; refresh(); },
};
