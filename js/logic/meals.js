// Food values. Everything is kept in one form, per 100 g (or 100 ml) with energy in kcal, whatever the label used.
export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];
const KJ_PER_KCAL = 4.184;

const isSet = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const round = (v, places) => Math.round((Number(v) + Number.EPSILON) * 10 ** places) / 10 ** places;
const each = fn => Object.fromEntries(NUTRIENTS.map(key => [key, fn(key)]));

/** Label values for `per` grams, with energy in kcal or kJ, brought to 100 g and kcal. Empty ones stay empty. */
export const toPer100 = (label, { per = 100, energy = 'kcal' } = {}) => {
  const size = Number(per) > 0 ? Number(per) : 100;
  return each(key => (isSet(label[key]) ? round((Number(label[key]) / (key === 'calories' && energy === 'kj' ? KJ_PER_KCAL : 1)) * (100 / size), 3) : null));
};
/** What a portion holds: whole calories, and the rest to a tenth of a gram. */
export const portionOf = (per100, grams) => each(key => (isSet(per100[key]) ? round((Number(per100[key]) * (Number(grams) || 0)) / 100, key === 'calories' ? 0 : 1) : null));
/** Values as the form shows them, in the energy unit the user reads on labels. */
export const shown = (values, energy = 'kcal') => each(key => (!isSet(values?.[key]) ? null : key === 'calories' ? round(values[key] * (energy === 'kj' ? KJ_PER_KCAL : 1), energy === 'kj' ? 0 : 1) : round(values[key], 2)));

const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export const foodNamed = (foods, name) => foods.find(f => sameName(f.name, name));

/** Remembers a food, or brings the one with that name up to date. */
export function rememberFood(store, name, per100) {
  if (!NUTRIENTS.some(key => isSet(per100[key]))) return;
  const known = foodNamed(store.state.foods, name);
  if (!known) store.add('foods', { name: name.trim(), per100 });
  else if (NUTRIENTS.some(key => known.per100?.[key] !== per100[key])) store.update('foods', known.id, { per100 });
}
