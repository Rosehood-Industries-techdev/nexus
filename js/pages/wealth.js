import { store } from '../store.js';
import { html, icon, empty, openForm, bar, barChart, toast } from '../ui.js';
import { uid, plural, todayKey, monthKey, addMonths, fmtMonth, fmtMoney, fmtDate, parseKey, matches } from '../util.js';
import { categoryList, BUDGET_KINDS, monthTotals, balance, cashflow, budgetProgress, rule503020, suggestBudgets, usualKind } from '../logic/money.js';
import { chainKey } from '../logic/insights.js';
import { comingUp, insightPanels } from './insights.js';
import { cashNow } from '../logic/bills.js';
import { goalProgress } from '../logic/goals.js';
import { goalRow } from './goals.js';
import { budgetAlerts, crossed } from '../logic/budgets.js';
import { planSummary } from './payday.js';
import { debtsPanel } from './debts.js';
import { askForSupport } from './support.js';
import { openSlip, slipField } from './slips.js';
import { turnOnReminders } from '../reminders.js';
import { categoryOptions, optionTags, watchCategory } from './categories.js';
import { SKIP, betterCategories, misfiledMoves, moveRuleKey, shopKey } from '../logic/statement.js';
import { go, refresh } from '../app.js';
import { pageHeader, primaryButton, stat, panel, removeWithUndo, openFromParams } from './common.js';

let month = null;
let query = '';
let shop = null; // { key, name } when only one shop's payments are shown
const goTo = m => { month = m; shop = null; refresh(); };

const MOVE = { value: SKIP, label: "Between my accounts (don't count)" };
const extras = saved => (saved ? [MOVE] : []);

const txFields = (type, saved, category) => [
  { name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: 0.01, required: true, half: true, placeholder: '0.00' },
  { name: 'category', label: 'Category', type: 'select', options: categoryOptions(type, category, extras(saved)), half: true },
  { name: 'note', label: 'Description', placeholder: type === 'income' ? 'e.g. December pay' : 'e.g. Weekly groceries' },
  { name: 'type', label: 'Type', type: 'select', options: { expense: 'Expense', income: 'Income' }, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
];

/** Takes moves between the user's own accounts out of the totals, and remembers them for the next statement. */
function stopCounting(list) {
  const { transactions, bankRules } = store.state;
  const ids = new Set(list.map(t => t.id));
  const keys = new Set(list.filter(t => t.note).map(t => moveRuleKey(t.type, t.note, t.bank)));
  const now = new Date().toISOString();
  store.replace({ ...store.state, transactions: transactions.filter(t => !ids.has(t.id)), bankRules: [...[...keys].map(key => ({ id: uid(), createdAt: now, key, category: SKIP })), ...bankRules.filter(r => !keys.has(r.key))] });
  toast(`${list.length === 1 ? 'That move is' : `${list.length} moves are`} no longer counted.`, { timeout: 10000, actionLabel: 'Undo',
    onAction: () => store.replace({ ...store.state, transactions: [...list, ...store.state.transactions.filter(t => !ids.has(t.id))], bankRules }) });
}

/** Files the user's own moves as savings in or out, or takes them out if they are neither. */
function fixMoves() {
  const { transactions, bankRules } = store.state;
  const as = new Map(misfiledMoves(transactions, bankRules).map(m => [m.tx.id, m.as]));
  store.replace({ ...store.state, transactions: transactions.filter(t => as.get(t.id) !== SKIP).map(t => (as.has(t.id) ? { ...t, category: as.get(t.id) } : t)) });
  toast(`${plural(as.size, 'move')} corrected.`, { timeout: 10000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, transactions }) });
}

function movesPanel(state, money) {
  const list = misfiledMoves(state.transactions, state.bankRules).map(m => m.tx);
  if (!list.length) return '';
  const one = list.length === 1;
  return html`<section class="panel nudge">
    ${icon('bank')}
    <div><strong>${one ? `${money(list[0].amount)} looks like your own money moving` : `${list.length} payments look like your own money moving`}</strong>
    <p class="muted small">${list.slice(0, 4).map(t => `${t.note} (${fmtDate(t.date)}${one ? '' : `, ${money(t.amount)}`})`).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}. Money moved to or from your own savings should not count as income or spending.</p></div>
    <div class="panel-actions"><button class="btn primary sm" data-action="moves-fix">Correct ${one ? 'it' : 'them'}</button><button class="btn sm" data-action="moves-keep">Leave as is</button></div>
  </section>`;
}

/** Offers to sort payments that Nexus now knows a better category for. */
function sortPanel(state, money) {
  const list = betterCategories(state.transactions, state.bankRules);
  if (!list.length) return '';
  const one = list.length === 1;
  return html`<section class="panel nudge">
    ${icon('spark')}
    <div><strong>${plural(list.length, 'payment')} can get a better category</strong>
    <ul class="muted small sort-list">${list.slice(0, 5).map(({ tx, as }) => html`<li>${tx.note}, ${money(tx.amount)} → <strong>${as}</strong></li>`)}${list.length > 5 ? html`<li>and ${list.length - 5} more</li>` : ''}</ul></div>
    <div class="panel-actions"><button class="btn primary sm" data-action="sort">Sort ${one ? 'it' : 'them'}</button><button class="btn sm" data-action="sort-not">Leave as is</button></div>
  </section>`;
}
function sortOthers() {
  const { transactions, bankRules } = store.state;
  const as = new Map(betterCategories(transactions, bankRules).map(s => [s.tx.id, s.as]));
  store.replace({ ...store.state, transactions: transactions.map(t => (as.has(t.id) ? { ...t, category: as.get(t.id) } : t)) });
  toast(`${plural(as.size, 'payment')} sorted.`, { timeout: 10000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, transactions }) });
}

/** The line under a budget, and in the message after an expense: what is left, and what that means per day. */
export function alertText(a, money) {
  if (a.level === 'over') return `${money(-a.left)} over your budget of ${money(a.limit)}.`;
  if (a.level === 'coming') return `${money(a.left)} left, but ${money(a.coming)} in regular payments is still to come this month.`;
  return `${money(a.left)} of ${money(a.limit)} left. ${a.perDay ? `That is ${money(a.perDay)} a day until the end of the month.` : ''}`;
}
/** Says so when the payment that was just saved uses up most of a budget. */
export function warnBudget(before, category) {
  const alert = crossed(before, store.state, category, todayKey());
  if (alert) toast(`${category}: ${alertText(alert, v => fmtMoney(v, store.state.settings.currency))}`, { timeout: 8000 });
}

export function editTx(tx, defaults = {}) {
  const type = defaults.type || 'expense';
  // Start on the category used last, which is often the right one.
  const last = store.state.transactions.find(t => t.type === type)?.category;
  const values = tx || { type, date: month && month !== monthKey() ? `${month}-01` : todayKey(), category: last || (type === 'income' ? 'Salary' : 'Groceries'), ...defaults };
  let keepSlips = null;
  let saving = false;
  const result = openForm({
    openMore: !!tx || values.date !== todayKey(),
    title: tx ? 'Edit transaction' : values.type === 'income' ? 'Add income' : 'Add expense',
    fields: txFields(values.type, !!tx, values.category),
    values,
    submitLabel: tx ? 'Save' : 'Add',
    onSubmit: async data => {
      if (saving) return false; // a second tap while a photo is being kept
      if (data.category === SKIP) { stopCounting([tx]); return undefined; }
      saving = true;
      let photos;
      try { photos = await keepSlips(); } catch { toast('The photo could not be saved. Your device may be full.', { timeout: 7000 }); return false; } finally { saving = false; }
      const before = store.state;
      if (tx) store.update('transactions', tx.id, { ...data, photos });
      else store.add('transactions', { ...data, photos });
      if (data.type === 'expense') warnBudget(before, data.category);
      return undefined;
    },
    onDelete: tx ? () => removeWithUndo('transactions', tx.id, 'Transaction') : null,
  });
  // Switching between income and expense swaps the category list.
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  keepSlips = slipField(tx?.photos);
  const types = dialog.querySelector('[name="type"]');
  const categories = dialog.querySelector('[name="category"]');
  const changed = watchCategory(categories, () => types.value, extras(!!tx));
  types.addEventListener('change', () => { categories.innerHTML = optionTags(categoryOptions(types.value, null, extras(!!tx))).join(''); changed(); });
  return result;
}

export const addMoney = type => editTx(null, { type, date: todayKey() });

function editBudget(budget) {
  const used = new Set(store.state.budgets.map(b => b.category));
  const options = categoryList('expense', store.state.money.categories).filter(c => !used.has(c) || c === budget?.category);
  if (!options.length) return;
  openForm({
    title: budget ? `Edit budget · ${budget.category}` : 'Set a monthly budget',
    fields: [
      { name: 'category', label: 'Category', type: 'select', options, half: true },
      { name: 'limit', label: 'Monthly limit', type: 'number', min: 1, step: 1, required: true, half: true },
      { name: 'kind', label: 'Type of spending', type: 'select', options: BUDGET_KINDS, hint: 'Used to compare your spending with the 50/30/20 rule.' },
    ],
    values: budget || { category: options[0], kind: usualKind(options[0]) },
    submitLabel: budget ? 'Save' : 'Set budget',
    onSubmit: data => { budget ? store.update('budgets', budget.id, data) : store.add('budgets', data); },
    onDelete: budget ? () => removeWithUndo('budgets', budget.id, 'Budget') : null,
  });
}

/** One amount per category, filled in from real spending. Nothing is set until the user agrees. */
function reviewSuggestions() {
  const ideas = suggestBudgets(store.state.budgets, store.state.transactions);
  if (!ideas.length) return;
  const cur = store.state.settings.currency;
  openForm({
    title: 'Budgets from your spending',
    fields: ideas.map((s, i) => ({ name: s.category, label: s.category, type: 'number', min: 1, step: 'any', half: true, value: s.limit, hint: `Usually ${fmtMoney(s.usual, cur)} a month.${i ? '' : ' Clear an amount to skip it.'}` })),
    submitLabel: 'Set budgets',
    onSubmit: data => {
      const added = ideas.filter(s => data[s.category]).map(s => ({ id: uid(), createdAt: new Date().toISOString(), category: s.category, limit: data[s.category], kind: s.kind }));
      if (!added.length) return;
      store.replace({ ...store.state, budgets: [...store.state.budgets, ...added] });
      const ids = new Set(added.map(b => b.id));
      toast(`${plural(added.length, 'budget')} set.`, { timeout: 8000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, budgets: store.state.budgets.filter(b => !ids.has(b.id)) }) });
    },
  });
}

function editCash() {
  const { cash } = store.state.money;
  const now = cashNow(cash, store.state.transactions, todayKey());
  openForm({
    title: 'What is in your account?',
    fields: [{ name: 'amount', label: 'Balance now', type: 'number', step: 0.01, required: true, inputmode: 'text', hint: 'Copy it from your bank\'s app. It stays on this device, and Nexus takes off what you log from now on.' }],
    values: { amount: now === null ? '' : Math.round(now * 100) / 100 },
    onSubmit: data => { store.setMoney({ cash: { amount: data.amount, date: todayKey(), at: new Date().toISOString() } }); },
    onDelete: cash ? () => { store.setMoney({ cash: null }); } : null,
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
    const held = state.money.cash?.held || 0;
    const inAccount = cashNow(state.money.cash, state.transactions, todayKey());
    const ideas = suggestBudgets(state.budgets, state.transactions);
    const maxCat = categories[0]?.[1] || 1;
    const alerts = new Map(m === monthKey() ? budgetAlerts(state, todayKey()).map(a => [a.category, a]) : []);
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
      ${movesPanel(state, money) || sortPanel(state, money)}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous month">${icon('left')}</button>
        <strong>${fmtMonth(m)}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next month" ${m >= monthKey() ? 'disabled' : ''}>${icon('right')}</button>
        ${m !== monthKey() ? html`<button class="btn sm" data-action="this-month">This month</button>` : ''}
      </div>
      ${m === monthKey() ? planSummary(state) : ''}
      <div class="stats">
        ${stat('Income', money(totals.income), '', 'good')}
        ${stat('Spending', money(totals.expense))}
        ${totals.saved ? stat(totals.saved > 0 ? 'Saved' : 'From savings', money(Math.abs(totals.saved)), totals.saved > 0 ? 'put away, less what you took out' : 'taken out, less what you put away') : ''}
        ${stat('Left over', money(totals.net), totals.income && totals.saved >= 0 ? `${Math.round((totals.net / totals.income) * 100)}% of income` : '', totals.net < 0 ? 'bad' : '')}
        ${state.money.cash ? stat('In your account', money(inAccount), m === monthKey() ? `${held ? `${money(held)} more is kept aside by the bank. ` : ''}${money(inAccount + held - totals.net)} at the start of the month` : 'today') : stat('Balance', money(balance(state.transactions)), 'everything logged')}
      </div>
      <div class="grid-2-1">
        ${panel('Cash flow', barChart(flow.map(f => ({ ...f, label: parseKey(`${f.month}-01`).toLocaleDateString(undefined, { month: 'short' }) })), [{ key: 'income', label: 'Income', cls: 'good' }, { key: 'expense', label: 'Spending', cls: 'spend' }], { height: 170, format: money }), { sub: 'Last 6 months' })}
        ${panel('Where it went', categories.length ? html`<ul class="cat-list">${categories.map(([c, v]) => html`<li>
            <div class="cat-head"><span>${c}</span><span class="small">${money(v)}</span></div>${bar((v / maxCat) * 100)}</li>`)}</ul>`
          : html`<p class="muted small">No spending this month.</p>`)}
      </div>
      ${m === monthKey() && state.goals.length ? panel('Savings goals', html`<ul class="budget-list">${state.goals.slice(0, 4).map(g => html`<li>${goalRow(g, goalProgress(g, state.goals, state.transactions, todayKey()))}</li>`)}</ul>`, { action: html`<a class="btn sm" href="#/goals">Open</a>` }) : ''}
      ${m === monthKey() ? debtsPanel(state) : ''}
      ${m === monthKey() ? comingUp(state, money) : ''}
      ${insightPanels(state.transactions, m, money, state.money.hidden)}
      <div class="grid-2-1">
        ${panel('Budgets', html`${budgets.length ? html`<ul class="budget-list">${budgets.map(b => html`<li>
            <div class="cat-head">
              <button class="link" data-action="budget" data-id="${b.id}">${b.category}</button>
              <span class="small ${b.over ? 'bad-text' : 'muted'}">${money(b.spent)} of ${money(b.limit)}</span>
            </div>
            ${bar(b.ratio * 100, { tone: b.over ? 'bad' : b.ratio > 0.85 ? 'warn' : 'good' })}
            ${alerts.has(b.category) && !b.over ? html`<span class="small warn-text">${alertText(alerts.get(b.category), money)}</span>` : ''}
            <span class="small muted">${b.over ? `${money(-b.remaining)} over` : `${money(b.remaining)} left`} · ${BUDGET_KINDS[b.kind] || 'Want'}</span>
          </li>`)}</ul>` : html`<p class="muted small">Set a monthly limit for categories you want to keep in check.</p>`}${ideas.length ? html`<button class="btn sm budget-ideas" data-action="suggest">${icon('spark')} Suggest from my spending</button>` : ''}`,
          { action: state.budgets.length < categoryList('expense', state.money.categories).length ? html`<button class="btn sm" data-action="new-budget">${icon('plus')} Budget</button>` : '' })}
        ${panel('50/30/20 check', totals.income ? html`<ul class="rule-list">${rule.map(r => html`<li>
            <div class="cat-head"><span>${r.label}s <span class="muted small">target ${r.targetPct}%</span></span><span class="small"><strong>${r.actualPct}%</strong></span></div>
            ${bar(r.targetPct ? (r.actualPct / r.targetPct) * 100 : 0, { tone: r.kind === 'saving' ? (r.actualPct >= r.targetPct ? 'good' : 'warn') : r.actualPct > r.targetPct ? 'warn' : 'good' })}
          </li>`)}</ul><p class="muted small">A common guide: about half of income on needs, 30% on wants and 20% saved. Mark budgets as needs, wants or savings to sort your spending.</p>`
          : html`<p class="muted small">Add this month's income to compare your spending with the 50/30/20 guide.</p>`)}
      </div>
      <div id="transactions"></div>
      ${panel(`Transactions · ${fmtMonth(m)}`, html`
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search transactions" value="${query}" data-input="search" data-focus-key="tx-search" aria-label="Search transactions"></label>
        <button class="link small find-all" data-action="find-all">${query ? `Search all months for “${query}”` : 'Search all months'}</button>
        ${shop ? html`<p class="shop-filter">Only ${shop.name} <button class="btn sm" data-action="all-shops">Show all</button></p>` : ''}
        ${txs.length ? html`<div class="table-wrap"><table class="table tx-table">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${txs.map(t => html`<tr>
            <td class="muted">${fmtDate(t.date)}</td>
            <td>${t.note || t.category}${t.note ? html`<span class="tx-cat muted small">${t.category}</span>` : ''}</td>
            <td><span class="chip">${t.category}</span></td>
            <td class="num ${t.type === 'income' ? 'good-text' : ''}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</td>
            <td class="num tx-actions">${t.photos?.length ? html`<button class="icon-btn" data-action="slip" data-id="${t.id}" aria-label="Look at the slip">${icon('camera')}</button>` : ''}<button class="icon-btn" data-action="edit" data-id="${t.id}" aria-label="Edit transaction">${icon('edit')}</button></td>
          </tr>`)}</tbody></table></div>`
          : html`<p class="muted small pad">No transactions${query ? ' match your search' : shop ? ' at this shop this month' : ' this month'}.</p>`}`)}`;
  },
  mount(root, { params }) {
    if (!params.open) askForSupport();
    openFromParams(params, 'transactions', tx => { month = monthKey(tx.date); refresh(); editTx(tx); });
  },
  actions: {
    expense: () => editTx(null, { type: 'expense' }),
    income: () => editTx(null, { type: 'income' }),
    edit: el => editTx(store.find('transactions', el.dataset.id)),
    slip: el => openSlip(store.find('transactions', el.dataset.id)),
    budget: el => editBudget(store.find('budgets', el.dataset.id)),
    'new-budget': () => editBudget(),
    'moves-fix': () => fixMoves(),
    'moves-keep': () => {
      const { transactions, bankRules } = store.state;
      const keep = new Map(misfiledMoves(transactions, bankRules).map(({ tx }) => [`${tx.type}|${shopKey(tx.note)}`, tx.category || 'Other']));
      const now = new Date().toISOString();
      store.replace({ ...store.state, bankRules: [...[...keep].map(([key, category]) => ({ id: uid(), createdAt: now, key, category })), ...bankRules.filter(r => !keep.has(r.key))] });
    },
    sort: () => sortOthers(),
    'sort-not': () => {
      const { transactions, bankRules } = store.state;
      const keep = new Map(betterCategories(transactions, bankRules).map(({ tx }) => [`${tx.type}|${shopKey(tx.note)}`, tx.category || 'Other']));
      const now = new Date().toISOString();
      store.replace({ ...store.state, bankRules: [...[...keep].map(([key, category]) => ({ id: uid(), createdAt: now, key, category })), ...bankRules.filter(r => !keep.has(r.key))] });
    },
    suggest: () => reviewSuggestions(),
    cash: () => editCash(),
    remind: () => turnOnReminders(),
    'not-bill': el => {
      const { hidden } = store.state.money;
      store.setMoney({ hidden: [...hidden, el.dataset.key] });
      toast('Nexus will not treat this as a regular payment.', { actionLabel: 'Undo', onAction: () => store.setMoney({ hidden }) });
    },
    'show-bills': () => { store.setMoney({ hidden: [] }); },
    search: el => { query = el.value; refresh(); },
    shop: el => { shop = { key: el.dataset.key, name: el.dataset.name }; query = ''; refresh(); document.getElementById('transactions').scrollIntoView({ block: 'start' }); },
    'find-all': () => go('payments', query ? { q: query } : {}),
    'all-shops': () => { shop = null; refresh(); },
    prev: () => goTo(addMonths(month || monthKey(), -1)),
    next: () => { const n = addMonths(month || monthKey(), 1); goTo(n >= monthKey() ? null : n); },
    'this-month': () => goTo(null),
  },
};
