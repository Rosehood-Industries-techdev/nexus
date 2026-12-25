import { store } from '../store.js';
import { html, icon, empty, openForm, ring } from '../ui.js';
import { todayKey, addDays, parseKey, pct, plural, fmtTime } from '../util.js';
import { isDone, toggleDay, currentStreak, bestStreak, completionRate, weekCount, isDueToday, streakUnit } from '../logic/habits.js';
import { canRemind, reminderSaved } from '../reminders.js';
import { pageHeader, primaryButton, stat, removeWithUndo, openFromParams } from './common.js';

export const HABIT_COLORS = { violet: 'Violet', blue: 'Blue', emerald: 'Green', amber: 'Amber', rose: 'Rose', cyan: 'Cyan' };

const fields = [
  { name: 'name', label: 'Habit', required: true, placeholder: 'e.g. Read 20 pages' },
  { name: 'category', label: 'Category', half: true, placeholder: 'e.g. Health', more: true },
  { name: 'color', label: 'Colour', type: 'select', options: HABIT_COLORS, half: true, more: true },
  { name: 'frequency', label: 'How often', type: 'select', options: { daily: 'Every day', weekly: 'Some days each week' }, half: true },
  { name: 'target', label: 'Days per week', type: 'number', min: 1, max: 7, half: true, hint: 'Only used for weekly habits.' },
  // Only the phone app can show reminders.
  ...(canRemind ? [{ name: 'remindAt', label: 'Remind me at', type: 'time', hint: 'Skipped on days you have already done it, or once a weekly habit has met its target.' }] : []),
  { name: 'why', label: 'Why it matters to you', type: 'textarea', rows: 2, placeholder: 'A reason you can come back to on hard days', more: true },
];

function edit(habit) {
  return openForm({
    openMore: !!habit,
    title: habit ? 'Edit habit' : 'New habit',
    fields,
    values: habit || { frequency: 'daily', target: 3, color: 'violet' },
    submitLabel: habit ? 'Save changes' : 'Create habit',
    onSubmit: data => {
      const record = { ...data, target: Math.min(7, Math.max(1, Number(data.target) || 1)) };
      habit ? store.update('habits', habit.id, record) : store.add('habits', { ...record, completions: [] });
      if (data.remindAt && data.remindAt !== habit?.remindAt) setTimeout(() => reminderSaved(data.remindAt), 0);
    },
    onDelete: habit ? () => removeWithUndo('habits', habit.id, `“${habit.name}”`) : null,
  });
}

export const addHabit = () => edit();

export const toggleHabit = (id, key = todayKey()) => store.update('habits', id, h => ({ completions: toggleDay(h, key) }));

export function habitCheck(h, today = todayKey()) {
  const done = isDone(h, today);
  return html`<button class="habit-check c-${h.color || 'violet'} ${done ? 'on' : ''}" data-action="toggle" data-id="${h.id}" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Undo' : 'Complete'} ${h.name} for today">${done ? icon('tick') : ''}</button>`;
}

function card(h, today) {
  const streak = currentStreak(h, today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const unit = streakUnit(h);
  return html`<article class="habit c-${h.color || 'violet'} ${isDone(h, today) ? 'done' : ''}">
    ${habitCheck(h, today)}
    <div class="habit-main">
      <div class="habit-head">
        <h3><button class="link" data-action="edit" data-id="${h.id}">${h.name}</button></h3>
        <span class="streak ${streak ? 'hot' : ''}" title="Best: ${plural(bestStreak(h), unit)}">${icon('flame')} ${streak}</span>
      </div>
      <p class="muted small">${h.category ? `${h.category} · ` : ''}${h.frequency === 'weekly' ? `${weekCount(h, today)} of ${h.target} days this week` : 'Every day'} · ${completionRate(h, 30, today)}% last 30 days${h.remindAt ? html` · <span title="Reminder">${icon('bell')} ${fmtTime(h.remindAt)}</span>` : ''}</p>
      <div class="week-strip" role="group" aria-label="Last 7 days">
        ${days.map(d => {
          const on = isDone(h, d);
          const label = parseKey(d).toLocaleDateString(undefined, { weekday: 'short' });
          return html`<button class="day ${on ? 'on' : ''} ${d === today ? 'today' : ''}" data-action="day" data-id="${h.id}" data-day="${d}" aria-pressed="${on}" aria-label="${label} ${d}: ${on ? 'done' : 'not done'}"><span>${label.charAt(0)}</span></button>`;
        })}
      </div>
    </div>
  </article>`;
}

/** A 16-week heatmap of all habit check-ins: darker means more habits done that day. */
function heatmap(habits, today) {
  const weeks = 16;
  const end = today;
  const startOffset = (parseKey(end).getDay() + 6) % 7; // Monday-based
  const start = addDays(end, -(weeks * 7 - 1) + (6 - startOffset));
  const cells = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const d = addDays(start, i);
    if (d > end) { cells.push(html`<i class="future"></i>`); continue; }
    const n = habits.filter(h => isDone(h, d)).length;
    const level = n === 0 ? 0 : Math.min(4, Math.ceil((n / Math.max(1, habits.length)) * 4));
    cells.push(html`<i class="l${level}" title="${d}: ${n} done"></i>`);
  }
  return html`<div class="heatmap" role="img" aria-label="Habit check-ins over the last ${weeks} weeks">${cells}</div>
    <div class="heatmap-legend small muted">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</div>`;
}

export default {
  title: 'Habits',
  render({ state }) {
    const today = todayKey();
    const habits = state.habits;
    const due = habits.filter(h => isDueToday(h, today) || isDone(h, today));
    const doneToday = due.filter(h => isDone(h, today)).length;
    const best = Math.max(0, ...habits.map(h => currentStreak(h, today)));
    const avg = habits.length ? Math.round(habits.reduce((t, h) => t + completionRate(h, 30, today), 0) / habits.length) : 0;

    if (!habits.length) {
      return html`${pageHeader({ eyebrow: 'Journal', title: 'Habits', subtitle: 'Small things, done often.' })}
        ${empty({ iconName: 'flame', title: 'Build your first habit', text: 'Start with something small you can do every day, like a 10-minute walk.', action: { id: 'add', label: 'Create a habit' } })}`;
    }

    return html`
      ${pageHeader({ eyebrow: 'Journal', title: 'Habits', subtitle: new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), actions: primaryButton('add', 'New habit') })}
      <div class="habits-top">
        <section class="panel today-ring">
          ${ring(pct(doneToday, due.length), { size: 132, label: `${doneToday}/${due.length}`, sub: 'done today' })}
          <p class="muted small center">${doneToday === due.length ? 'Everything done for today.' : `${due.length - doneToday} left today`}</p>
        </section>
        <div class="stats tight">
          ${stat('Best current streak', best, best === 1 ? 'day' : 'days')}
          ${stat('30-day consistency', `${avg}%`)}
          ${stat('Habits', habits.length)}
        </div>
      </div>
      <div class="habit-list">${habits.map(h => card(h, today))}</div>
      <section class="panel">
        <header class="panel-head"><h2>Last 16 weeks</h2></header>
        ${heatmap(habits, today)}
      </section>`;
  },
  mount(root, { params }) { openFromParams(params, 'habits', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('habits', el.dataset.id)),
    toggle: el => toggleHabit(el.dataset.id),
    day: el => toggleHabit(el.dataset.id, el.dataset.day),
  },
};
