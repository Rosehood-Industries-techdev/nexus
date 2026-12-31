import { store } from '../store.js';
import { html, icon } from '../ui.js';
import { fmtDate, fmtMoney, fmtMonth, monthKey, plural, todayKey } from '../util.js';
import { PERIODS, findPayments, periodDates, totalsOf } from '../logic/payments.js';
import { clearParams, refresh } from '../app.js';
import { pageHeader, panel, stat } from './common.js';
import { openSlip } from './slips.js';
import { editTx } from './wealth.js';

const STEP = 60;
const fresh = () => ({ text: '', type: '', category: '', period: 'all', from: '', to: '', min: '', max: '', sort: 'new' });
let f = fresh();
let shown = STEP;
let more = false;

const options = (map, current) => Object.entries(map).map(([value, label]) => html`<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`);
const amount = v => (v === '' ? null : Number(v));

export default {
  title: 'Find payments',
  leave() { f = fresh(); shown = STEP; more = false; },
  render({ state, params }) {
    if (params.q !== undefined && !f.text) f.text = params.q;
    const money = v => fmtMoney(v, state.settings.currency);
    const all = state.transactions;
    const [from, to] = periodDates(f.period, todayKey(), f);
    const list = findPayments(all, { ...f, from, to, min: amount(f.min), max: amount(f.max) });
    const t = totalsOf(list);
    const categories = [...new Set(all.map(x => x.category || 'Other'))].sort((a, b) => a.localeCompare(b));
    const narrowed = Object.entries(fresh()).some(([key, value]) => key !== 'sort' && f[key] !== value);
    const page = list.slice(0, shown);
    const row = x => html`<li><button class="link food" data-action="edit" data-id="${x.id}">${x.note || x.category}<span class="muted small">${fmtDate(x.date, { day: 'numeric', month: 'short', year: 'numeric' })} · ${x.category || 'Other'}</span></button>
      <span class="goal-move">${x.photos?.length ? html`<button class="icon-btn" data-action="slip" data-id="${x.id}" aria-label="Look at the slip">${icon('camera')}</button>` : ''}<strong class="small ${x.type === 'income' ? 'good-text' : ''}">${x.type === 'income' ? '+' : '−'}${money(x.amount)}</strong></span></li>`;
    const months = f.sort === 'big' ? [['', page]] : [...page.reduce((map, x) => map.set(monthKey(x.date), [...(map.get(monthKey(x.date)) || []), x]), new Map())];
    return html`${pageHeader({ eyebrow: 'Progress', title: 'Find payments', subtitle: 'Search everything you ever logged or imported.' })}
      <section class="panel find">
        <label class="search-field">${icon('search')}<input type="search" placeholder="A shop, a category or an amount" value="${f.text}" data-input="set" data-key="text" data-focus-key="find-text" aria-label="Search all payments"></label>
        <div class="find-row">
          <select data-change="set" data-key="period" aria-label="Period">${options(PERIODS, f.period)}</select>
          <select data-change="set" data-key="category" aria-label="Category">${options({ '': 'All categories', ...Object.fromEntries(categories.map(c => [c, c])) }, f.category)}</select>
        </div>
        ${f.period === 'own' ? html`<div class="find-row"><label>From<input type="date" value="${f.from}" data-change="set" data-key="from"></label><label>To<input type="date" value="${f.to}" data-change="set" data-key="to"></label></div>` : ''}
        ${more ? html`<div class="find-row">
          <label>In or out<select data-change="set" data-key="type">${options({ '': 'Both', expense: 'Money out', income: 'Money in' }, f.type)}</select></label>
          <label>Order<select data-change="set" data-key="sort">${options({ new: 'Newest first', old: 'Oldest first', big: 'Biggest first' }, f.sort)}</select></label>
          <label>At least<input type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${f.min}" placeholder="0" data-change="set" data-key="min"></label>
          <label>At most<input type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${f.max}" placeholder="No limit" data-change="set" data-key="max"></label></div>` : ''}
        <div class="panel-actions"><button class="btn sm" data-action="more" aria-expanded="${more}">${more ? 'Fewer filters' : 'More filters'}</button>${narrowed ? html`<button class="btn sm" data-action="clear">Clear</button>` : ''}</div>
      </section>
      ${list.length ? html`<div class="stats find-stats">
          ${stat('Found', plural(t.count, 'payment'), t.months > 1 ? `in ${t.months} months` : '')}
          ${t.outs ? stat('Money out', money(t.out), t.outs > 1 ? `${money(t.out / t.outs)} each on average` : '') : ''}
          ${t.ins ? stat('Money in', money(t.into), t.ins > 1 ? `${money(t.into / t.ins)} each on average` : '', 'good') : ''}
        </div>
        ${panel('', html`${months.map(([m, items]) => html`${m ? html`<h3 class="group-title">${fmtMonth(m)}</h3>` : ''}<ul class="plain-list">${items.map(row)}</ul>`)}
          ${list.length > shown ? html`<button class="btn sm find-more" data-action="show-more">Show ${Math.min(STEP, list.length - shown)} more</button>` : ''}`)}`
        : panel('', html`<p class="muted">${all.length ? 'Nothing found. Try fewer letters, or another period.' : 'There are no payments yet. Add one under Wealth, or import a statement.'}</p>`)}`;
  },
  mount(root, { params }) { if (params.q !== undefined) clearParams(); },
  actions: {
    set: el => { f = { ...f, [el.dataset.key]: el.value }; shown = STEP; refresh(); },
    more: () => { more = !more; refresh(); },
    clear: () => { f = { ...fresh(), sort: f.sort }; refresh(); },
    'show-more': () => { shown += STEP; refresh(); },
    edit: el => { editTx(store.find('transactions', el.dataset.id)); },
    slip: el => openSlip(store.find('transactions', el.dataset.id)),
  },
};
