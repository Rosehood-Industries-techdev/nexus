// Recipes on the Meals page: put one together from ingredients, and log a serving with one tap.
import { store } from '../store.js';
import { html, icon, openDialog, formFields, readForm, fieldError, toast } from '../ui.js';
import { fmtExact, fmtNumber, plural, readNumber, todayKey } from '../util.js';
import { NUTRIENTS, foodNamed, rememberFood, shown, toPer100 } from '../logic/meals.js';
import { recipePortion, recipeTotals, withoutValues } from '../logic/recipes.js';
import { panel, removeWithUndo } from './common.js';

const LABELS = { calories: 'Energy', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };

/** "460 kcal, 35 g protein, 40 g carbs, 12 g fat" */
export const describe = v => [v.calories !== null && `${fmtNumber(v.calories)} kcal`, ...['protein', 'carbs', 'fat'].map(k => v[k] !== null && `${fmtExact(v[k])} g ${k}`)].filter(Boolean).join(', ');

const topFields = energy => [
  { name: 'name', label: 'Recipe', required: true, placeholder: 'e.g. Chicken curry' },
  { name: 'servings', label: 'Servings it makes', type: 'number', min: 0.5, step: 'any', required: true, half: true },
  { name: 'energy', label: 'Energy on labels is in', type: 'select', options: { kcal: 'Calories (kcal)', kj: 'Kilojoules (kJ)' }, value: energy, half: true },
];
const moreFields = [
  { name: 'steps', label: 'How to make it', type: 'textarea', rows: 4, more: true },
  { name: 'cooked', label: 'Weight of the finished dish (g)', type: 'number', min: 1, step: 'any', more: true, hint: 'Weigh it once after cooking, and you can log your plate by weight.' },
];

const itemRow = (item = {}) => html`<div class="ri-row">
  <input name="ri-name" placeholder="Ingredient" value="${item.name || ''}" list="food-list" aria-label="Ingredient" autocomplete="off">
  <label class="ri-grams"><input name="ri-grams" type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${item.grams ?? ''}" placeholder="0" aria-label="Amount in grams or millilitres"><span>g</span></label>
  <button type="button" class="icon-btn" data-remove-row aria-label="Remove ingredient">${icon('x')}</button>
  <p class="ri-known muted small" hidden></p>
  <div class="ri-values" hidden><span class="muted small">New food. From the label, per 100 g:</span>
    ${NUTRIENTS.map(key => html`<label><span>${LABELS[key]}</span><input name="ri-${key}" type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal"></label>`)}</div>
</div>`;

export function editRecipe(recipe = null) {
  const energy = store.state.settings.mealEnergy;
  const values = { servings: 4, energy, ...recipe };
  const foods = () => store.state.foods;
  const rowsOf = root => [...root.querySelectorAll('.ri-row')];
  const input = (row, key) => row.querySelector(`[name="ri-${key}"]`);
  /** The rows as ingredients; a food Nexus does not know yet gets the values typed next to it. */
  const read = form => rowsOf(form).map(row => {
    const name = input(row, 'name').value.trim();
    const typed = toPer100(Object.fromEntries(NUTRIENTS.map(key => [key, readNumber(input(row, key).value)])), { energy: form.elements.energy.value });
    const known = foodNamed(foods(), name);
    return { row, isNew: !known, item: { name: known?.name || name, grams: Number(readNumber(input(row, 'grams').value)) || 0, per100: known?.per100 || typed } };
  }).filter(({ item }) => item.name || item.grams);
  const wrong = (el, message) => {
    el.setCustomValidity(message);
    el.reportValidity();
    el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
    return false;
  };

  return openDialog({
    title: recipe ? 'Edit recipe' : 'New recipe', wide: true,
    submitLabel: recipe ? 'Save' : 'Save recipe',
    body: html`${formFields(topFields(energy), values)}
      <h3 class="group-title">Ingredients</h3>
      <div class="ri-rows">${(recipe?.items?.length ? recipe.items : [{}, {}]).map(itemRow)}</div>
      <button type="button" class="btn sm" data-add-row>${icon('plus')} Add ingredient</button>
      <p class="meal-total" aria-live="polite" hidden></p>
      ${formFields(moreFields, values, { openMore: !!(recipe?.steps || recipe?.cooked) })}
      <datalist id="food-list">${foods().map(f => html`<option value="${f.name}"></option>`)}</datalist>`,
    onOpen: dialog => {
      const form = dialog.querySelector('form');
      const rows = dialog.querySelector('.ri-rows');
      const paintRow = row => {
        const name = input(row, 'name').value.trim();
        const known = foodNamed(foods(), name);
        const line = row.querySelector('.ri-known');
        line.hidden = !known;
        if (known) line.textContent = `${describe(shown(known.per100))} per 100 g`;
        row.querySelector('.ri-values').hidden = !name || !!known;
      };
      const total = () => {
        const items = read(form).map(r => r.item);
        const draft = { items, servings: Number(readNumber(form.elements.servings.value)) || 1 };
        const whole = recipeTotals(draft, foods());
        const line = dialog.querySelector('.meal-total');
        line.hidden = NUTRIENTS.every(key => whole[key] === null);
        if (!line.hidden) line.textContent = `One serving: ${describe(recipePortion(draft, foods(), { servings: 1 }))}`;
      };
      // An ingredient whose food was deleted keeps the values saved with the recipe.
      rowsOf(rows).forEach((row, i) => {
        const saved = shown(recipe?.items?.[i]?.per100, energy);
        for (const key of NUTRIENTS) input(row, key).value = input(row, key).dataset.filled = saved[key] ?? '';
        paintRow(row);
      });
      total();
      dialog.querySelector('[data-add-row]').addEventListener('click', () => {
        rows.insertAdjacentHTML('beforeend', String(itemRow()));
        rows.lastElementChild.querySelector('input').focus();
      });
      rows.addEventListener('click', event => {
        if (!event.target.closest('[data-remove-row]')) return;
        event.target.closest('.ri-row').remove();
        if (!rows.children.length) rows.insertAdjacentHTML('beforeend', String(itemRow()));
        total();
      });
      let unit = energy;
      dialog.addEventListener('input', event => {
        if (event.target.name === 'ri-name') paintRow(event.target.closest('.ri-row'));
        if (event.target.name === 'energy' && event.target.value !== unit) {
          // Only values Nexus filled in are converted; what was typed is what the label says.
          for (const el of rows.querySelectorAll('[name="ri-calories"]')) if (el.value && el.value === el.dataset.filled) el.value = el.dataset.filled = shown(toPer100({ calories: el.value }, { energy: unit }), event.target.value).calories;
          unit = event.target.value;
        }
        total();
      });
    },
    onSubmit: form => {
      const { name, servings, energy: chosen } = readForm(form, topFields(energy));
      const { steps, cooked } = readForm(form, moreFields);
      const lines = read(form);
      if (!lines.length) return wrong(form.querySelector('[name="ri-name"]'), 'Add at least one ingredient.');
      for (const { row, item } of lines) {
        if (!item.name) return wrong(input(row, 'name'), 'What is this ingredient?');
        if (!item.grams) return wrong(input(row, 'grams'), 'Enter how much goes in.');
      }
      const same = store.state.recipes.find(r => r.id !== recipe?.id && r.name.toLowerCase() === name.toLowerCase());
      if (same) return fieldError(form, 'name', 'You already have a recipe with this name.');
      for (const { isNew, item } of lines) if (isNew) rememberFood(store, item.name, item.per100);
      const data = { name, servings, cooked, steps, items: lines.map(l => l.item) };
      recipe ? store.update('recipes', recipe.id, data) : store.add('recipes', data);
      if (chosen !== energy) store.setSettings({ mealEnergy: chosen });
      if (!recipe) toast('Recipe saved. Tap it to log a serving.');
    },
    onDelete: recipe ? () => removeWithUndo('recipes', recipe.id, `“${recipe.name}”`) : null,
  });
}

/** Shows a recipe and logs what was eaten of it. */
export function logRecipe(recipe, { date = todayKey(), type, types }) {
  const { foods } = store.state;
  const canWeigh = Number(recipe.cooked) > 0;
  const fields = [
    { name: 'amount', label: canWeigh ? 'You ate' : 'Servings you ate', type: 'number', min: 0.1, step: 'any', required: true, half: true },
    ...(canWeigh ? [{ name: 'unit', label: 'In', type: 'select', options: { servings: 'Servings', grams: 'Grams' }, half: true }] : []),
    { name: 'type', label: 'Meal', type: 'select', options: types, half: true },
    { name: 'date', label: 'Date', type: 'date', required: true, half: true },
  ];
  const portion = data => recipePortion(recipe, foods, data.unit === 'grams' ? { grams: data.amount } : { servings: data.amount });
  const unknown = withoutValues(recipe, foods);
  return openDialog({
    title: recipe.name, submitLabel: 'Log it',
    body: html`${formFields(fields, { amount: 1, type, date })}
      <p class="meal-total" aria-live="polite"></p>
      ${unknown.length ? html`<p class="muted small">The real number is higher: ${unknown.join(', ')} ${unknown.length === 1 ? 'has' : 'have'} no calories yet. Edit the recipe or the food to add them.</p>` : ''}
      <h3 class="group-title">Ingredients for ${plural(recipe.servings, 'serving')}</h3>
      <ul class="plain-list compact">${recipe.items.map(item => html`<li><span>${item.name}</span><span class="muted small">${fmtNumber(item.grams)} g</span></li>`)}</ul>
      ${recipe.steps ? html`<h3 class="group-title">How to make it</h3><p class="recipe-steps">${recipe.steps}</p>` : ''}`,
    onOpen: dialog => {
      const form = dialog.querySelector('form');
      let unit = 'servings';
      const paint = () => {
        const data = readForm(form, fields);
        const text = describe(portion(data));
        dialog.querySelector('.meal-total').textContent = text || 'No food values yet';
      };
      dialog.addEventListener('input', event => {
        // Switching the unit keeps the same plate: one serving becomes its weight.
        if (event.target.name === 'unit' && event.target.value !== unit) {
          const each = recipe.cooked / recipe.servings;
          unit = event.target.value;
          const now = Number(readNumber(form.elements.amount.value)) || 0;
          form.elements.amount.value = unit === 'grams' ? Math.round(now * each) : Math.round((now / each) * 100) / 100;
        }
        paint();
      });
      paint();
    },
    onSubmit: form => {
      const data = readForm(form, fields);
      const meal = store.add('meals', { name: recipe.name, type: data.type, date: data.date, ...portion(data) });
      toast(`${recipe.name} logged.`, { actionLabel: 'Undo', onAction: () => store.remove('meals', meal.id) });
    },
  });
}

export const recipesPanel = (recipes, foods) => panel('Your recipes', recipes.length ? html`<ul class="plain-list compact">${[...recipes].sort((a, b) => a.name.localeCompare(b.name)).map(r => {
    const { calories, protein } = recipePortion(r, foods, { servings: 1 });
    return html`<li><button class="link food" data-action="recipe-log" data-id="${r.id}">${r.name}<span class="muted small">${[calories !== null && `${fmtNumber(calories)} kcal`, protein !== null && `${fmtExact(protein)} g protein`].filter(Boolean).join(' · ') || plural(r.items.length, 'ingredient')}</span></button><button class="icon-btn" data-action="recipe-edit" data-id="${r.id}" aria-label="Edit ${r.name}">${icon('edit')}</button></li>`;
  })}</ul>` : html`<p class="muted small">Add what goes in the pot once. Nexus works out what one serving holds.</p>`,
  { sub: recipes.length ? 'Per serving. Tap one to log it.' : '', action: html`<button class="btn sm" data-action="recipe-new">${icon('plus')} Recipe</button>` });
