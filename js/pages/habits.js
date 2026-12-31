import { store } from '../store.js';
import { html, icon, openForm, fieldError, ring, bar, toast } from '../ui.js';
import { todayKey, addDays, fmtDate, parseKey, pct, plural, fmtTime, fmtExact } from '../util.js';
import { isDone, isQuit, isRest, goalOf, countOn, setCount, setDone, currentStreak, bestStreak, completionRate, daysFree, daysFrom, longestFree, weekCount, weekTarget, isDueToday, streakUnit } from '../logic/habits.js';
import { canRemind, reminderSaved } from '../reminders.js';
import { hardHabit } from '../logic/ideas.js';
import { openYear } from './habit-year.js';
import { firstHabits, ideaActions } from './ideas.js';
import { pageHeader, primaryButton, stat, panel, removeWithUndo, openFromParams } from './common.js';

export const HABIT_COLORS = { violet: 'Violet', blue: 'Blue', emerald: 'Green', amber: 'Amber', rose: 'Rose', cyan: 'Cyan' };

const fields = [
  { name: 'name', label: 'Habit', required: true, placeholder: 'e.g. Read 20 pages' },
  { name: 'category', label: 'Category', half: true, placeholder: 'e.g. Health', more: true },
  { name: 'color', label: 'Colour', type: 'select', options: HABIT_COLORS, half: true, more: true },
  { name: 'frequency', label: 'How often', type: 'select', options: { daily: 'Every day', weekly: 'Some days each week', quit: 'Never: a habit to break' }, half: true },
  { name: 'target', label: 'Days per week', type: 'number', min: 1, max: 7, half: true },
  { name: 'since', label: 'Free of it since', type: 'date', half: true, hint: 'Nexus counts the days from here.' },
  { name: 'goal', label: 'How much a day', type: 'number', min: 1, max: 100000, step: 'any', half: true, placeholder: 'e.g. 8', hint: 'Leave empty to just tick it off.' },
  { name: 'unit', label: 'Of what', half: true, placeholder: 'e.g. glasses, pages' },
  // Only the phone app can show reminders.
  ...(canRemind ? [{ name: 'remindAt', label: 'Remind me at', type: 'time', hint: 'Skipped on days you have already done it, or once a weekly habit has met its target.' }] : []),
  { name: 'why', label: 'Why it matters to you', type: 'textarea', rows: 2, placeholder: 'A reason you can come back to on hard days', more: true },
];

function edit(habit) {
  const result = openForm({
    openMore: !!habit,
    title: habit ? 'Edit habit' : 'New habit',
    fields,
    values: { since: todayKey(), ...(habit ? { ...habit, target: habit.target || 3 } : { frequency: 'daily', target: 3, color: 'violet' }) },
    submitLabel: habit ? 'Save changes' : 'Create habit',
    onSubmit: (data, form) => {
      if (isQuit(data) && !data.since) data.since = todayKey();
      if (isQuit(data) && data.since > todayKey()) return fieldError(form, 'since', 'Choose today or an earlier day.');
      const record = { ...data, target: Math.min(7, Math.max(1, Number(data.target) || 1)) };
      if (isQuit(data)) Object.assign(record, { goal: null, remindAt: '' });
      if (habit) {
        const next = { ...habit, ...record };
        // A new goal decides whether today is done. Earlier days stay as they were.
        store.update('habits', habit.id, { ...record, ...(goalOf(next) !== goalOf(habit) && countOn(habit) ? setCount(next, todayKey(), goalOf(habit) > 1 ? countOn(habit) : goalOf(next)) : {}) });
      } else store.add('habits', { ...record, completions: [] });
      if (record.remindAt && record.remindAt !== habit?.remindAt) setTimeout(() => reminderSaved(record.remindAt), 0);
    },
    onDelete: habit ? () => removeWithUndo('habits', habit.id, `“${habit.name}”`) : null,
  });
  // Only show the fields that fit the kind of habit.
  const form = document.querySelector('dialog.dialog:last-of-type form');
  const show = () => {
    const kind = form.elements.frequency.value;
    const fits = { target: kind === 'weekly', since: kind === 'quit', goal: kind !== 'quit', unit: kind !== 'quit', remindAt: kind !== 'quit' };
    for (const [name, on] of Object.entries(fits)) { const el = form.elements[name]; if (el) { el.closest('.field').hidden = !on; el.disabled = !on; } }
  };
  form.elements.frequency.addEventListener('change', show);
  show();
  return result;
}

export const addHabit = () => edit();

const BY_ONE = 20; // up to this goal a tap adds one; above it Nexus asks how much

function askCount(h, key) {
  openForm({
    title: h.name,
    fields: [{ name: 'count', label: `${h.unit ? h.unit.charAt(0).toUpperCase() + h.unit.slice(1) : 'How much'} ${key === todayKey() ? 'today' : `on ${fmtDate(key)}`}`, type: 'number', min: 0, step: 'any', required: true, hint: `The goal is ${fmtExact(goalOf(h))}.` }],
    values: { count: countOn(h, key) || '' },
    onSubmit: ({ count }) => { store.update('habits', h.id, now => setCount(now, key, count)); },
  });
}

/** Ticks a day on or off. A habit that counts goes up by one, or asks how much if its goal is large. */
export function toggleHabit(id, key = todayKey()) {
  const h = store.find('habits', id);
  if (goalOf(h) > BY_ONE) askCount(h, key);
  else if (goalOf(h) > 1) store.update('habits', id, now => setCount(now, key, isDone(now, key) ? 0 : countOn(now, key) + 1));
  else store.update('habits', id, now => setDone(now, key, !isDone(now, key)));
}

/** A sick day or a holiday, for every habit at once. */
function takeOff() {
  const today = todayKey();
  openForm({
    title: 'Take days off',
    fields: [
      { name: 'from', label: 'From', type: 'date', required: true, half: true },
      { name: 'to', label: 'Up to and including', type: 'date', required: true, half: true, hint: 'Sick or on holiday? Your streaks stay as they are, and Nexus does not remind you on these days.' },
    ],
    values: { from: today, to: today },
    submitLabel: 'Take off',
    onSubmit: ({ from, to }, form) => {
      if (to < from) return fieldError(form, 'to', 'This is before the first day.');
      const days = daysFrom(from, to);
      const { habits } = store.state;
      store.replace({ ...store.state, habits: habits.map(h => (isQuit(h) ? h : { ...h, rests: [...new Set([...(h.rests || []), ...days])].sort() })) });
      toast(`${plural(days.length, 'day')} off.`, { timeout: 8000, actionLabel: 'Undo', onAction: () => {
        const before = new Map(habits.map(h => [h.id, h.rests]));
        store.replace({ ...store.state, habits: store.state.habits.map(h => (before.has(h.id) ? { ...h, rests: before.get(h.id) } : h)) });
      } });
    },
  });
}
function backToday() {
  const today = todayKey();
  store.replace({ ...store.state, habits: store.state.habits.map(h => (h.rests ? { ...h, rests: h.rests.filter(d => d < today) } : h)) });
}

export function habitCheck(h, today = todayKey()) {
  const done = isDone(h, today);
  const goal = goalOf(h);
  const count = countOn(h, today);
  if (goal > 1) return html`<button class="habit-check counts c-${h.color || 'violet'} ${done ? 'on' : ''}" style="--part:${Math.min(100, (count / goal) * 100)}%" data-action="toggle" data-id="${h.id}" aria-label="${h.name}: ${fmtExact(count)} of ${fmtExact(goal)} ${h.unit || ''} today. ${goal > BY_ONE ? 'Change' : done ? 'Start again' : 'Add one'}">${done ? icon('tick') : html`<span>${count ? fmtExact(count) : '+'}</span>`}</button>`;
  return html`<button class="habit-check c-${h.color || 'violet'} ${done ? 'on' : ''}" data-action="toggle" data-id="${h.id}" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Undo' : 'Complete'} ${h.name} for today">${done ? icon('tick') : ''}</button>`;
}

function quitCard(h, today) {
  const free = daysFree(h, today);
  const best = longestFree(h, today);
  const next = [1, 3, 7, 14, 30, 60, 90, 180, 365].find(n => n > free) || (Math.floor(free / 365) + 1) * 365;
  const slipped = (h.slips || []).includes(today);
  return html`<article class="habit quit c-${h.color || 'violet'}">
    <div class="free-days"><strong>${free}</strong><span>${free === 1 ? 'day' : 'days'}</span></div>
    <div class="habit-main">
      <div class="habit-head">
        <h3><button class="link" data-action="edit" data-id="${h.id}">${h.name}</button></h3>
        <button class="icon-btn year-btn" data-action="year" data-id="${h.id}" aria-label="The year of ${h.name}">${icon('calendar')}</button>
        <button class="btn sm" data-action="slip" data-id="${h.id}" ${slipped ? 'disabled' : ''}>${slipped ? 'Slipped today' : 'I slipped'}</button>
      </div>
      <p class="muted small">Free since ${fmtDate(addDays(today, -free))} · longest ${plural(best, 'day')}</p>
      ${bar((free / next) * 100, { label: `${free} of ${next} days` })}
      <p class="muted small">${plural(next - free, 'day')} to go to ${next === 365 ? 'a year' : `${next} days`}${h.why ? html`<br>${h.why}` : ''}</p>
    </div>
  </article>`;
}

function card(h, today) {
  if (isQuit(h)) return quitCard(h, today);
  const goal = goalOf(h);
  const streak = currentStreak(h, today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const unit = streakUnit(h);
  return html`<article class="habit c-${h.color || 'violet'} ${isDone(h, today) ? 'done' : ''}">
    ${habitCheck(h, today)}
    <div class="habit-main">
      <div class="habit-head">
        <h3><button class="link" data-action="edit" data-id="${h.id}">${h.name}</button></h3>
        <button class="icon-btn year-btn" data-action="year" data-id="${h.id}" aria-label="The year of ${h.name}">${icon('calendar')}</button>
        <span class="streak ${streak ? 'hot' : ''}" title="Best: ${plural(bestStreak(h), unit)}">${icon('flame')} ${streak}</span>
      </div>
      <p class="muted small">${h.category ? `${h.category} · ` : ''}${h.frequency === 'weekly' ? `${weekCount(h, today)} of ${weekTarget(h, today)} days this week` : 'Every day'} · ${completionRate(h, 30, today)}% last 30 days${h.remindAt ? html` · <span title="Reminder">${icon('bell')} ${fmtTime(h.remindAt)}</span>` : ''}</p>
      ${goal > 1 ? html`<div class="count-line"><span class="small"><strong>${fmtExact(countOn(h, today))}</strong> of ${fmtExact(goal)} ${h.unit || ''} today</span>${countOn(h, today) ? html`<button class="btn sm" data-action="less" data-id="${h.id}">${goal > BY_ONE ? 'Clear' : 'Take one off'}</button>` : ''}</div>` : ''}
      <div class="week-strip" role="group" aria-label="Last 7 days">
        ${days.map(d => {
          const on = isDone(h, d);
          const off = !on && isRest(h, d);
          const label = parseKey(d).toLocaleDateString(undefined, { weekday: 'short' });
          return html`<button class="day ${on ? 'on' : ''} ${off ? 'off' : ''} ${d === today ? 'today' : ''}" data-action="day" data-id="${h.id}" data-day="${d}" aria-pressed="${on}" aria-label="${label} ${d}: ${on ? 'done' : off ? 'day off' : 'not done'}"><span>${label.charAt(0)}</span></button>`;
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
    const habits = [...state.habits].sort((a, b) => isQuit(a) - isQuit(b));
    const doing = habits.filter(h => !isQuit(h));
    const offToday = doing.length > 0 && doing.every(h => isRest(h, today));
    const hard = hardHabit(doing, today);
    const due = habits.filter(h => isDueToday(h, today) || isDone(h, today));
    const doneToday = due.filter(h => isDone(h, today)).length;
    const best = Math.max(0, ...doing.filter(h => h.frequency !== 'weekly').map(h => currentStreak(h, today)));
    const avg = doing.length ? Math.round(doing.reduce((t, h) => t + completionRate(h, 30, today), 0) / doing.length) : 0;

    if (!habits.length) {
      return html`${pageHeader({ eyebrow: 'Journal', title: 'Habits', subtitle: 'Small things, done often.' })}
        ${panel('Not sure where to start?', html`${firstHabits()}<div class="panel-actions"><button class="btn" data-action="ideas" data-tab="habits">${icon('spark')} More ideas</button>${primaryButton('add', 'Make my own')}</div>`, { sub: 'Pick one that is easy even on a bad day. One is enough to begin with.' })}`;
    }

    return html`
      ${pageHeader({ eyebrow: 'Journal', title: 'Habits', subtitle: new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), actions: html`${doing.length ? html`<button class="btn" data-action="${offToday ? 'back' : 'off'}">${icon('calendar')} ${offToday ? 'End days off' : 'Days off'}</button>` : ''}${primaryButton('add', 'New habit')}` })}
      <div class="habits-top">
        <section class="panel today-ring">
          ${ring(pct(doneToday, due.length), { size: 132, label: `${doneToday}/${due.length}`, sub: 'done today' })}
          <p class="muted small center">${offToday ? 'Day off. Your streaks are safe.' : doneToday === due.length ? 'Everything done for today.' : `${due.length - doneToday} left today`}</p>
        </section>
        <div class="stats tight">
          ${stat('Best current streak', best, best === 1 ? 'day' : 'days')}
          ${stat('30-day consistency', `${avg}%`)}
          ${stat('Habits', habits.length)}
        </div>
      </div>
      ${hard ? html`<section class="panel nudge">${icon('spark')}<div><strong>Is “${hard.name}” hard to keep up?</strong><p class="muted small">That happens. Make it smaller, like two minutes or fewer days a week, so it fits on a bad day too.</p></div>
        <div class="panel-actions"><button class="btn primary sm" data-action="edit" data-id="${hard.id}">Make it smaller</button><button class="btn sm" data-action="hint-seen" data-id="${hard.id}">Leave it</button></div></section>` : ''}
      <div class="habit-list">${habits.map(h => card(h, today))}</div>
      <button class="btn sm ideas-link" data-action="ideas" data-tab="habits">${icon('spark')} Ideas for good habits</button>
      <section class="panel">
        <header class="panel-head"><h2>Last 16 weeks</h2>${doing.length ? html`<button class="btn sm" data-action="year">${icon('calendar')} Whole year</button>` : ''}</header>
        ${heatmap(doing, today)}
      </section>`;
  },
  mount(root, { params }) { openFromParams(params, 'habits', edit); },
  actions: {
    ...ideaActions,
    year: el => { openYear(el.dataset.id || null); },
    'hint-seen': el => { store.update('habits', el.dataset.id, { hintedAt: todayKey() }); },
    add: () => edit(),
    edit: el => edit(store.find('habits', el.dataset.id)),
    toggle: el => toggleHabit(el.dataset.id),
    day: el => toggleHabit(el.dataset.id, el.dataset.day),
    less: el => { store.update('habits', el.dataset.id, h => setCount(h, todayKey(), goalOf(h) > BY_ONE ? 0 : countOn(h) - 1)); },
    off: () => takeOff(),
    back: () => backToday(),
    slip: el => {
      const { id } = el.dataset;
      const today = todayKey();
      store.update('habits', id, h => ({ slips: [...(h.slips || []), today] }));
      toast('Noted. The count starts again, and your longest run stays.', { timeout: 8000, actionLabel: 'Undo', onAction: () => store.update('habits', id, h => ({ slips: h.slips.filter(d => d !== today) })) });
    },
  },
};
