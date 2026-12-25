// Money rules: monthly totals, cash flow history and budget progress.
import { monthKey, addMonths, sum } from '../util.js';

export const EXPENSE_CATEGORIES = ['Housing', 'Groceries', 'Dining', 'Transport', 'Utilities', 'Health', 'Shopping', 'Entertainment', 'Subscriptions', 'Education', 'Travel', 'Savings', 'Bank fees', 'Other'];
/** Money taken back out of savings. It is not income: it is taken off what was saved. */
export const FROM_SAVINGS = 'From savings';
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investments', 'Gifts', FROM_SAVINGS, 'Other'];
export const BUDGET_KINDS = { need: 'Need', want: 'Want', saving: 'Saving' };
export const RULE_503020 = { need: 50, want: 30, saving: 20 };

const signed = t => (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0);

/** Income − spending − saved = net, which is how much the account went up or down. */
export function monthTotals(transactions, month = monthKey()) {
  const items = transactions.filter(t => monthKey(t.date) === month);
  const total = test => sum(items.filter(test), t => t.amount);
  const income = total(t => t.type === 'income' && t.category !== FROM_SAVINGS);
  const expense = total(t => t.type === 'expense' && t.category !== 'Savings');
  // Below zero when more came out of savings than went in.
  const saved = total(t => t.type === 'expense' && t.category === 'Savings') - total(t => t.type === 'income' && t.category === FROM_SAVINGS);
  const byCategory = {};
  for (const t of items) {
    if (t.type !== 'expense' || t.category === 'Savings') continue;
    const key = t.category || 'Other';
    byCategory[key] = (byCategory[key] || 0) + (Number(t.amount) || 0);
  }
  if (saved > 0) byCategory.Savings = saved;
  return { income, expense, saved, net: income - expense - saved, byCategory, count: items.length };
}

export const balance = transactions => sum(transactions, signed);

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

const NEEDS = ['Housing', 'Groceries', 'Utilities', 'Transport', 'Health', 'Education'];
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
  return EXPENSE_CATEGORIES.filter(c => !taken.has(c)).map(category => {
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
    return { ...b, spent, limit, remaining: limit - spent, ratio: limit > 0 ? spent / limit : 0, over: spent > limit };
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
