// Choosing, adding, renaming and removing money categories. Used by Wealth, Statements and Settings.
import { store } from '../store.js';
import { openForm, fieldError, toast, html, raw } from '../ui.js';
import { plural } from '../util.js';
import { categoryList, tidyName, nameProblem, renameCategory, removeCategory } from '../logic/money.js';

/** The value of "New category…" in a list of categories. */
export const NEW = 'new-category';

/** Options for a <select>. A category that is no longer in the list stays selectable while something uses it. */
export function categoryOptions(type, current, extra = []) {
  const list = categoryList(type, store.state.money.categories);
  const known = !current || list.includes(current) || extra.some(o => o.value === current);
  return [...[...list, ...(known ? [] : [current])].map(c => ({ value: c, label: c })), ...extra, { value: NEW, label: 'New category…' }];
}
export const optionTags = (options, current) => options.map(o => html`<option value="${o.value}" ${o.value === current ? raw('selected') : ''}>${o.label}</option>`);

/** Asks for a name and adds the category. Gives back the name, or null if the user changed their mind. */
export async function askCategory(type) {
  let made = null;
  await openForm({
    title: type === 'income' ? 'New income category' : 'New spending category',
    fields: [{ name: 'category', label: 'Name', required: true, placeholder: type === 'income' ? 'e.g. Side job' : 'e.g. Pets' }],
    submitLabel: 'Add',
    onSubmit: (data, form) => {
      const { categories } = store.state.money;
      const name = tidyName(data.category);
      const problem = nameProblem(name, type, categories);
      if (problem) return fieldError(form, 'category', problem);
      made = name;
      store.setMoney({ categories: { ...categories, [type]: [...categories[type], name] } });
    },
  });
  return made;
}

/** Makes "New category…" work in a form's category list. `typeOf()` says which list is showing. */
export function watchCategory(select, typeOf, extra = []) {
  let before = select.value;
  select.addEventListener('change', async () => {
    if (select.value !== NEW) { before = select.value; return; }
    select.value = before;
    const name = await askCategory(typeOf());
    if (name) { before = name; select.innerHTML = optionTags(categoryOptions(typeOf(), name, extra), name).join(''); }
    select.focus();
  });
  return () => { before = select.value; };
}

/** Renames or removes one of the user's own categories, everywhere it is used. */
export function editCategory(type, name) {
  const used = store.state.transactions.filter(t => t.type === type && t.category === name).length;
  const undoable = (message, next) => {
    const { transactions, budgets, bankRules, money } = store.state;
    store.replace(next);
    toast(message, { timeout: 10000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, transactions, budgets, bankRules, money }) });
  };
  openForm({
    title: `Edit category · ${name}`,
    fields: [{ name: 'category', label: 'Name', required: true, hint: used ? `Used by ${plural(used, 'payment')}. Deleting it moves them to Other.` : 'Not used yet.' }],
    values: { category: name },
    onSubmit: (data, form) => {
      const to = tidyName(data.category);
      if (to === name) return undefined;
      const problem = nameProblem(to, type, store.state.money.categories, name);
      if (problem) return fieldError(form, 'category', problem);
      undoable(`Renamed to ${to}.`, renameCategory(store.state, type, name, to));
      return undefined;
    },
    onDelete: () => undoable(`${name} deleted.`, removeCategory(store.state, type, name)),
  });
}
