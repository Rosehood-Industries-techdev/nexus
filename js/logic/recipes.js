// Recipes: ingredients by weight, worked out per serving from the values per 100 g.
// { name, servings, cooked (g, or null), steps, items: [{ name, grams, per100 }] }
import { NUTRIENTS, foodNamed, portionOf } from './meals.js';

const isSet = v => v !== null && v !== undefined && Number.isFinite(Number(v));
const none = () => Object.fromEntries(NUTRIENTS.map(key => [key, null]));

/** The values of an ingredient: those of the food as it is now, or those saved with the recipe if the food was deleted. */
export const valuesOf = (item, foods) => foodNamed(foods, item.name)?.per100 || item.per100 || null;

/** What the whole pan holds, not rounded. A value nobody entered stays empty. */
export function recipeTotals(recipe, foods) {
  const total = none();
  for (const item of recipe.items || []) {
    const per100 = valuesOf(item, foods);
    for (const key of NUTRIENTS) if (isSet(per100?.[key])) total[key] = (total[key] ?? 0) + (Number(per100[key]) * (Number(item.grams) || 0)) / 100;
  }
  return total;
}
/** Ingredients without calories, which make the result too low. */
export const withoutValues = (recipe, foods) => (recipe.items || []).filter(item => !isSet(valuesOf(item, foods)?.calories)).map(item => item.name);

/** A portion as the fields of a meal: so many servings, or so many grams of the cooked dish. */
export function recipePortion(recipe, foods, { servings = null, grams = null }) {
  const total = recipeTotals(recipe, foods);
  if (grams !== null && Number(recipe.cooked) > 0) {
    const per100 = Object.fromEntries(NUTRIENTS.map(key => [key, total[key] === null ? null : Math.round((total[key] / recipe.cooked) * 100_000) / 1000]));
    return { ...portionOf(per100, grams), grams, per100, servings: null };
  }
  return { ...portionOf(total, (100 * (Number(servings) || 0)) / (Number(recipe.servings) || 1)), grams: null, per100: null, servings };
}
