import { store } from '../store.js';
import { html, icon, openForm, bar, barChart } from '../ui.js';
import { todayKey, addDays, parseKey, relDay, fmtNumber, pct } from '../util.js';
import { mealTotals } from '../logic/fitness.js';
import { refresh } from '../app.js';
import { pageHeader, primaryButton, panel, removeWithUndo } from './common.js';

const TYPES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
let day = null;

const fields = [
  { name: 'name', label: 'What did you eat?', required: true, placeholder: 'e.g. Chicken salad', list: 'meal-list' },
  { name: 'calories', label: 'Calories', type: 'number', min: 0, half: true },
  { name: 'protein', label: 'Protein (g)', type: 'number', min: 0, half: true },
  { name: 'carbs', label: 'Carbs (g)', type: 'number', min: 0, half: true, more: true },
  { name: 'fat', label: 'Fat (g)', type: 'number', min: 0, half: true, more: true },
  { name: 'type', label: 'Meal', type: 'select', options: TYPES, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
];

function guessType() {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

function edit(meal, defaults = {}) {
  const values = meal || { date: day || todayKey(), type: guessType(), ...defaults };
  const result = openForm({
    openMore: !!meal || values.date !== todayKey(),
    title: meal ? 'Edit meal' : 'Log a meal',
    fields,
    values,
    submitLabel: meal ? 'Save' : 'Log meal',
    onSubmit: data => { meal ? store.update('meals', meal.id, data) : store.add('meals', data); },
    onDelete: meal ? () => removeWithUndo('meals', meal.id, 'Meal') : null,
  });
  // Suggest meals logged before. Picking one fills in its numbers, but never replaces one the user typed.
  const known = new Map(store.state.meals.map(m => [m.name.toLowerCase(), m]).reverse());
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  const list = document.createElement('datalist');
  list.id = 'meal-list';
  known.forEach(m => list.append(new Option('', m.name)));
  dialog.append(list);
  const name = dialog.querySelector('[name="name"]');
  name.addEventListener('input', () => {
    if (meal) return;
    const match = known.get(name.value.trim().toLowerCase());
    for (const key of ['calories', 'protein', 'carbs', 'fat']) {
      const input = dialog.querySelector(`[name="${key}"]`);
      if (input.value !== (input.dataset.filled || '')) continue;
      input.value = input.dataset.filled = match?.[key] ?? '';
    }
  });
  return result;
}

export const addMeal = () => edit(null, { date: todayKey() });

const macro = (label, value, target, unit) => html`<div class="macro">
  <div class="macro-head"><span>${label}</span><span class="small"><strong>${fmtNumber(value)}</strong>${target ? html` <span class="muted">/ ${fmtNumber(target)} ${unit}</span>` : ` ${unit}`}</span></div>
  ${target ? bar(pct(value, target), { tone: value > target * 1.1 ? 'warn' : '' }) : ''}
</div>`;

export default {
  title: 'Meals',
  // Coming back to Meals always starts on today, so a new meal is never logged on a day viewed earlier.
  enter() { day = null; },
  render({ state }) {
    const today = todayKey();
    const current = day || today;
    const meals = state.meals.filter(m => m.date === current);
    const totals = mealTotals(meals);
    const { calorieTarget, proteinTarget } = state.settings;
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i - 6);
      return { label: parseKey(d).toLocaleDateString(undefined, { weekday: 'short' }), calories: mealTotals(state.meals.filter(m => m.date === d)).calories };
    });
    const recent = [...new Map(state.meals.map(m => [m.name.toLowerCase(), m])).values()].slice(0, 6);

    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Meals', subtitle: 'Log what you eat and keep an eye on calories and protein.', actions: primaryButton('add', 'Log meal') })}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous day">${icon('left')}</button>
        <strong>${relDay(current)}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next day" ${current >= today ? 'disabled' : ''}>${icon('right')}</button>
        ${current !== today ? html`<button class="btn sm" data-action="today">Back to today</button>` : ''}
      </div>
      <div class="grid-2-1">
        ${panel('Meals', meals.length ? html`${Object.entries(TYPES).map(([type, label]) => {
            const items = meals.filter(m => (m.type || 'snack') === type);
            if (!items.length) return '';
            return html`<h3 class="group-title">${label}</h3><ul class="plain-list">${items.map(m => html`<li>
              <button class="link" data-action="edit" data-id="${m.id}">${m.name}</button>
              <span class="muted small">${m.calories ? `${fmtNumber(m.calories)} kcal` : ''}${m.protein ? ` · ${m.protein} g protein` : ''}</span></li>`)}</ul>`;
          })}`
          : html`<div class="empty compact"><div class="empty-icon">${icon('meal')}</div><p>Nothing logged ${current === today ? 'today' : 'this day'}.</p><button class="btn primary" data-action="add">${icon('plus')} Log a meal</button></div>`)}
        <div class="stack">
          ${panel('Daily totals', html`
            ${macro('Calories', totals.calories, calorieTarget, 'kcal')}
            ${macro('Protein', totals.protein, proteinTarget, 'g')}
            ${macro('Carbs', totals.carbs, 0, 'g')}
            ${macro('Fat', totals.fat, 0, 'g')}
            <p class="muted small">Change your targets in Settings.</p>`)}
          ${recent.length ? panel('Log again', html`<div class="chips">${recent.map(m => html`<button class="chip btn-chip" data-action="again" data-id="${m.id}">${icon('plus')} ${m.name}</button>`)}</div>`) : ''}
        </div>
      </div>
      ${panel('Last 7 days', barChart(week, [{ key: 'calories', label: 'Calories', cls: 's1' }], { height: 150, format: v => `${fmtNumber(v)} kcal` }), { sub: calorieTarget ? `Target ${fmtNumber(calorieTarget)} kcal a day` : '' })}`;
  },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('meals', el.dataset.id)),
    again: el => {
      const { id, createdAt, updatedAt, date, ...rest } = store.find('meals', el.dataset.id);
      store.add('meals', { ...rest, date: day || todayKey() });
    },
    prev: () => { day = addDays(day || todayKey(), -1); refresh(); },
    next: () => { const d = addDays(day || todayKey(), 1); day = d >= todayKey() ? null : d; refresh(); },
    today: () => { day = null; refresh(); },
  },
};
