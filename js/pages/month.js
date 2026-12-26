import { store } from '../store.js';
import { html, icon, bar } from '../ui.js';
import { addMonths, dateKey, fmtDate, fmtMoney, fmtMonth, monthKey, plural, sum, todayKey } from '../util.js';
import { monthReview } from '../logic/month.js';
import { refresh } from '../app.js';
import { pageHeader, panel, segmented, stat } from './common.js';
import { yearView } from './year.js';
import { editTx } from './wealth.js';

let year = null; // set while a whole year is shown
let month = null; // null = the one worth looking at now
const usual = () => (new Date().getDate() <= 7 ? addMonths(monthKey(), -1) : monthKey());
const shown = () => month || usual();
const money = v => fmtMoney(v, store.state.settings.currency);
const than = (now, before) => (before === undefined || Math.abs(now - before) < 0.005 ? '' : `${money(Math.abs(now - before))} ${now > before ? 'more' : 'less'} than the month before`);

/** The month in one or two sentences. */
function headline(r) {
  if (!r.income) return `You spent ${money(r.expense)}.`;
  const rest = r.net >= 0 ? `${money(r.net)} was left over` : `${money(-r.net)} more went out than came in`;
  return `${money(r.income)} came in and you spent ${money(r.expense)}. ${r.saved > 0 ? `You put away ${money(r.saved)}, and ${rest}.` : r.saved < 0 ? `You took ${money(-r.saved)} out of savings, and ${rest}.` : `${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`}`;
}

export default {
  title: 'Overview',
  leave() { month = null; year = null; },
  render({ state }) {
    const m = shown();
    const today = todayKey();
    const views = segmented('view', { month: 'Month', year: 'Year' }, year ? 'year' : 'month', 'Show');
    if (year) return html`${pageHeader({ eyebrow: 'Progress', title: 'Year in review', subtitle: 'Your money this year, on one page.', actions: views })}${yearView(state, year, today, money)}`;
    const running = m === monthKey();
    const r = monthReview(state, m, today);
    const nav = html`<div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Month before">${icon('left')}</button>
        <strong>${fmtMonth(m)}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next month" ${running ? 'disabled' : ''}>${icon('right')}</button>
      </div>`;
    const header = pageHeader({ eyebrow: 'Progress', title: 'Month in review', subtitle: 'Your money this month, on one page.', actions: views });
    if (!r.count) return html`${header}${nav}${panel('', html`<p class="muted">Nothing was logged in ${fmtMonth(m)}. Add a payment under Wealth, or import a statement.</p>`)}`;
    const top = r.categories[0]?.amount || 1;
    const up = r.categories.filter(c => c.change > 0).sort((a, b) => b.change - a.change)[0];
    const down = r.before && Object.entries(r.before.byCategory).filter(([c]) => c !== 'Savings').map(([category, was]) => ({ category, less: was - (r.byCategory[category] || 0) })).sort((a, b) => b.less - a.less)[0];
    const least = r.expense * 0.03;
    const changed = r.facts.regular.filter(p => p.change && p.last.startsWith(m));
    const { kept, over } = r.budgets;
    const points = [
      up && up.change > least && ['up', 'warn', `${up.category} went up the most`, `${money(up.change)} more than the month before.`],
      down && down.less > least && ['down', 'good', `${down.category} went down the most`, `${money(down.less)} less than the month before.`],
      ...changed.map(p => [p.change > 0 ? 'up' : 'down', p.change > 0 ? 'warn' : 'good', `${p.name} went ${p.change > 0 ? 'up' : 'down'} by ${money(Math.abs(p.change))}`, `Now ${money(p.amount)} a month.`]),
      r.facts.fees.month && ['bank', '', `${money(r.facts.fees.month)} in bank fees`, ''],
      r.quietDays > 0 && ['calendar', '', `${plural(r.quietDays, 'day')} without spending`, `On average you spent ${money(r.perDay)} a day.`],
    ].filter(Boolean);
    return html`${header}${nav}
      <section class="panel month-head"><p>${headline(r)}</p>${r.upTo ? html`<p class="muted small">${running ? `The month is not over: this is up to today, ${fmtDate(r.upTo)}.` : `Your statements go up to ${fmtDate(r.upTo)}, so this is not the whole month yet.`}</p>` : ''}</section>
      <div class="stats">
        ${stat('Income', money(r.income), than(r.income, r.before?.income), 'good')}
        ${stat('Spending', money(r.expense), than(r.expense, r.before?.expense))}
        ${stat(r.saved < 0 ? 'From savings' : 'Saved', money(Math.abs(r.saved)), r.income && r.saved > 0 ? `${Math.round((r.saved / r.income) * 100)}% of income` : '')}
        ${stat('Left over', money(r.net), '', r.net < 0 ? 'bad' : '')}
      </div>
      <div class="grid-2-1 grid-even">
        ${panel('Where it went', r.categories.length ? html`<ul class="cat-list">${r.categories.slice(0, 8).map(c => html`<li><div class="cat-head"><span>${c.category}</span><span class="small">${money(c.amount)}</span></div>${bar((c.amount / top) * 100)}
          ${c.change !== null && Math.abs(c.change) > least ? html`<span class="muted small">${c.change > 0 ? '+' : '−'}${money(Math.abs(c.change))} against the month before</span>` : ''}</li>`)}</ul>${r.categories.length > 8 ? html`<p class="muted small">and ${money(sum(r.categories.slice(8), c => c.amount))} on ${plural(r.categories.length - 8, 'other category', 'other categories')}</p>` : ''}` : html`<p class="muted small">No spending this month.</p>`)}
        ${points.length ? panel('Worth knowing', html`<ul class="insight-list">${points.map(([name, tone, title, text]) => html`<li class="${tone}">${icon(name)}<div><strong>${title}</strong>${text ? html`<span class="muted small">${text}</span>` : ''}</div></li>`)}</ul>`) : ''}
      </div>
      <div class="grid-2-1 grid-even">
        ${r.biggest.length ? panel('Biggest payments', html`<ul class="plain-list">${r.biggest.map(t => html`<li><button class="link food" data-action="edit" data-id="${t.id}">${t.note || t.category}<span class="muted small">${fmtDate(t.date)} · ${t.category}</span></button><strong class="small">${money(t.amount)}</strong></li>`)}</ul>`) : ''}
        ${kept.length + over.length ? panel('Budgets', html`<p><strong>${kept.length} of ${kept.length + over.length}</strong> ${running ? 'on track so far.' : 'kept.'}</p>${over.length ? html`<ul class="plain-list">${over.map(b => html`<li><span>${b.category}</span><span class="small bad-text">${money(-b.remaining)} over</span></li>`)}</ul>` : ''}`) : ''}
        ${r.goals.length ? panel('Savings goals', html`<ul class="plain-list">${r.goals.map(g => html`<li><span>${g.name}</span><strong class="small ${g.amount > 0 ? 'good-text' : ''}">${g.amount > 0 ? '+' : '−'}${money(Math.abs(g.amount))}</strong></li>`)}</ul>`) : ''}
      </div>`;
  },
  mount() {
    const seen = addMonths(monthKey(dateKey(new Date())), -1);
    if (!year && shown() === seen && store.state.settings.monthSeen !== seen) setTimeout(() => store.setSettings({ monthSeen: seen }), 0);
  },
  actions: {
    view: el => { year = el.dataset.value === 'year' ? Number(shown().slice(0, 4)) : null; refresh(); },
    'year-prev': () => { year -= 1; refresh(); },
    'year-next': () => { year += 1; refresh(); },
    'open-month': el => { month = el.dataset.month; year = null; refresh(); window.scrollTo(0, 0); },
    prev: () => { month = addMonths(shown(), -1); refresh(); },
    next: () => { month = addMonths(shown(), 1); refresh(); },
    edit: el => editTx(store.find('transactions', el.dataset.id)),
  },
};
