import { store } from '../store.js';
import { html, icon, empty, openForm, bar, barChart } from '../ui.js';
import { todayKey, monthKey, addMonths, fmtMonth, fmtMoney, fmtDate, parseKey, matches } from '../util.js';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, BUDGET_KINDS, monthTotals, balance, cashflow, budgetProgress, rule503020 } from '../logic/money.js';
import { chainKey } from '../logic/insights.js';
import { insightPanels } from './insights.js';
import { refresh } from '../app.js';
import { pageHeader, primaryButton, stat, panel, removeWithUndo, openFromParams } from './common.js';

let month = null;
let query = '';
let shop = null; // { key, name } when only one shop's payments are shown
const goTo = m => { month = m; shop = null; refresh(); };

const txFields = type => [
  { name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: 0.01, required: true, half: true, placeholder: '0.00' },
  { name: 'category', label: 'Category', type: 'select', options: type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES, half: true },
  { name: 'note', label: 'Description', placeholder: type === 'income' ? 'e.g. December pay' : 'e.g. Weekly groceries' },
  { name: 'type', label: 'Type', type: 'select', options: { expense: 'Expense', income: 'Income' }, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
];

export function editTx(tx, defaults = {}) {
  const type = defaults.type || 'expense';
  // Start on the category used last, which is often the right one.
  const last = store.state.transactions.find(t => t.type === type)?.category;
  const values = tx || { type, date: month && month !== monthKey() ? `${month}-01` : todayKey(), category: last || (type === 'income' ? 'Salary' : 'Groceries'), ...defaults };
  const result = openForm({
    openMore: !!tx || values.date !== todayKey(),
    title: tx ? 'Edit transaction' : values.type === 'income' ? 'Add income' : 'Add expense',
    fields: txFields(values.type),
    values,
    submitLabel: tx ? 'Save' : 'Add',
    onSubmit: data => { tx ? store.update('transactions', tx.id, data) : store.add('transactions', data); },
    onDelete: tx ? () => removeWithUndo('transactions', tx.id, 'Transaction') : null,
  });
  // Switching between income and expense swaps the category list.
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  dialog?.querySelector('[name="type"]').addEventListener('change', event => {
    const list = event.target.value === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    dialog.querySelector('[name="category"]').innerHTML = list.map(c => `<option>${c}</option>`).join('');
  });
  return result;
}

export const addMoney = type => editTx(null, { type, date: todayKey() });

function editBudget(budget) {
  const used = new Set(store.state.budgets.map(b => b.category));
  const options = EXPENSE_CATEGORIES.filter(c => !used.has(c) || c === budget?.category);
  if (!options.length) return;
  openForm({
    title: budget ? `Edit budget · ${budget.category}` : 'Set a monthly budget',
    fields: [
      { name: 'category', label: 'Category', type: 'select', options, half: true },
      { name: 'limit', label: 'Monthly limit', type: 'number', min: 1, step: 1, required: true, half: true },
      { name: 'kind', label: 'Type of spending', type: 'select', options: BUDGET_KINDS, hint: 'Used to compare your spending with the 50/30/20 rule.' },
    ],
    values: budget || { category: options[0], kind: ['Housing', 'Groceries', 'Utilities', 'Transport', 'Health'].includes(options[0]) ? 'need' : 'want' },
    submitLabel: budget ? 'Save' : 'Set budget',
    onSubmit: data => { budget ? store.update('budgets', budget.id, data) : store.add('budgets', data); },
    onDelete: budget ? () => removeWithUndo('budgets', budget.id, 'Budget') : null,
  });
}

export default {
  title: 'Wealth',
  render({ state }) {
    const cur = state.settings.currency;
    const money = v => fmtMoney(v, cur);
    const m = month || monthKey();
    const totals = monthTotals(state.transactions, m);
    const flow = cashflow(state.transactions, m, 6);
    const budgets = budgetProgress(state.budgets, state.transactions, m);
    const rule = rule503020(state.budgets, state.transactions, m);
    const categories = Object.entries(totals.byCategory).sort((a, b) => b[1] - a[1]);
    const maxCat = categories[0]?.[1] || 1;
    const txs = state.transactions
      .filter(t => monthKey(t.date) === m && matches(query, t.note, t.category) && (!shop || (t.type === 'expense' && t.note && chainKey(t.note) === shop.key)))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));

    const header = pageHeader({
      eyebrow: 'Progress', title: 'Wealth', subtitle: 'Income, spending and budgets, month by month.',
      actions: html`<button class="btn" data-action="income">${icon('plus')} Income</button>${primaryButton('expense', 'Expense')}`,
    });
    if (!state.transactions.length && !state.budgets.length) {
      return html`${header}${empty({ iconName: 'wallet', title: 'Get a clear view of your money', text: 'Add your income and a few expenses, then set budgets for the categories that matter.', action: { id: 'expense', label: 'Add your first expense' } })}
        <div class="center"><button class="btn" data-action="income">${icon('plus')} Add income</button> <a class="btn" href="#/statements">${icon('bank')} Use a bank statement</a></div>`;
    }

    return html`
      ${header}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous month">${icon('left')}</button>
        <strong>${fmtMonth(m)}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next month" ${m >= monthKey() ? 'disabled' : ''}>${icon('right')}</button>
        ${m !== monthKey() ? html`<button class="btn sm" data-action="this-month">This month</button>` : ''}
      </div>
      <div class="stats">
        ${stat('Income', money(totals.income), '', 'good')}
        ${stat('Spending', money(totals.expense))}
        ${stat('Left over', money(totals.net), totals.income ? `${Math.round((totals.net / totals.income) * 100)}% of income` : '', totals.net < 0 ? 'bad' : '')}
        ${stat('Balance', money(balance(state.transactions)), 'all time')}
      </div>
      <div class="grid-2-1">
        ${panel('Cash flow', barChart(flow.map(f => ({ ...f, label: parseKey(`${f.month}-01`).toLocaleDateString(undefined, { month: 'short' }) })), [{ key: 'income', label: 'Income', cls: 'good' }, { key: 'expense', label: 'Spending', cls: 'spend' }], { height: 170, format: money }), { sub: 'Last 6 months' })}
        ${panel('Where it went', categories.length ? html`<ul class="cat-list">${categories.map(([c, v]) => html`<li>
            <div class="cat-head"><span>${c}</span><span class="small">${money(v)}</span></div>${bar((v / maxCat) * 100)}</li>`)}</ul>`
          : html`<p class="muted small">No spending this month.</p>`)}
      </div>
      ${insightPanels(state.transactions, m, money)}
      <div class="grid-2-1">
        ${panel('Budgets', budgets.length ? html`<ul class="budget-list">${budgets.map(b => html`<li>
            <div class="cat-head">
              <button class="link" data-action="budget" data-id="${b.id}">${b.category}</button>
              <span class="small ${b.over ? 'bad-text' : 'muted'}">${money(b.spent)} of ${money(b.limit)}</span>
            </div>
            ${bar(b.ratio * 100, { tone: b.over ? 'bad' : b.ratio > 0.85 ? 'warn' : 'good' })}
            <span class="small muted">${b.over ? `${money(-b.remaining)} over` : `${money(b.remaining)} left`} · ${BUDGET_KINDS[b.kind] || 'Want'}</span>
          </li>`)}</ul>` : html`<p class="muted small">Set a monthly limit for categories you want to keep in check.</p>`,
          { action: state.budgets.length < EXPENSE_CATEGORIES.length ? html`<button class="btn sm" data-action="new-budget">${icon('plus')} Budget</button>` : '' })}
        ${panel('50/30/20 check', totals.income ? html`<ul class="rule-list">${rule.map(r => html`<li>
            <div class="cat-head"><span>${r.label}s <span class="muted small">target ${r.targetPct}%</span></span><span class="small"><strong>${r.actualPct}%</strong></span></div>
            ${bar(r.targetPct ? (r.actualPct / r.targetPct) * 100 : 0, { tone: r.kind === 'saving' ? (r.actualPct >= r.targetPct ? 'good' : 'warn') : r.actualPct > r.targetPct ? 'warn' : 'good' })}
          </li>`)}</ul><p class="muted small">A common guide: about half of income on needs, 30% on wants and 20% saved. Mark budgets as needs, wants or savings to sort your spending.</p>`
          : html`<p class="muted small">Add this month's income to compare your spending with the 50/30/20 guide.</p>`)}
      </div>
      <div id="transactions"></div>
      ${panel(`Transactions · ${fmtMonth(m)}`, html`
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search transactions" value="${query}" data-input="search" data-focus-key="tx-search" aria-label="Search transactions"></label>
        ${shop ? html`<p class="shop-filter">Only ${shop.name} <button class="btn sm" data-action="all-shops">Show all</button></p>` : ''}
        ${txs.length ? html`<div class="table-wrap"><table class="table tx-table">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${txs.map(t => html`<tr>
            <td class="muted">${fmtDate(t.date)}</td>
            <td>${t.note || t.category}${t.note ? html`<span class="tx-cat muted small">${t.category}</span>` : ''}</td>
            <td><span class="chip">${t.category}</span></td>
            <td class="num ${t.type === 'income' ? 'good-text' : ''}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</td>
            <td class="num"><button class="icon-btn" data-action="edit" data-id="${t.id}" aria-label="Edit transaction">${icon('edit')}</button></td>
          </tr>`)}</tbody></table></div>`
          : html`<p class="muted small pad">No transactions${query ? ' match your search' : shop ? ' at this shop this month' : ' this month'}.</p>`}`)}`;
  },
  mount(root, { params }) {
    openFromParams(params, 'transactions', tx => { month = monthKey(tx.date); refresh(); editTx(tx); });
  },
  actions: {
    expense: () => editTx(null, { type: 'expense' }),
    income: () => editTx(null, { type: 'income' }),
    edit: el => editTx(store.find('transactions', el.dataset.id)),
    budget: el => editBudget(store.find('budgets', el.dataset.id)),
    'new-budget': () => editBudget(),
    search: el => { query = el.value; refresh(); },
    shop: el => { shop = { key: el.dataset.key, name: el.dataset.name }; query = ''; refresh(); document.getElementById('transactions').scrollIntoView({ block: 'start' }); },
    'all-shops': () => { shop = null; refresh(); },
    prev: () => goTo(addMonths(month || monthKey(), -1)),
    next: () => { const n = addMonths(month || monthKey(), 1); goTo(n >= monthKey() ? null : n); },
    'this-month': () => goTo(null),
  },
};
