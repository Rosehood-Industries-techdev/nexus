import { store } from '../store.js';
import { html, icon, empty, openForm } from '../ui.js';
import { todayKey, fmtDate, fmtExact } from '../util.js';
import { MUSCLES, bestLifts } from '../logic/fitness.js';
import { openProgress } from './progress.js';
import { pageHeader, primaryButton, panel, removeWithUndo, openFromParams } from './common.js';

const fields = [
  { name: 'name', label: 'Record', required: true, placeholder: 'e.g. 5 km run, plank hold' },
  { name: 'value', label: 'Result', required: true, half: true, placeholder: 'e.g. 24:30 or 120' },
  { name: 'unit', label: 'Unit', half: true, placeholder: 'e.g. min, kg, reps' },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true },
  { name: 'notes', label: 'Notes', half: true },
];

function edit(record) {
  openForm({
    title: record ? 'Edit record' : 'Add a personal record',
    fields,
    values: record || { date: todayKey() },
    submitLabel: record ? 'Save' : 'Add record',
    onSubmit: data => { record ? store.update('records', record.id, data) : store.add('records', data); },
    onDelete: record ? () => removeWithUndo('records', record.id, 'Record') : null,
  });
}

const muscles = lift => lift.muscles.map(m => MUSCLES[m]).filter(Boolean).join(', ');

export default {
  title: 'Records',
  render({ state }) {
    const unit = state.settings.weightUnit;
    const lifts = bestLifts(state.workouts);
    const manual = [...state.records].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!lifts.length && !manual.length) {
      return html`${pageHeader({ eyebrow: 'Health', title: 'Records', subtitle: 'Your personal bests.' })}
        ${empty({ iconName: 'trophy', title: 'No records yet', text: 'Your best lifts appear here automatically when you log workouts. You can also add records like a 5 km time.', action: { id: 'add', label: 'Add a record' } })}`;
    }
    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Records', subtitle: 'Your personal bests. Lifts are picked up from your workouts automatically.', actions: primaryButton('add', 'Add record') })}
      ${lifts.length ? panel('Best lifts', html`<div class="table-wrap"><table class="table lifts-table">
        <thead><tr><th>Exercise</th><th>Best set</th><th title="Estimated one-rep max">Est. 1RM</th><th>Muscle</th><th>Date</th></tr></thead>
        <tbody>${lifts.map((l, i) => html`<tr>
          <td>${i < 3 ? html`<span class="medal m${i + 1}">${icon('trophy')}</span>` : ''}<button class="link" data-action="progress" data-name="${l.name}">${l.name}</button><span class="tx-cat muted small">${muscles(l)}</span></td>
          <td>${fmtExact(l.weight)} ${unit} × ${l.reps}</td>
          <td><strong>${fmtExact(l.e1rm)} ${unit}</strong></td>
          <td class="muted">${muscles(l) || '–'}</td>
          <td class="muted">${fmtDate(l.date)}</td></tr>`)}</tbody>
      </table></div><p class="muted small">Estimated one-rep max uses the Epley formula: weight × (1 + reps ÷ 30). Tap an exercise for its chart.</p>`) : ''}
      ${panel('Other records', manual.length ? html`<div class="card-grid">${manual.map(r => html`<article class="card record">
          <div class="card-top"><h3><button class="link" data-action="edit" data-id="${r.id}">${r.name}</button></h3><button class="icon-btn" data-action="edit" data-id="${r.id}" aria-label="Edit ${r.name}">${icon('edit')}</button></div>
          <p class="record-value">${r.value}<span>${r.unit || ''}</span></p>
          <p class="muted small">${fmtDate(r.date)}${r.notes ? ` · ${r.notes}` : ''}</p>
        </article>`)}</div>` : html`<p class="muted small">Add times, distances or holds that aren't logged as lifts.</p>`, { action: html`<button class="btn sm" data-action="add">${icon('plus')} Add</button>` })}`;
  },
  mount(root, { params }) { openFromParams(params, 'records', edit); },
  actions: {
    progress: el => { openProgress(el.dataset.name); },
    add: () => edit(),
    edit: el => edit(store.find('records', el.dataset.id)),
  },
};
