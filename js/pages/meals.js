import { store } from '../store.js';
import { html, icon, openForm, readForm, fieldError, bar, barChart, toast } from '../ui.js';
import { todayKey, addDays, parseKey, relDay, fmtNumber, pct, plural, readNumber, fmtExact } from '../util.js';
import { mealTotals } from '../logic/fitness.js';
import { NUTRIENTS, foodNamed, portionOf, rememberFood, shown, toPer100 } from '../logic/meals.js';
import { MOST_AT_ONCE, addWater, fmtWater, undoWater, waterOn, waterWeek } from '../logic/water.js';
import { canRemind, turnOnReminders } from '../reminders.js';
import { refresh } from '../app.js';
import { pageHeader, primaryButton, panel, removeWithUndo, openFromParams } from './common.js';
import { editRecipe, logRecipe, recipesPanel } from './recipes.js';

const TYPES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
let day = null;
let allFoods = false;

const fields = [
  { name: 'name', label: 'What did you eat?', required: true, placeholder: 'e.g. Chicken breast', list: 'meal-list' },
  { name: 'mode', label: 'I will enter', type: 'select', options: { per100: 'Values per 100 g, and how much I ate', total: 'Totals for what I ate' } },
  { name: 'grams', label: 'You ate (g or ml)', type: 'number', min: 0.1, step: 'any', half: true },
  { name: 'per', label: 'Label is per (g or ml)', type: 'number', min: 0.1, step: 'any', half: true },
  { name: 'calories', label: 'Energy', type: 'number', min: 0, step: 'any', half: true },
  { name: 'protein', label: 'Protein (g)', type: 'number', min: 0, step: 'any', half: true },
  { name: 'carbs', label: 'Carbs (g)', type: 'number', min: 0, step: 'any', half: true },
  { name: 'fat', label: 'Fat (g)', type: 'number', min: 0, step: 'any', half: true },
  { name: 'energy', label: 'Energy is in', type: 'select', options: { kcal: 'Calories (kcal)', kj: 'Kilojoules (kJ)' } },
  { name: 'type', label: 'Meal', type: 'select', options: TYPES, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
];

function guessType() {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

/** What is typed in the form as a meal: totals for the day, and the values per 100 g if they are known. */
function readMeal({ mode, grams, per, energy, calories, protein, carbs, fat, ...rest }) {
  const typed = { calories, protein, carbs, fat };
  if (mode === 'total') return { ...rest, ...portionOf(toPer100(typed, { energy }), 100), grams: null, per100: null, servings: null };
  const per100 = toPer100(typed, { per, energy });
  return { ...rest, ...portionOf(per100, grams), grams, per100, servings: null };
}

function edit(meal, defaults = {}) {
  const { mealEntry, mealEnergy: energy } = store.state.settings;
  const mode = meal ? (meal.per100 ? 'per100' : 'total') : defaults.per100 ? 'per100' : mealEntry;
  const start = { date: day || todayKey(), type: guessType(), ...defaults, ...meal };
  const result = openForm({
    openMore: !!meal || start.date !== todayKey(),
    title: meal ? 'Edit meal' : 'Log a meal',
    fields,
    values: { ...start, mode, energy, per: 100, ...shown(mode === 'per100' ? start.per100 : start, energy) },
    submitLabel: meal ? 'Save' : 'Log meal',
    onSubmit: (data, form) => {
      const typed = NUTRIENTS.some(key => data[key] !== null);
      if (data.mode === 'per100' && typed && !data.grams) return fieldError(form, 'grams', 'Enter how much you ate.');
      const record = readMeal(data);
      if (record.per100) rememberFood(store, record.name, record.per100);
      meal ? store.update('meals', meal.id, record) : store.add('meals', record);
      if (data.energy !== energy || (!meal && data.mode !== mealEntry)) store.setSettings({ mealEnergy: data.energy, ...(meal ? {} : { mealEntry: data.mode }) });
    },
    onDelete: meal ? () => removeWithUndo('meals', meal.id, 'Meal') : null,
  });

  const dialog = document.querySelector('dialog.dialog:last-of-type');
  const { elements } = dialog.querySelector('form');
  const label = (name, text) => { dialog.querySelector(`label[for="f-${name}"]`).firstChild.textContent = `${text} `; };
  const total = document.createElement('p');
  total.className = 'meal-total';
  total.setAttribute('aria-live', 'polite');
  elements.energy.closest('.form-grid').after(total);

  /** Fits the labels to the choices, and works out the portion while typing. */
  const paint = () => {
    const per100 = elements.mode.value === 'per100';
    for (const name of ['grams', 'per']) { elements[name].closest('.field').hidden = !per100; elements[name].disabled = !per100; }
    const suffix = per100 ? ` per ${Number(readNumber(elements.per.value)) || 100} g` : '';
    label('calories', `${elements.energy.value === 'kj' ? 'Kilojoules' : 'Calories'}${suffix}`);
    label('protein', `Protein${suffix || ' (g)'}`);
    label('carbs', `Carbs${suffix || ' (g)'}`);
    label('fat', `Fat${suffix || ' (g)'}`);
    const now = readMeal(readForm(dialog.querySelector('form'), fields));
    total.hidden = !per100 || !now.grams || !NUTRIENTS.some(key => now[key] !== null);
    if (!total.hidden) total.textContent = `${fmtNumber(now.grams)} g is ${[now.calories !== null && `${fmtNumber(now.calories)} kcal`, now.protein !== null && `${fmtExact(now.protein)} g protein`, now.carbs !== null && `${fmtExact(now.carbs)} g carbs`, now.fat !== null && `${fmtExact(now.fat)} g fat`].filter(Boolean).join(', ')}`;
  };

  // Suggest foods and meals logged before. Picking one fills in its numbers, but never replaces one the user typed.
  const known = new Map([...store.state.meals].reverse().map(m => [m.name.trim().toLowerCase(), m]));
  const names = new Map([...known.values(), ...store.state.foods].map(x => [x.name.trim().toLowerCase(), x.name]));
  const list = document.createElement('datalist');
  list.id = 'meal-list';
  names.forEach(name => list.append(new Option('', name)));
  dialog.append(list);
  const fill = () => {
    if (meal) return;
    const name = elements.name.value.trim().toLowerCase();
    const values = elements.mode.value === 'per100' ? shown(foodNamed(store.state.foods, name)?.per100, elements.energy.value) : shown(known.get(name), elements.energy.value);
    for (const key of NUTRIENTS) {
      const input = elements[key];
      if (input.value !== (input.dataset.filled || '')) continue;
      input.value = input.dataset.filled = values[key] ?? '';
    }
  };
  let unit = energy;
  for (const key of NUTRIENTS) elements[key].dataset.filled = elements[key].value; // what is there now came from Nexus
  dialog.addEventListener('input', event => { if (event.target === elements.name) fill(); paint(); });
  dialog.addEventListener('change', event => {
    if (event.target === elements.mode) fill();
    // A number Nexus filled in, or the one of a saved meal, is changed with the unit. One the user just typed is what the label says.
    if (event.target === elements.energy && elements.energy.value !== unit) {
      const input = elements.calories;
      if (input.value && input.value === input.dataset.filled) input.value = input.dataset.filled = shown(toPer100({ calories: input.value }, { energy: unit }), elements.energy.value).calories;
      unit = elements.energy.value;
    }
    paint();
  });
  paint();
  if (defaults.per100) elements.grams.focus();
  return result;
}

function editFood(food) {
  const energy = store.state.settings.mealEnergy;
  openForm({
    title: food.name,
    fields: [{ name: 'name', label: 'Food', required: true }, ...fields.filter(f => NUTRIENTS.includes(f.name)).map(f => ({ ...f, label: f.name === 'calories' ? `${energy === 'kj' ? 'Kilojoules' : 'Calories'} per 100 g` : f.label.replace('(g)', 'per 100 g') }))],
    values: { name: food.name, ...shown(food.per100, energy) },
    onSubmit: ({ name, ...values }, form) => {
      const other = foodNamed(store.state.foods, name);
      if (other && other.id !== food.id) return fieldError(form, 'name', 'You already have a food with this name.');
      store.update('foods', food.id, { name, per100: toPer100(values, { energy }) });
    },
    onDelete: () => removeWithUndo('foods', food.id, `“${food.name}”`),
  });
}

/** Asks how much was drunk, for anything other than the usual glass. */
export const logWater = (date = todayKey()) => openForm({
  title: 'Log water',
  fields: [{ name: 'ml', label: 'How much (ml)', type: 'number', min: 1, max: MOST_AT_ONCE, required: true, hint: 'A can is 330 ml, a small bottle 500 ml.' }],
  values: { ml: store.state.settings.waterGlass },
  submitLabel: 'Add',
  onSubmit: ({ ml }) => { addWater(store, date, ml); },
});

function waterPanel(state, date) {
  const { waterTarget: goal, waterGlass: glass } = state.settings;
  const ml = waterOn(state.waters, date);
  const week = waterWeek(state.waters, todayKey());
  return panel('Water', html`
    <div class="water-now"><strong>${fmtWater(ml)}</strong>${goal ? html`<span class="muted small">${ml >= goal ? 'Goal reached' : `${fmtWater(goal - ml)} to go`}</span>` : ''}</div>
    ${goal ? bar(pct(ml, goal), { label: `${fmtWater(ml)} of ${fmtWater(goal)}` }) : ''}
    <div class="water-add"><button class="btn primary" data-action="water" data-ml="${glass}">${icon('drop')} ${fmtWater(glass)}</button>${glass === 500 ? '' : html`<button class="btn" data-action="water" data-ml="500">${icon('plus')} 500 ml</button>`}<button class="btn" data-action="water-other">Other</button></div>
    ${ml ? html`<button class="link small" data-action="water-undo">Take the last one off</button>` : ''}
    ${canRemind && goal && !state.settings.waterReminders ? html`<button class="link small water-remind" data-action="water-remind">${icon('bell')} Remind me when I am behind</button>` : ''}
    ${week.some(d => d.ml) ? html`<h3 class="group-title">Last 7 days</h3>${barChart(week.map(d => ({ label: parseKey(d.date).toLocaleDateString(undefined, { weekday: 'short' }), ml: d.ml })), [{ key: 'ml', label: 'Water', cls: 's1' }], { height: 110, format: fmtWater })}` : ''}`,
  { sub: goal ? html`Goal ${fmtWater(goal)} a day. <a href="#/settings?at=water">Change it</a>` : '' });
}

export const addMeal = () => edit(null, { date: todayKey() });

const macro = (label, value, target, unit) => html`<div class="macro">
  <div class="macro-head"><span>${label}</span><span class="small"><strong>${fmtNumber(value)}</strong>${target ? html` <span class="muted">/ ${fmtNumber(target)} ${unit}</span>` : ` ${unit}`}</span></div>
  ${target ? bar(pct(value, target), { tone: value > target * 1.1 ? 'warn' : '' }) : ''}
</div>`;

const eatRecipe = recipe => { logRecipe(recipe, { date: day || todayKey(), type: guessType(), types: TYPES }); };

export default {
  title: 'Meals',
  // Coming back to Meals always starts on today, so a new meal is never logged on a day viewed earlier.
  enter() { day = null; allFoods = false; },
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
    const foods = [...state.foods].sort((a, b) => a.name.localeCompare(b.name));
    const recent = [...new Map(state.meals.map(m => [m.name.toLowerCase(), m])).values()].slice(0, 6);

    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Meals and water', subtitle: 'Log what you eat and drink, and keep an eye on calories and protein.', actions: primaryButton('add', 'Log meal') })}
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
              <span class="muted small">${m.grams ? `${fmtNumber(m.grams)} g · ` : m.servings ? `${plural(m.servings, 'serving')} · ` : ''}${m.calories ? `${fmtNumber(m.calories)} kcal` : ''}${m.protein ? ` · ${fmtExact(m.protein)} g protein` : ''}</span></li>`)}</ul>`;
          })}`
          : html`<div class="empty compact"><div class="empty-icon">${icon('meal')}</div><p>Nothing logged ${current === today ? 'today' : 'this day'}.</p><button class="btn primary" data-action="add">${icon('plus')} Log a meal</button></div>`)}
        <div class="stack">
          ${waterPanel(state, current)}
          ${panel('Daily totals', html`
            ${macro('Calories', totals.calories, calorieTarget, 'kcal')}
            ${macro('Protein', totals.protein, proteinTarget, 'g')}
            ${macro('Carbs', totals.carbs, 0, 'g')}
            ${macro('Fat', totals.fat, 0, 'g')}
            <p class="muted small"><a href="#/settings?at=calories">Change your targets</a></p>`)}
          ${recipesPanel(state.recipes, state.foods)}
          ${recent.length ? panel('Log again', html`<div class="chips">${recent.map(m => html`<button class="chip btn-chip" data-action="again" data-id="${m.id}">${icon('plus')} <span>${m.name}</span></button>`)}</div>`) : ''}
          ${foods.length ? panel('Your foods', html`<ul class="plain-list compact">${(allFoods ? foods : foods.slice(0, 6)).map(f => html`<li><button class="link food" data-action="eat" data-id="${f.id}">${f.name}<span class="muted small">${[f.per100.calories !== null && `${fmtNumber(f.per100.calories)} kcal`, f.per100.protein !== null && `${fmtExact(shown(f.per100).protein)} g protein`].filter(Boolean).join(' · ')}</span></button><button class="icon-btn" data-action="food" data-id="${f.id}" aria-label="Edit ${f.name}">${icon('edit')}</button></li>`)}</ul>${foods.length > 6 ? html`<button class="link small" data-action="all-foods">${allFoods ? 'Show fewer' : `Show all ${foods.length}`}</button>` : ''}`, { sub: 'Per 100 g. Tap one to log it.' }) : ''}
        </div>
      </div>
      ${panel('Last 7 days', barChart(week, [{ key: 'calories', label: 'Calories', cls: 's1' }], { height: 150, format: v => `${fmtNumber(v)} kcal` }), { sub: calorieTarget ? `Target ${fmtNumber(calorieTarget)} kcal a day` : '' })}`;
  },
  mount(root, { params }) { openFromParams(params, 'recipes', eatRecipe); },
  actions: {
    'recipe-new': () => { editRecipe(); },
    'recipe-edit': el => { editRecipe(store.find('recipes', el.dataset.id)); },
    'recipe-log': el => eatRecipe(store.find('recipes', el.dataset.id)),
    water: el => addWater(store, day || todayKey(), el.dataset.ml),
    'water-other': () => { logWater(day || todayKey()); },
    'water-remind': () => { store.setSettings({ waterReminders: true }); turnOnReminders(); toast('Nexus will only remind you when you are behind. You can change this in Settings.', { timeout: 7000 }); },
    'water-undo': () => undoWater(store, day || todayKey()),
    add: () => edit(),
    edit: el => edit(store.find('meals', el.dataset.id)),
    again: el => {
      const { id, createdAt, updatedAt, date, ...rest } = store.find('meals', el.dataset.id);
      store.add('meals', { ...rest, date: day || todayKey() });
    },
    eat: el => { const { name, per100 } = store.find('foods', el.dataset.id); edit(null, { name, per100 }); },
    food: el => editFood(store.find('foods', el.dataset.id)),
    'all-foods': () => { allFoods = !allFoods; refresh(); },
    prev: () => { day = addDays(day || todayKey(), -1); refresh(); },
    next: () => { const d = addDays(day || todayKey(), 1); day = d >= todayKey() ? null : d; refresh(); },
    today: () => { day = null; refresh(); },
  },
};
