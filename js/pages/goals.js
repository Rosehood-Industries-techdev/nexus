import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError, toast } from '../ui.js';
import { fmtDate, fmtMoney, pct, plural, sum, todayKey, uid } from '../util.js';
import { goalProgress, savedBy, unsorted } from '../logic/goals.js';
import { refresh } from '../app.js';
import { openFromParams, pageHeader, panel, primaryButton, removeWithUndo, stat } from './common.js';

let open = null; // the goal whose history is shown
const money = v => fmtMoney(v, store.state.settings.currency);

function edit(goal) {
  const { goals } = store.state;
  const other = goals.find(g => g.auto && g.id !== goal?.id);
  openForm({
    title: goal ? 'Edit goal' : 'New savings goal',
    fields: [
      { name: 'name', label: 'What are you saving for?', required: true, placeholder: 'e.g. Holiday, emergency fund' },
      { name: 'target', label: 'How much do you need?', type: 'number', min: 1, step: 0.01, required: true, half: true },
      { name: 'by', label: 'By when?', type: 'date', half: true, hint: 'Leave empty if there is no rush.' },
      { name: 'start', label: goal ? `Already saved on ${fmtDate(goal.from)}` : 'Already saved', type: 'number', min: 0, step: 0.01, half: true, placeholder: '0.00' },
      { name: 'auto', label: 'Savings payments in Wealth', type: 'select', options: { yes: 'Count for this goal', '': 'I choose each time' }, half: true, hint: other ? `They count for ${other.name} now.` : 'From tomorrow on, money in and out of your savings changes this goal by itself.' },
    ],
    values: goal ? { ...goal, auto: goal.auto ? 'yes' : '' } : { auto: other ? '' : 'yes' },
    submitLabel: goal ? 'Save' : 'Set goal',
    onSubmit: (data, form) => {
      if (data.by && data.by <= todayKey() && data.by !== goal?.by) return fieldError(form, 'by', 'Choose a day in the future.');
      const auto = data.auto === 'yes';
      const record = { ...data, auto, start: data.start || 0 };
      const rest = auto ? goals.map(g => ({ ...g, auto: false })) : goals; // only one goal can take them all
      store.replace({ ...store.state, goals: goal ? rest.map(g => (g.id === goal.id ? { ...g, ...record } : g)) : [{ id: uid(), createdAt: new Date().toISOString(), from: todayKey(), adds: [], ...record }, ...rest] });
    },
    onDelete: goal ? () => removeWithUndo('goals', goal.id, 'Goal') : null,
  });
}

function addTo(goal) {
  openForm({
    title: goal.name,
    fields: [
      { name: 'way', label: 'What happened?', type: 'select', options: { in: 'I put money away', out: 'I took money out' }, half: true },
      { name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: 0.01, required: true, half: true, placeholder: '0.00' },
      { name: 'date', label: 'Date', type: 'date', required: true, hint: 'For cash and other money that is not in Wealth. Savings payments that are in Wealth already count there, so do not add them again.' },
    ],
    values: { way: 'in', date: todayKey() },
    submitLabel: 'Save',
    onSubmit: (data, form) => {
      if (data.date > todayKey()) return fieldError(form, 'date', 'Choose today or an earlier day.');
      const before = goalProgress(goal, store.state.goals, store.state.transactions, todayKey());
      const updated = store.update('goals', goal.id, g => ({ adds: [...(g.adds || []), { id: uid(), date: data.date, amount: data.way === 'out' ? -data.amount : data.amount }] }));
      if (!before.done && goalProgress(updated, store.state.goals, store.state.transactions, todayKey()).done) toast(`You reached your goal: ${goal.name}!`, { timeout: 8000 });
    },
  });
}

/** What to do or expect next, in one line. */
function outlook(goal, p) {
  if (p.done) return 'You reached this goal!';
  const parts = [];
  if (p.late) parts.push(`The date you picked, ${fmtDate(goal.by)}, has passed.`);
  else if (p.perMonth) parts.push(p.months === 1 ? `${money(p.left)} to go before ${fmtDate(goal.by)}.` : `Put away ${money(p.perMonth)} a month to have it by ${fmtDate(goal.by)}.`);
  if (p.pace !== null) {
    if (p.pace <= 0) parts.push('Nothing was added lately.');
    else if (p.reached) parts.push(`You save about ${money(p.pace)} a month, which gets you there around ${fmtDate(p.reached, { month: 'long', year: 'numeric' })}.`);
  }
  return parts.join(' ') || 'Add a date to see how much to put away each month.';
}

export function goalRow(goal, p) {
  return html`<div class="cat-head"><strong>${goal.name}</strong><span class="small muted">${money(p.saved)} of ${money(p.target)}</span></div>
    ${bar(pct(p.saved, p.target), { tone: p.done ? 'good' : '', label: `${goal.name}: ${pct(p.saved, p.target)}%` })}`;
}

export default {
  title: 'Savings goals',
  leave() { open = null; },
  render({ state }) {
    const { goals, transactions } = state;
    const today = todayKey();
    const header = actions => pageHeader({ eyebrow: 'Progress', title: 'Savings goals', subtitle: 'What you are saving for, and how far you are.', actions });
    if (!goals.length) return html`${header()}${empty({ iconName: 'target', title: 'Save for something', text: 'Pick an amount and a date. Nexus works out how much to put away each month, and counts the savings payments from your statements.', action: { id: 'add', label: 'Set a goal' } })}`;
    const list = goals.map(goal => ({ goal, p: goalProgress(goal, goals, transactions, today) })).sort((a, b) => a.p.done - b.p.done || (a.goal.by || '9').localeCompare(b.goal.by || '9'));
    const loose = unsorted(goals, transactions);
    const monthly = sum(list, x => x.p.perMonth || 0);
    return html`${header(primaryButton('add', 'New goal'))}
      ${loose.length ? panel('Which goal are these for?', html`<ul class="plain-list">${loose.slice(0, 8).map(t => html`<li>
          <span>${t.note || t.category}<span class="muted small goal-sub">${fmtDate(t.date)} · ${savedBy(t) > 0 ? 'saved' : 'taken out'} ${money(t.amount)}</span></span>
          <select data-change="give" data-id="${t.id}" aria-label="Goal for ${t.note || t.category}"><option value="">Choose</option>${goals.map(g => html`<option value="${g.id}">${g.name}</option>`)}<option value="none">No goal</option></select></li>`)}</ul>
          ${loose.length > 8 ? html`<p class="muted small">and ${loose.length - 8} more</p>` : ''}`, { sub: 'Savings payments that are not part of a goal yet.' }) : ''}
      <div class="stats">
        ${stat('Saved for goals', money(sum(list, x => x.p.saved)), `of ${money(sum(list, x => x.p.target))}`)}
        ${monthly ? stat('To put away', money(monthly), 'a month, to be on time') : stat('Goals reached', `${list.filter(x => x.p.done).length} of ${list.length}`)}
      </div>
      <div class="goal-list">${list.map(({ goal, p }) => html`<section class="panel goal">
        ${goalRow(goal, p)}
        <p class="small">${outlook(goal, p)}</p>
        ${goal.auto ? html`<p class="muted small">${icon('bank')} Savings payments in Wealth count for this goal.</p>` : ''}
        <div class="panel-actions"><button class="btn sm primary" data-action="put" data-id="${goal.id}">${icon('plus')} Add money</button><button class="btn sm" data-action="edit" data-id="${goal.id}">${icon('edit')} Edit</button>${p.moves.length ? html`<button class="btn sm" data-action="history" data-id="${goal.id}" aria-expanded="${open === goal.id}">${open === goal.id ? 'Hide' : 'History'}</button>` : ''}</div>
        ${open === goal.id && p.moves.length ? html`<ul class="plain-list goal-history">${p.moves.slice(0, 40).map(m => html`<li>
          <span>${m.byHand ? (m.amount < 0 ? 'Taken out' : 'Added by hand') : m.note}<span class="muted small goal-sub">${fmtDate(m.date)}</span></span>
          <span class="goal-move"><strong class="${m.amount > 0 ? 'good-text' : ''}">${m.amount < 0 ? '−' : '+'}${money(Math.abs(m.amount))}</strong><button class="icon-btn" data-action="${m.byHand ? 'undo-add' : 'not-this'}" data-id="${m.id}" data-goal="${goal.id}" aria-label="${m.byHand ? 'Remove' : 'Not for this goal'}">${icon('x')}</button></span></li>`)}</ul>${p.moves.length > 40 ? html`<p class="muted small">and ${plural(p.moves.length - 40, 'older one')}</p>` : ''}` : ''}
      </section>`)}</div>`;
  },
  mount(root, { params }) { openFromParams(params, 'goals', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('goals', el.dataset.id)),
    put: el => addTo(store.find('goals', el.dataset.id)),
    history: el => { open = open === el.dataset.id ? null : el.dataset.id; refresh(); },
    give: el => { if (el.value) store.update('transactions', el.dataset.id, { goal: el.value }); },
    'undo-add': el => {
      const { adds } = store.find('goals', el.dataset.goal);
      store.update('goals', el.dataset.goal, { adds: adds.filter(a => a.id !== el.dataset.id) });
      toast('Removed.', { actionLabel: 'Undo', onAction: () => store.update('goals', el.dataset.goal, { adds }) });
    },
    'not-this': el => {
      const { goal } = store.find('transactions', el.dataset.id);
      store.update('transactions', el.dataset.id, { goal: 'none' });
      toast('It no longer counts for this goal.', { actionLabel: 'Undo', onAction: () => store.update('transactions', el.dataset.id, { goal }) });
    },
  },
};
