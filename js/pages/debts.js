import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError, toast } from '../ui.js';
import { fmtDate, fmtMoney, fmtMonth, plural, sum, todayKey, uid } from '../util.js';
import { categoryList, FROM_SAVINGS } from '../logic/money.js';
import { chainKey } from '../logic/insights.js';
import { debtProgress, monthIn, payoff, typeFor } from '../logic/debts.js';
import { refresh } from '../app.js';
import { openFromParams, pageHeader, panel, primaryButton, removeWithUndo, stat } from './common.js';

let open = null; // the debt whose history is shown
const money = v => fmtMoney(v, store.state.settings.currency);
const MOST_CHOICES = 40;
const progress = debt => debtProgress(debt, store.state.debts, store.state.transactions, todayKey());

/** Shops and people from Wealth to choose from, the ones paid most recently first: key → name. */
function payees(debt) {
  const found = new Map(debt?.match ? [[debt.match, debt.matchName || debt.match]] : []);
  const type = debt ? typeFor(debt) : 'expense';
  for (const t of [...store.state.transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
    if (t.type !== type || !t.note || t.category === 'Savings' || t.category === FROM_SAVINGS) continue;
    const key = chainKey(t.note);
    if (!found.has(key)) found.set(key, t.note);
    if (found.size > MOST_CHOICES) break;
  }
  return found;
}

function edit(debt, way = 'owe') {
  const owed = (debt?.way || way) === 'owed';
  const p = debt && progress(debt);
  const choices = payees(debt || { way });
  openForm({
    title: debt ? 'Edit debt' : owed ? 'Someone owes me' : 'New debt',
    fields: [
      { name: 'name', label: owed ? 'Who owes you?' : 'What or who do you owe?', required: true, placeholder: owed ? 'e.g. Sam' : 'e.g. Car loan, store card' },
      { name: 'balance', label: 'Left to pay today', type: 'number', min: 0, step: 0.01, required: true, half: true, placeholder: '0.00', hint: debt ? 'Copy it from your latest statement to correct it.' : '' },
      { name: 'payment', label: owed ? 'They pay each month' : 'You pay each month', type: 'number', min: 0, step: 0.01, half: true, placeholder: '0.00' },
      { name: 'rate', label: 'Interest a year (%)', type: 'number', min: 0, max: 400, step: 'any', half: true, hint: 'On your statement or contract. Leave empty if there is none.' },
      { name: 'match', label: 'Payments in Wealth', type: 'select', options: { '': 'I add them myself', ...Object.fromEntries([...choices].map(([key, name]) => [`k:${key}`, name])) }, hint: 'Choose what it is called on your statement, and new payments count by themselves from tomorrow on.' },
    ],
    values: debt ? { ...debt, balance: p.left, match: debt.match ? `k:${debt.match}` : '' } : {},
    submitLabel: debt ? 'Save' : 'Add',
    onSubmit: (data, form) => {
      const match = data.match.slice(2) || null;
      const other = match && store.state.debts.find(d => d.id !== debt?.id && d.match === match);
      if (other) return fieldError(form, 'match', `These payments already count for ${other.name}.`);
      if (!debt && !data.balance) return fieldError(form, 'balance', 'Enter how much is left.');
      const record = { name: data.name, payment: data.payment, rate: data.rate, match, matchName: match ? choices.get(match) : null };
      // A corrected balance is a new start: what was paid before is already in it.
      const start = { balance: data.balance, from: todayKey(), at: new Date().toISOString() };
      if (!debt) store.add('debts', { ...record, ...start, first: data.balance, way, adds: [] });
      else store.update('debts', debt.id, data.balance === p.left ? record : { ...record, ...start, first: Math.max(debt.first || 0, data.balance) });
      return undefined;
    },
    onDelete: debt ? () => removeWithUndo('debts', debt.id, `“${debt.name}”`) : null,
  });
}

function pay(debt) {
  const owed = debt.way === 'owed';
  const type = typeFor(debt);
  const p = progress(debt);
  openForm({
    title: debt.name,
    fields: [
      { name: 'amount', label: owed ? 'They paid' : 'You paid', type: 'number', min: 0.01, step: 0.01, required: true, half: true, placeholder: '0.00' },
      { name: 'date', label: 'Date', type: 'date', required: true, half: true },
      { name: 'as', label: 'In Wealth', type: 'select', options: { '': 'Do not add it there', ...Object.fromEntries(categoryList(type, store.state.money.categories).filter(c => c !== 'Savings' && c !== FROM_SAVINGS).map(c => [`c:${c}`, `Add it as ${owed ? 'income' : 'an expense'}: ${c}`])) }, hint: 'Do not add it if it is in Wealth already, or comes in with your next bank statement.' },
    ],
    values: { date: todayKey(), amount: debt.payment ? Math.min(debt.payment, p.left) || '' : '' },
    submitLabel: 'Save',
    onSubmit: (data, form) => {
      if (data.date > todayKey()) return fieldError(form, 'date', 'Choose today or an earlier day.');
      if (data.date < debt.from) return fieldError(form, 'date', `You entered what was left on ${fmtDate(debt.from)}, so earlier payments are already in it.`);
      const at = new Date().toISOString();
      if (data.as) store.add('transactions', { type, amount: data.amount, category: data.as.slice(2), note: debt.name, date: data.date, debt: debt.id, photos: [] });
      else store.update('debts', debt.id, d => ({ adds: [...(d.adds || []), { id: uid(), date: data.date, amount: data.amount, at }] }));
      if (!p.done && progress(store.find('debts', debt.id)).done) toast(owed ? `${debt.name} has paid everything back.` : `${debt.name} is paid off. Well done!`, { timeout: 8000 });
      return undefined;
    },
  });
}

const howLong = months => (months < 12 ? plural(months, 'month') : `${plural(Math.floor(months / 12), 'year')}${months % 12 ? ` and ${plural(months % 12, 'month')}` : ''}`);
const plan = (list, options) => payoff(list.map(({ debt, p }) => ({ id: debt.id, left: p.left, rate: debt.rate, payment: debt.payment })), options);

function outlook(debt, p) {
  const today = todayKey();
  if (p.done) return debt.way === 'owed' ? 'Everything is paid back.' : 'Paid off. Well done!';
  if (!debt.payment) return debt.way === 'owed' ? 'Add what they pay each month to see when it is done.' : 'Add what you pay each month to see when it is done.';
  const end = plan([{ debt, p }]);
  if (!end) return `${money(debt.payment)} a month does not cover the interest, so this debt does not get smaller.`;
  return `At ${money(debt.payment)} a month it is paid off in ${howLong(end.months)}, around ${fmtMonth(monthIn(today, end.months))}.${end.interest ? ` That includes about ${money(end.interest)} in interest.` : ''}`;
}

export const debtRow = (debt, p) => html`<div class="cat-head"><strong>${debt.name}</strong><span class="small muted">${p.done ? 'paid off' : `${debt.rate ? 'about ' : ''}${money(p.left)} left`}</span></div>
  ${bar(p.share, { tone: p.done ? 'good' : '', label: `${debt.name}: ${p.share}% paid` })}`;

/** The debts on the Wealth page. */
export function debtsPanel(state) {
  const list = state.debts.filter(d => d.way !== 'owed').map(debt => ({ debt, p: progress(debt) })).filter(x => !x.p.done);
  return list.length ? panel('Debts', html`<ul class="budget-list">${list.slice(0, 4).map(({ debt, p }) => html`<li>${debtRow(debt, p)}</li>`)}</ul>`, { sub: `${money(sum(list, x => x.p.left))} to pay back`, action: html`<a class="btn sm" href="#/debts">Open</a>` }) : '';
}

function planPanel(list) {
  const { debtExtra } = store.state.money;
  const extra = Math.max(0, Number(debtExtra) || 0);
  if (!list.length || !(sum(list, x => Number(x.debt.payment) || 0) + extra)) return '';
  const today = todayKey();
  const now = plan(list);
  const many = list.length > 1;
  const ways = many ? [['small', 'Smallest debt first'], ['rate', 'Highest interest first']] : [['small', extra ? 'With the extra' : '']];
  const line = (title, sub, r) => html`<li><span><strong>${title}</strong>${sub ? html`<span class="muted small goal-sub">${sub}</span>` : ''}</span><span class="debt-end">${r ? html`<strong>${fmtMonth(monthIn(today, r.months))}</strong><span class="muted small goal-sub">${r.interest ? `about ${money(r.interest)} interest` : 'no interest'}</span>` : html`<span class="small warn-text">never at this pace</span>`}</span></li>`;
  const names = r => r?.order.map(o => list.find(x => x.debt.id === o.id).debt.name).join(', ');
  return panel('When will it all be paid?', html`
    <label class="field debt-extra"><span>Extra you could pay each month</span><input type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${extra || ''}" placeholder="0" data-change="extra" data-focus-key="debt-extra"></label>
    <ul class="plain-list">${line('Only the monthly payments', '', now)}${ways.filter(([, t]) => t).map(([order, title]) => { const r = plan(list, { order, extra }); return line(title, many && r ? `Done in this order: ${names(r)}` : '', r); })}</ul>
    <p class="muted small">${many ? 'In the last two, the extra goes to one debt at a time. When that is done, its payment goes to the next one. ' : ''}These are estimates: banks work out interest in their own way, and fees are not in here.</p>`);
}

export default {
  title: 'Debts',
  leave() { open = null; },
  render({ state }) {
    const list = state.debts.map(debt => ({ debt, p: progress(debt) })).sort((a, b) => a.p.done - b.p.done || b.p.left - a.p.left);
    const header = actions => pageHeader({ eyebrow: 'Progress', title: 'Debts', subtitle: 'What is left to pay back, and when it is done.', actions });
    if (!list.length) return html`${header()}${empty({ iconName: 'wallet', title: 'Keep track of what you owe', text: 'Add a loan, a store card or money you borrowed. Nexus shows what is left and when it will be paid off.', action: { id: 'add', label: 'Add a debt' } })}<div class="center"><button class="btn" data-action="add-owed">${icon('plus')} Someone owes me</button></div>`;
    const mine = list.filter(x => x.debt.way !== 'owed');
    const theirs = list.filter(x => x.debt.way === 'owed');
    const openMine = mine.filter(x => !x.p.done);
    const end = openMine.length ? plan(openMine) : null;
    const card = ({ debt, p }) => {
      const byName = debt.match && !p.done;
      return html`<section class="panel goal">
        ${debtRow(debt, p)}
        <p class="small">${outlook(debt, p)}</p>
        ${byName ? html`<p class="muted small">${icon('bank')} Payments ${debt.way === 'owed' ? 'from' : 'to'} ${debt.matchName} count by themselves.</p>` : ''}
        <div class="panel-actions">${p.done ? '' : html`<button class="btn sm primary" data-action="pay" data-id="${debt.id}">${icon('plus')} ${debt.way === 'owed' ? 'They paid' : 'I paid'}</button>`}<button class="btn sm" data-action="edit" data-id="${debt.id}">${icon('edit')} Edit</button>${p.moves.length ? html`<button class="btn sm" data-action="history" data-id="${debt.id}" aria-expanded="${open === debt.id}">${open === debt.id ? 'Hide' : 'History'}</button>` : ''}</div>
        ${open === debt.id && p.moves.length ? html`<ul class="plain-list goal-history">${p.moves.slice(0, 40).map(m => html`<li>
          <span>${m.byHand ? 'Added by hand' : m.note}<span class="muted small goal-sub">${fmtDate(m.date)}</span></span>
          <span class="goal-move"><strong class="good-text">${money(m.amount)}</strong><button class="icon-btn" data-action="${m.byHand ? 'undo-add' : 'not-this'}" data-id="${m.id}" data-debt="${debt.id}" aria-label="${m.byHand ? 'Remove' : 'Not for this debt'}">${icon('x')}</button></span></li>`)}</ul>
          <p class="muted small">${money(p.paid)} paid since ${fmtDate(debt.from)}${p.interest ? `, and about ${money(p.interest)} interest was added` : ''}.${p.moves.length > 40 ? ' The latest 40 are shown.' : ''}</p>` : ''}
      </section>`;
    };
    return html`${header(primaryButton('add', 'New debt'))}
      <div class="stats">
        ${mine.length ? stat('You owe', money(sum(mine, x => x.p.left)), openMine.length ? `${money(sum(openMine, x => Number(x.debt.payment) || 0))} a month` : 'all paid off') : ''}
        ${openMine.length ? stat('All paid off', end ? fmtMonth(monthIn(todayKey(), end.months)) : '–', end ? 'at this pace' : 'add your monthly payments') : ''}
        ${theirs.length ? stat('Owed to you', money(sum(theirs, x => x.p.left)), '', 'good') : ''}
      </div>
      ${mine.length ? html`<div class="goal-list">${mine.map(card)}</div>` : ''}
      ${planPanel(openMine)}
      ${theirs.length ? html`<h2 class="group-title debt-group">Owed to you</h2><div class="goal-list">${theirs.map(card)}</div>` : ''}
      <button class="btn sm debt-more" data-action="add-owed">${icon('plus')} Someone owes me</button>`;
  },
  mount(root, { params }) { openFromParams(params, 'debts', d => edit(d)); },
  actions: {
    add: () => edit(),
    'add-owed': () => edit(null, 'owed'),
    edit: el => edit(store.find('debts', el.dataset.id)),
    pay: el => pay(store.find('debts', el.dataset.id)),
    history: el => { open = open === el.dataset.id ? null : el.dataset.id; refresh(); },
    extra: el => store.setMoney({ debtExtra: Math.max(0, Number(el.value) || 0) }),
    'undo-add': el => {
      const { adds } = store.find('debts', el.dataset.debt);
      store.update('debts', el.dataset.debt, { adds: adds.filter(a => a.id !== el.dataset.id) });
      toast('Removed.', { actionLabel: 'Undo', onAction: () => store.update('debts', el.dataset.debt, { adds }) });
    },
    'not-this': el => {
      const { debt } = store.find('transactions', el.dataset.id);
      store.update('transactions', el.dataset.id, { debt: 'none' });
      toast('It no longer counts for this debt.', { actionLabel: 'Undo', onAction: () => store.update('transactions', el.dataset.id, { debt }) });
    },
  },
};
