import { store } from '../store.js';
import { html, icon, openForm, lineChart } from '../ui.js';
import { todayKey, addDays, fmtDate, relDay, fmtExact } from '../util.js';
import { MUSCLES, muscleLoad } from '../logic/fitness.js';
import { musclesOf } from '../logic/exercises.js';
import { bodyMap } from '../bodymap.js';
import { refresh } from '../app.js';
import { pageHeader, primaryButton, stat, panel, segmented, removeWithUndo } from './common.js';

let period = '7';
let selected = null;

export function logWeight(entry) {
  const unit = store.state.settings.weightUnit;
  return openForm({
    openMore: !!entry,
    title: entry ? 'Edit weigh-in' : 'Log weight',
    fields: [
      { name: 'weight', label: `Weight (${unit})`, type: 'number', min: 1, step: 'any', required: true, half: true },
      { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
      { name: 'bodyFat', label: 'Body fat %', type: 'number', min: 1, max: 75, step: 0.1, half: true, more: true },
      { name: 'note', label: 'Note', half: true, more: true },
    ],
    values: entry || { date: todayKey(), weight: store.state.weights.slice().sort((a, b) => b.date.localeCompare(a.date))[0]?.weight },
    submitLabel: entry ? 'Save' : 'Log weight',
    onSubmit: data => { entry ? store.update('weights', entry.id, data) : store.add('weights', data); },
    onDelete: entry ? () => removeWithUndo('weights', entry.id, 'Weigh-in') : null,
  });
}

function muscleDetail(state, days) {
  if (!selected) return html`<p class="muted small">Select a muscle on the map to see what trained it.</p>`;
  const from = addDays(todayKey(), -(days - 1));
  const hits = state.workouts
    .filter(w => w.date >= from)
    .flatMap(w => (w.exercises || []).filter(e => musclesOf(e).includes(selected)).map(e => ({ ...e, date: w.date })))
    .sort((a, b) => b.date.localeCompare(a.date));
  return html`<h3 class="detail-title">${MUSCLES[selected]}</h3>
    ${hits.length ? html`<ul class="plain-list">${hits.map(e => html`<li><span>${e.name}</span><span class="muted small">${e.sets}×${e.reps}${e.rounds ? ' min' : ''}${e.weight ? ` @ ${fmtExact(e.weight)}` : ''} · ${relDay(e.date)}</span></li>`)}</ul>`
      : html`<p class="muted small">Not trained in this period.</p>`}`;
}

export default {
  title: 'Body',
  render({ state }) {
    const unit = state.settings.weightUnit;
    const days = Number(period);
    const load = muscleLoad(state.workouts, days);
    const trained = Object.entries(load).filter(([m, v]) => v.sets > 0 && m !== 'cardio').sort((a, b) => b[1].sets - a[1].sets);
    const untrained = Object.keys(MUSCLES).filter(m => m !== 'cardio' && !load[m].sets);
    const weights = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
    const latest = weights.at(-1);
    const monthAgo = weights.filter(w => w.date <= addDays(todayKey(), -30)).at(-1) || weights[0];
    const change = latest && monthAgo && latest !== monthAgo ? Math.round((latest.weight - monthAgo.weight) * 10) / 10 : null;

    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Body', subtitle: 'See which muscles you have trained and track your weight.', actions: primaryButton('weight', 'Log weight') })}
      <div class="stats">
        ${stat('Current weight', latest ? `${fmtExact(latest.weight)} ${unit}` : '–', latest ? relDay(latest.date) : 'No weigh-ins yet')}
        ${stat('Change (30 days)', change == null ? '–' : `${change > 0 ? '+' : ''}${fmtExact(change)} ${unit}`)}
        ${stat('Body fat', latest?.bodyFat ? `${fmtExact(latest.bodyFat)}%` : '–')}
        ${stat('Muscles trained', `${trained.length} of ${Object.keys(MUSCLES).length - 1}`, `last ${days} days`)}
      </div>
      <div class="grid-2-1">
        ${panel('Muscle map', html`
          ${bodyMap(load, selected, state.settings.bodyModel)}
          <div class="map-legend small muted">Sets in period: <i class="l0"></i> none <i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><i class="l5"></i> a lot</div>`,
          { action: html`<div class="panel-actions">
            ${segmented('body-model', { male: 'Male', female: 'Female' }, state.settings.bodyModel, 'Body')}
            ${segmented('period', { 7: '7 days', 30: '30 days' }, period, 'Period')}
          </div>` })}
        <div class="stack">
          ${panel('Details', muscleDetail(state, days))}
          ${panel('Most trained', trained.length ? html`<ul class="plain-list">${trained.slice(0, 6).map(([m, v]) => html`<li><button class="link" data-action="muscle" data-muscle="${m}">${MUSCLES[m]}</button><span class="muted small">${v.sets} sets</span></li>`)}</ul>`
            : html`<p class="muted small">Log a workout to light up the map.</p>`)}
          ${untrained.length && trained.length ? panel('Not trained yet', html`<div class="chips">${untrained.map(m => html`<span class="chip">${MUSCLES[m]}</span>`)}</div>`) : ''}
        </div>
      </div>
      ${panel('Weight trend', html`
        ${lineChart(weights.slice(-30).map(w => ({ label: fmtDate(w.date), value: Number(w.weight) })), { format: v => `${fmtExact(v)} ${unit}` })}
        ${weights.length ? html`<ul class="plain-list compact">${weights.slice(-6).reverse().map(w => html`<li>
          <span>${fmtDate(w.date)}</span><span>${fmtExact(w.weight)} ${unit}${w.bodyFat ? html` <span class="muted small">· ${fmtExact(w.bodyFat)}% fat</span>` : ''}</span>
          <button class="icon-btn" data-action="edit-weight" data-id="${w.id}" aria-label="Edit weigh-in from ${fmtDate(w.date)}">${icon('edit')}</button></li>`)}</ul>` : ''}`)}`;
  },
  mount(root) {
    // Muscle shapes are SVG, so make Enter and Space work like a click for keyboard users.
    root.querySelectorAll('.muscle').forEach(el => el.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    }));
  },
  actions: {
    weight: () => logWeight(),
    'edit-weight': el => logWeight(store.find('weights', el.dataset.id)),
    period: el => { period = el.dataset.value; refresh(); },
    'body-model': el => store.setSettings({ bodyModel: el.dataset.value }),
    muscle: el => { selected = selected === el.dataset.muscle ? null : el.dataset.muscle; refresh(); },
  },
};
