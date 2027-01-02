// Money rules: monthly totals, cash flow history and budget progress.
import { monthKey, addMonths, sum } from '../util.js';

export const EXPENSE_CATEGORIES = ['Housing', 'Groceries', 'Dining', 'Transport', 'Utilities', 'Health', 'Shopping', 'Entertainment', 'Subscriptions', 'Education', 'Travel', 'Family', 'Cash', 'Crypto', 'Savings', 'Bank fees', 'Other'];
/** Money taken back out of savings. It is not income: it is taken off what was saved. */
export const FROM_SAVINGS = 'From savings';
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investments', 'Gifts', 'Family', FROM_SAVINGS, 'Other'];
export const BUDGET_KINDS = { need: 'Need', want: 'Want', saving: 'Saving' };
export const RULE_503020 = { need: 50, want: 30, saving: 20 };

/* ---------- The user's own categories ---------- */
/** Nexus's categories and the user's own ones, with "Other" last. */
export function categoryList(type, own) {
  const base = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return [...base.slice(0, -1), ...(own?.[type] || []), 'Other'];
}
export const tidyName = name => { const s = String(name || '').replace(/\s+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };
/** Why a name cannot be used, or an empty string. */
export function nameProblem(name, type, own, except = '') {
  if (!/^[\p{L}\p{N}]/u.test(name)) return 'Start the name with a letter or a number.';
  if (name.length > 24) return 'Use 24 letters or fewer.';
  // These steer the totals, so they cannot stand for anything else, whichever list they are in.
  const taken = [...categoryList(type, own).filter(c => c !== except), 'Savings', FROM_SAVINGS, 'Bank fees', 'Skip', 'New-category'];
  return taken.some(c => c.toLowerCase() === name.toLowerCase()) ? 'That category already exists.' : '';
}
/** Changes a category's name wherever it is used. `rest` is the list of own categories afterwards. */
function moveCategory(state, type, from, to, rest) {
  const move = x => (x.category === from ? { ...x, category: to } : x);
  return {
    ...state,
    money: { ...state.money, categories: { ...state.money.categories, [type]: rest } },
    transactions: state.transactions.map(t => (t.type === type ? move(t) : t)),
    budgets: type === 'expense' ? state.budgets.map(move) : state.budgets,
    bankRules: state.bankRules.map(r => (r.key.startsWith(`${type}|`) ? move(r) : r)),
  };
}
export const renameCategory = (state, type, from, to) => moveCategory(state, type, from, to, state.money.categories[type].map(c => (c === from ? to : c)));
/** Its payments go to Other. Its budget and what Nexus remembered about it are dropped. */
export function removeCategory(state, type, name) {
  const next = moveCategory(state, type, name, 'Other', state.money.categories[type].filter(c => c !== name));
  return {
    ...next,
    budgets: type === 'expense' ? state.budgets.filter(b => b.category !== name) : state.budgets,
    bankRules: state.bankRules.filter(r => !(r.key.startsWith(`${type}|`) && r.category === name)),
  };
}

/** Adding many amounts leaves tiny fractions behind, which can show as "-0.00" or as just over a budget. */
const cents = v => Math.round(v * 100) / 100 || 0;
const signed = t => (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0);

/** Income − spending − saved = net, which is how much the account went up or down. */
export function monthTotals(transactions, month = monthKey()) {
  const items = transactions.filter(t => monthKey(t.date) === month);
  const total = test => cents(sum(items.filter(test), t => t.amount));
  const income = total(t => t.type === 'income' && t.category !== FROM_SAVINGS);
  const expense = total(t => t.type === 'expense' && t.category !== 'Savings');
  // Below zero when more came out of savings than went in.
  const saved = cents(total(t => t.type === 'expense' && t.category === 'Savings') - total(t => t.type === 'income' && t.category === FROM_SAVINGS));
  const byCategory = {};
  for (const t of items) {
    if (t.type !== 'expense' || t.category === 'Savings') continue;
    const key = t.category || 'Other';
    byCategory[key] = (byCategory[key] || 0) + (Number(t.amount) || 0);
  }
  for (const key of Object.keys(byCategory)) byCategory[key] = cents(byCategory[key]);
  if (saved > 0) byCategory.Savings = saved;
  return { income, expense, saved, net: cents(income - expense - saved), byCategory, count: items.length };
}

export const balance = transactions => cents(sum(transactions, signed));

/** Income and expense for the `count` months ending with `month`, oldest first. */
export function cashflow(transactions, month = monthKey(), count = 6) {
  const months = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const m = addMonths(month, -i);
    const { income, expense, net } = monthTotals(transactions, m);
    months.push({ month: m, income, expense, net });
  }
  return months;
}

const NEEDS = ['Housing', 'Groceries', 'Utilities', 'Transport', 'Health', 'Education', 'Family'];
export const usualKind = category => (NEEDS.includes(category) ? 'need' : category === 'Savings' ? 'saving' : 'want');
/** Rounds up to a tidy amount: 437 becomes 440 and 1936 becomes 2000. */
const tidy = v => { const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.ceil(v / step - 1e-9) * step; };

/**
 * Limits for categories without a budget, from the middle month of the last three full ones, so one odd month does not count.
 * A month is full if something was logged from its first days and up to its last.
 */
export function suggestBudgets(budgets, transactions, month = monthKey()) {
  const first = transactions.reduce((min, t) => (t.date < min ? t.date : min), '9999');
  const last = transactions.reduce((max, t) => (t.date > max ? t.date : max), '');
  const months = [1, 2, 3].map(i => addMonths(month, -i)).filter(m => first <= `${m}-05` && last >= `${m}-25`).map(m => monthTotals(transactions, m).byCategory).filter(c => Object.keys(c).length);
  if (!months.length) return [];
  const taken = new Set([...budgets.map(b => b.category), 'Savings', 'Bank fees']);
  return [...new Set([...EXPENSE_CATEGORIES, ...months.flatMap(Object.keys)])].filter(c => !taken.has(c)).map(category => {
    const spent = months.map(m => m[category] || 0).sort((a, b) => a - b);
    const usual = (spent[Math.floor((spent.length - 1) / 2)] + spent[Math.ceil((spent.length - 1) / 2)]) / 2;
    return { category, usual, limit: usual >= 1 ? tidy(usual) : 0, kind: usualKind(category), months: months.length };
  }).filter(s => s.limit);
}

/** Each budget with how much of it this month's spending has used. */
export function budgetProgress(budgets, transactions, month = monthKey()) {
  const { byCategory } = monthTotals(transactions, month);
  return budgets.map(b => {
    const spent = byCategory[b.category] || 0;
    const limit = Number(b.limit) || 0;
    return { ...b, spent, limit, remaining: cents(limit - spent), ratio: limit > 0 ? spent / limit : 0, over: spent > limit };
  });
}

/**
 * Compares this month's spending, grouped by each budget's kind, against the 50/30/20 rule.
 * Expenses in categories without a budget count as wants.
 */
export function rule503020(budgets, transactions, month = monthKey()) {
  const { income, byCategory } = monthTotals(transactions, month);
  const kindOf = Object.fromEntries(budgets.map(b => [b.category, b.kind || 'want']));
  const actual = { need: 0, want: 0, saving: 0 };
  for (const [category, amount] of Object.entries(byCategory)) actual[kindOf[category] || (category === 'Savings' ? 'saving' : 'want')] += amount;
  return Object.keys(RULE_503020).map(kind => ({
    kind,
    label: BUDGET_KINDS[kind],
    targetPct: RULE_503020[kind],
    target: (income * RULE_503020[kind]) / 100,
    actual: actual[kind],
    actualPct: income > 0 ? Math.round((actual[kind] / income) * 100) : 0,
  }));
}
