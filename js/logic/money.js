// Money rules: monthly totals, cash flow history and budget progress.
import { monthKey, addMonths, sum } from '../util.js';

export const EXPENSE_CATEGORIES = ['Housing', 'Groceries', 'Dining', 'Transport', 'Utilities', 'Health', 'Shopping', 'Entertainment', 'Subscriptions', 'Education', 'Travel', 'Savings', 'Bank fees', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investments', 'Gifts', 'Other'];
export const BUDGET_KINDS = { need: 'Need', want: 'Want', saving: 'Saving' };
export const RULE_503020 = { need: 50, want: 30, saving: 20 };

const signed = t => (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0);

export function monthTotals(transactions, month = monthKey()) {
  const items = transactions.filter(t => monthKey(t.date) === month);
  const income = sum(items.filter(t => t.type === 'income'), t => t.amount);
  const expense = sum(items.filter(t => t.type === 'expense'), t => t.amount);
  const byCategory = {};
  for (const t of items) {
    if (t.type !== 'expense') continue;
    const key = t.category || 'Other';
    byCategory[key] = (byCategory[key] || 0) + (Number(t.amount) || 0);
  }
  return { income, expense, net: income - expense, byCategory, count: items.length };
}

export const balance = transactions => sum(transactions, signed);

/** Income and expense for the `count` months ending with `month`, oldest first. */
export function cashflow(transactions, month = monthKey(), count = 6) {
  const months = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const m = addMonths(month, -i);
    const { income, expense } = monthTotals(transactions, m);
    months.push({ month: m, income, expense, net: income - expense });
  }
  return months;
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
