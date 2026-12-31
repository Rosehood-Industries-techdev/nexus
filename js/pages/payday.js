import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError, toast } from '../ui.js';
import { fmtDate, fmtMoney, daysBetween, pct, plural, readNumber, sum, todayKey } from '../util.js';
import { currentPlan, latestPay, paydayNudge, planProgress, proposePlan } from '../logic/budgets.js';
import { pageHeader, panel, primaryButton, stat } from './common.js';

const money = v => fmtMoney(v, store.state.settings.currency);
const MAX_DAYS = 62;

/** First the pay and its dates, then what to do with it. */
async function makePlan(old) {
  const today = todayKey();
  const pay = old ? { amount: old.income, start: old.start, end: old.end } : latestPay(store.state.transactions, today);
  let picked = null;
  await openForm({
    title: old ? 'Change your plan' : 'Plan your pay',
    fields: [
      { name: 'amount', label: 'What came in, after tax?', type: 'number', min: 1, step: 0.01, required: true, hint: pay.amount && !old ? `From your salary on ${fmtDate(pay.start)}.` : '' },
      { name: 'start', label: 'Payday', type: 'date', required: true, half: true },
      { name: 'end', label: 'Next payday', type: 'date', required: true, half: true },
    ],
    values: pay,
    submitLabel: 'Next',
    onSubmit: (data, form) => {
      if (data.end <= data.start || data.end <= today) return fieldError(form, 'end', 'Choose the payday after this one.');
      if (daysBetween(data.start, data.end) > MAX_DAYS) return fieldError(form, 'end', 'Choose a day within two months.');
      picked = data;
    },
  });
  if (picked) share(picked, old);
}

function share(pay, old) {
  const { state } = store;
  const p = proposePlan(state, pay, todayKey());
  const free = pay.amount - p.billTotal;
  const goals = p.goals.map(g => ({ ...g, amount: old?.goals?.[g.id] ?? g.amount }));
  openForm({
    title: `Share out ${money(pay.amount)}`,
    fields: goals.map(g => ({ name: `goal-${g.id}`, label: g.name, type: 'number', min: 0, step: 0.01, half: true, value: g.amount, hint: g.need ? `Needs ${money(g.need)} a month.` : 'No date set, so you choose.' })),
    submitLabel: old ? 'Save plan' : 'Use this plan',
    onSubmit: (data, form) => {
      const amounts = Object.fromEntries(goals.map(g => [g.id, data[`goal-${g.id}`] || 0]));
      if (goals.length && sum(Object.values(amounts)) > Math.max(0, free) + 0.005) return fieldError(form, `goal-${goals[0].id}`, `That is more than the ${money(Math.max(0, free))} left after your bills.`);
      store.setMoney({ plan: { start: pay.start, end: pay.end, income: pay.amount, bills: p.bills.map(({ key, name, amount }) => ({ key, name, amount })), goals: amounts }, planSkipped: null });
      toast('Your plan is ready.');
    },
  });
  // The sums around the savings fields, kept up to date while typing.
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  const body = dialog.querySelector('.dialog-body');
  const above = document.createElement('div');
  above.innerHTML = String(html`<dl class="summary plan-sum"><div><dt>Your pay</dt><dd>${money(pay.amount)}</dd></div><div><dt>${p.bills.length ? plural(p.bills.length, 'bill') : 'Bills'}</dt><dd>${p.billTotal ? `−${money(p.billTotal)}` : money(0)}</dd></div></dl>
    ${p.bills.length ? html`<details class="more"><summary>${icon('right')} See the bills</summary><ul class="plain-list">${p.bills.map(b => html`<li><span>${b.name}<span class="muted small goal-sub">around ${fmtDate(b.date)}</span></span><span class="small">${money(b.amount)}</span></li>`)}</ul></details>` : html`<p class="muted small">Nexus finds your regular bills once it has about three months of payments.</p>`}
    <h3 class="group-title">Put away for your goals</h3>${goals.length ? '' : html`<p class="muted small">You have no savings goals that need money. You can set one under Goals.</p>`}`);
  body.prepend(above);
  const below = document.createElement('div');
  below.setAttribute('aria-live', 'polite');
  body.append(below);
  const show = () => {
    const saving = sum(goals, g => readNumber(dialog.querySelector(`[name="goal-${g.id}"]`).value));
    const left = free - saving;
    const days = Math.max(1, daysBetween(pay.start, pay.end));
    below.innerHTML = String(html`<div class="plan-left ${left < 0 || (p.usual && left < p.usual * 0.95) ? 'warn' : ''}"><span>Left to live on</span><strong>${money(left)}</strong><span class="small">${left > 0 ? `${money(left / days)} a day for ${days} days` : 'Your pay does not cover this.'}</span>
      ${p.usual ? html`<span class="small">${left < p.usual * 0.95 ? `You usually need about ${money(p.usual)} for the rest, so this is ${money(p.usual - left)} short.` : `You usually need about ${money(p.usual)}.`}</span>` : ''}</div>`);
  };
  dialog.addEventListener('input', show);
  show();
}

/** The plan in short, for the Wealth page. */
export function planSummary(state) {
  const today = todayKey();
  const plan = currentPlan(state, today);
  if (!plan) return '';
  const p = planProgress(plan, state, today);
  return html`<section class="panel nudge">${icon('wallet')}<div><strong>${p.left >= 0 ? `${money(p.left)} left until payday` : `${money(-p.left)} over your plan`}</strong>
    <p class="muted small">${p.left > 0 ? `That is ${money(p.perDay)} a day for ${plural(p.daysLeft, 'day')}.` : `Payday is around ${fmtDate(plan.end)}.`}</p></div><a class="btn sm" href="#/payday">Your plan</a></section>`;
}

export default {
  title: 'Payday plan',
  render({ state }) {
    const today = todayKey();
    const plan = currentPlan(state, today);
    const header = actions => pageHeader({ eyebrow: 'Progress', title: 'Payday plan', subtitle: 'Give every pay a job: bills, savings, and what is left to live on.', actions });
    if (!plan) {
      const pay = latestPay(state.transactions, today);
      return html`${header()}${empty({ iconName: 'wallet', title: pay.amount ? `Plan your ${money(pay.amount)}` : 'Plan your next pay', text: 'Nexus takes off your regular bills, suggests an amount for each savings goal, and shows what you can spend each day until the next payday.', action: { id: 'plan', label: 'Make a plan' } })}`;
    }
    const p = planProgress(plan, state, today);
    const billsLeft = p.bills.filter(b => !b.paid);
    const fresh = paydayNudge(state, today);
    return html`${header(primaryButton('change', 'Change plan', 'edit'))}
      ${fresh ? html`<section class="panel nudge">${icon('wallet')}<div><strong>Your new pay is in: ${money(fresh.amount)}</strong><p class="muted small">This plan is for the pay before it.</p></div><button class="btn primary sm" data-action="plan">Plan it</button></section>` : ''}
      <div class="stats">
        ${stat('Left to live on', money(p.left), p.left > 0 ? `${money(p.perDay)} a day until payday` : p.left < 0 ? 'more than planned was spent' : '', p.left < 0 ? 'bad' : 'good')}
        ${stat('Next payday', fmtDate(plan.end), `in ${plural(p.daysLeft, 'day')}`)}
        ${stat('Bills to come', money(sum(billsLeft, b => b.amount)), billsLeft.length ? plural(billsLeft.length, 'bill') : 'all paid')}
      </div>
      ${panel('Where your pay goes', html`<dl class="summary sum-rows">
          <div><dt>Pay on ${fmtDate(plan.start)}</dt><dd>${money(plan.income)}</dd></div>
          <div><dt>Bills</dt><dd>−${money(sum(p.bills, b => b.amount))}</dd></div>
          <div><dt>Savings</dt><dd>−${money(sum(p.savings, s => Math.max(s.amount, s.saved)))}</dd></div>
          <div><dt>To live on</dt><dd>${money(p.forLife)}</dd></div>
        </dl>
        ${bar(pct(p.spent, p.forLife), { tone: p.left < 0 ? 'bad' : p.spent > p.forLife * 0.85 ? 'warn' : 'good', label: 'Spent of what there is to live on' })}
        <p class="muted small">${money(p.spent)} spent so far on everything except bills and savings.</p>`)}
      ${p.savings.length ? panel('Savings', html`<ul class="cat-list">${p.savings.map(s => html`<li><div class="cat-head"><span>${s.name}</span><span class="small">${money(s.saved)} of ${money(s.amount)}</span></div>${bar(pct(s.saved, s.amount), { tone: s.saved >= s.amount ? 'good' : '' })}</li>`)}</ul>`, { sub: 'Move the money in your bank app. It counts here once the payment is in Wealth.' }) : ''}
      ${p.bills.length ? panel('Bills', html`<ul class="plain-list">${p.bills.map(b => html`<li><span>${b.name}</span><span class="small ${b.paid ? 'good-text' : 'muted'}">${b.paid ? icon('tick') : ''} ${money(b.amount)}${b.paid ? '' : ' to come'}</span></li>`)}</ul>`) : ''}
      <p class="muted small">This plans the pay itself, not money that was already in your account. It is worked out from what you logged, so it is as up to date as your last payment or statement.</p>
      <div class="center"><button class="btn sm danger-text" data-action="stop">Remove this plan</button></div>`;
  },
  actions: {
    plan: () => makePlan(),
    change: () => makePlan(store.state.money.plan),
    stop: () => {
      const { plan, planSkipped } = store.state.money;
      store.setMoney({ plan: null, planSkipped: plan.start });
      toast('Plan removed.', { actionLabel: 'Undo', onAction: () => store.setMoney({ plan, planSkipped }) });
    },
  },
};
