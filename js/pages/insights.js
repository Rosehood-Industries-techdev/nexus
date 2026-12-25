// The "What stands out", "Regular payments" and "Biggest shops" panels on the Wealth page.
import { html, icon, bar } from '../ui.js';
import { fmtDate, fmtMonth, plural } from '../util.js';
import { insights } from '../logic/insights.js';
import { panel } from './common.js';

const point = (tone, iconName, title, text, action) => html`<li class="${tone}">${icon(iconName)}<div><strong>${title}</strong>${text ? html`<span class="muted small">${text}</span>` : ''}</div>${action || ''}</li>`;
const editButton = tx => html`<button class="btn sm" data-action="edit" data-id="${tx.id}">Check</button>`;

export function insightPanels(transactions, month, money) {
  const r = insights(transactions, month);
  if (!r.total) return '';
  const points = [];
  if (r.compared) {
    const { was, change, running, categories } = r.compared;
    const name = fmtMonth(r.compared.month);
    const when = running ? `by this day in ${name}` : `in ${name}`;
    const about = Math.abs(change) < Math.max(was, r.total) * 0.03;
    points.push(point(about ? '' : change > 0 ? 'warn' : 'good', about ? 'wallet' : change > 0 ? 'up' : 'down',
      about ? `About the same as ${running ? 'last month' : name}` : `${money(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than ${running ? 'last month' : name}`,
      `You had spent ${money(was)} ${when}.${categories.length ? ` Biggest changes: ${categories.map(c => `${c.category} ${c.change > 0 ? '+' : '−'}${money(Math.abs(c.change))}`).join(', ')}.` : ''}`));
  }
  for (const { tx, count } of r.twice) points.push(point('warn', 'bell', `Same amount ${count === 2 ? 'twice' : `${count} times`} on ${fmtDate(tx.date)}`, `${tx.note}, ${money(tx.amount)} each. Fine if you paid ${count === 2 ? 'twice' : 'each time'}.`, editButton(tx)));
  for (const { tx, usual, of } of r.unusual) points.push(point('warn', 'bell', `Unusually high: ${money(tx.amount)}`, `${tx.note || tx.category}, ${fmtDate(tx.date)}. You usually spend about ${money(usual)} ${of === 'shop' ? 'there' : `at a time on ${tx.category}`}.`, editButton(tx)));
  for (const p of r.regular.filter(p => p.change && p.last.startsWith(month))) points.push(point(p.change > 0 ? 'warn' : 'good', p.change > 0 ? 'up' : 'down', `${p.name} went ${p.change > 0 ? 'up' : 'down'} by ${money(Math.abs(p.change))}`, `Now ${money(p.amount)} a month.`));
  if (r.fees.year) points.push(point('', 'bank', r.fees.month ? `${money(r.fees.month)} in bank fees` : 'No bank fees logged this month', r.fees.months > 1 ? `${money(r.fees.year)} over the last 12 months.` : ''));

  const top = r.shops[0]?.total || 1;
  return html`
    ${points.length ? panel('What stands out', html`<ul class="insight-list">${points}</ul>`) : ''}
    ${r.regular.length || r.shops.length ? html`<div class="grid-2-1 grid-even">
      ${panel('Regular payments', r.regular.length ? html`<ul class="cat-list">${r.regular.map(p => html`<li><div class="cat-head"><span>${p.name}</span><span class="small">${money(p.amount)}</span></div>
          <span class="muted small">${p.category} · next around ${fmtDate(p.next)}</span></li>`)}</ul>`
        : html`<p class="muted small">None found yet. Nexus needs about three months of payments to spot them.</p>`,
        { sub: r.regular.length ? `About ${money(r.regularTotal)} a month for subscriptions, debit orders and other bills` : '' })}
      ${panel('Biggest shops', r.shops.length ? html`<ul class="cat-list">${r.shops.map(s => html`<li>
          <div class="cat-head"><button class="link" data-action="shop" data-key="${s.key}" data-name="${s.name}">${s.name}</button><span class="small">${money(s.total)}</span></div>
          ${bar((s.total / top) * 100)}<span class="muted small">${plural(s.count, 'payment')}</span></li>`)}</ul>`
        : html`<p class="muted small">Only regular payments and savings this month.</p>`, { sub: 'Without regular payments. Tap a name to see each payment.' })}
    </div>` : ''}`;
}
