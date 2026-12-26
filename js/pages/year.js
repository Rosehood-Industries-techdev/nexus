// The year view of the Overview page (month.js).
import { html, icon, bar, barChart } from '../ui.js';
import { fmtDate, fmtNumber, parseKey, plural, sum } from '../util.js';
import { yearReview, yearsWith } from '../logic/year.js';
import { panel, stat } from './common.js';

export function yearView(state, year, today, money) {
  const years = yearsWith(state.transactions, today);
  const r = yearReview(state.transactions, year, today);
  const nav = html`<div class="day-nav">
      <button class="icon-btn" data-action="year-prev" aria-label="Year before" ${year <= years[0] ? 'disabled' : ''}>${icon('left')}</button>
      <strong>${year}</strong>
      <button class="icon-btn" data-action="year-next" aria-label="Next year" ${year >= years.at(-1) ? 'disabled' : ''}>${icon('right')}</button>
    </div>`;
  if (!r.count) return html`${nav}${panel('', html`<p class="muted">Nothing was logged in ${year}.</p>`)}`;
  const against = r.running ? 'the same days last year' : 'the year before';
  const than = key => (r.before ? (Math.abs(r[key] - r.before[key]) < 0.005 ? `same as ${against}` : `${money(Math.abs(r[key] - r.before[key]))} ${r[key] > r.before[key] ? 'more' : 'less'} than ${against}`) : '');
  const name = (month, options = { month: 'short' }) => parseKey(`${month}-01`).toLocaleDateString(undefined, options);
  const top = r.categories[0]?.amount || 1;
  const least = r.expense * 0.02;
  const points = [
    r.perMonth !== null && r.logged > 1 && ['calendar', `You spent ${money(r.perMonth)} a month on average`, r.running ? 'This month is not counted yet.' : ''],
    r.dearest && ['up', `${name(r.dearest.month, { month: 'long' })} was the most expensive month`, money(r.dearest.expense)],
    r.cheapest && r.cheapest.month !== r.dearest.month && ['down', `${name(r.cheapest.month, { month: 'long' })} was the cheapest`, money(r.cheapest.expense)],
    r.byCategory['Bank fees'] && ['bank', `${money(r.byCategory['Bank fees'])} in bank fees`, ''],
  ].filter(Boolean);
  return html`${nav}
    <section class="panel month-head"><p>${r.income ? `${money(r.income)} came in and you spent ${money(r.expense)}.` : `You spent ${money(r.expense)}.`}${r.saved > 0 ? ` You put away ${money(r.saved)}.` : r.saved < 0 ? ` You took ${money(-r.saved)} out of savings.` : ''}</p>
      ${r.running || r.logged < 12 ? html`<p class="muted small">${r.running ? `Up to today, ${fmtDate(today)}. ` : ''}${plural(r.logged, 'month')} with payments.</p>` : ''}</section>
    <div class="stats">
      ${stat('Income', money(r.income), than('income'), 'good')}
      ${stat('Spending', money(r.expense), than('expense'))}
      ${stat(r.saved < 0 ? 'From savings' : 'Saved', money(Math.abs(r.saved)), r.income && r.saved > 0 ? `${Math.round((r.saved / r.income) * 100)}% of income` : '')}
      ${stat('Left over', money(r.net), '', r.net < 0 ? 'bad' : '')}
    </div>
    ${panel('Month by month', html`<div class="year-chart">${barChart(r.months.map(m => ({ label: name(m.month, { month: 'narrow' }), income: m.income, expense: m.expense })), [{ key: 'income', label: 'Income', cls: 'good' }, { key: 'expense', label: 'Spending', cls: 'spend' }], { height: 150, format: money })}</div>
      <div class="table-wrap"><table class="table year-table"><thead><tr><th>Month</th><th class="num">In</th><th class="num">Out</th><th class="num">Left</th></tr></thead>
      <tbody>${r.months.filter(m => m.count).map(m => html`<tr><td><button class="link" data-action="open-month" data-month="${m.month}">${name(m.month)}</button></td><td class="num">${fmtNumber(m.income)}</td><td class="num">${fmtNumber(m.expense)}</td><td class="num ${m.net < 0 ? 'bad-text' : ''}">${fmtNumber(m.net)}</td></tr>`)}</tbody></table></div>`, { sub: 'Tap a month to look closer.' })}
    <div class="grid-2-1 grid-even">
      ${panel('Where it went', r.categories.length ? html`<ul class="cat-list">${r.categories.slice(0, 10).map(c => html`<li><div class="cat-head"><span>${c.category}</span><span class="small">${money(c.amount)}</span></div>${bar((c.amount / top) * 100)}
        ${c.change !== null && Math.abs(c.change) > least ? html`<span class="muted small">${c.change > 0 ? '+' : '−'}${money(Math.abs(c.change))} against ${against}</span>` : ''}</li>`)}</ul>${r.categories.length > 10 ? html`<p class="muted small">and ${money(sum(r.categories.slice(10), c => c.amount))} on ${plural(r.categories.length - 10, 'other category', 'other categories')}</p>` : ''}` : html`<p class="muted small">No spending this year.</p>`)}
      ${points.length ? panel('Worth knowing', html`<ul class="insight-list">${points.map(([i, title, text]) => html`<li>${icon(i)}<div><strong>${title}</strong>${text ? html`<span class="muted small">${text}</span>` : ''}</div></li>`)}</ul>`) : ''}
    </div>
    <div class="grid-2-1 grid-even">
      ${r.shops.length ? panel('Where you paid the most', html`<ul class="plain-list">${r.shops.map(s => html`<li><span>${s.name}<span class="muted small goal-sub">${plural(s.count, 'time')}</span></span><strong class="small">${money(s.amount)}</strong></li>`)}</ul>`) : ''}
      ${r.biggest.length ? panel('Biggest payments', html`<ul class="plain-list">${r.biggest.map(t => html`<li><button class="link food" data-action="edit" data-id="${t.id}">${t.note || t.category}<span class="muted small">${fmtDate(t.date)} · ${t.category}</span></button><strong class="small">${money(t.amount)}</strong></li>`)}</ul>`) : ''}
    </div>`;
}
