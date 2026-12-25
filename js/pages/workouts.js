import { store } from '../store.js';
import { html, icon, empty, openDialog, formFields, readForm, barChart } from '../ui.js';
import { todayKey, addDays, weekStart, fmtDate, relDay, fmtNumber, sum, plural } from '../util.js';
import { MUSCLES, EXERCISES, workoutVolume, workoutSets } from '../logic/fitness.js';
import { pageHeader, primaryButton, stat, panel, removeWithUndo, openFromParams } from './common.js';

const baseFields = [
  { name: 'name', label: 'Workout name', required: true, placeholder: 'e.g. Upper body' },
  { name: 'duration', label: 'Duration (minutes)', type: 'number', min: 0, half: true, more: true },
  { name: 'feeling', label: 'How did it feel?', type: 'select', options: { '': 'Not set', great: 'Great', good: 'Good', ok: 'Okay', tough: 'Tough' }, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, more: true },
];

const muscleOptions = selected => Object.entries(MUSCLES).map(([k, v]) => html`<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`);

const exerciseRow = (ex = {}, unit = 'kg') => html`<div class="ex-row">
  <input name="ex-name" placeholder="Exercise" value="${ex.name || ''}" list="exercise-list" aria-label="Exercise name" required>
  <select name="ex-muscle" aria-label="Main muscle">${muscleOptions(ex.muscle || 'chest')}</select>
  <label class="ex-field"><span>Sets</span><input name="ex-sets" type="number" min="0" placeholder="Sets" value="${ex.sets ?? 3}" aria-label="Sets"></label>
  <label class="ex-field"><span>Reps</span><input name="ex-reps" type="number" min="0" placeholder="Reps" value="${ex.reps ?? 10}" aria-label="Reps"></label>
  <label class="ex-field"><span>${unit}</span><input name="ex-weight" type="number" min="0" step="any" placeholder="${unit}" value="${ex.weight ?? ''}" aria-label="Weight in ${unit}"></label>
  <button type="button" class="icon-btn" data-remove-row aria-label="Remove exercise">${icon('x')}</button>
</div>`;

function edit(workout, template) {
  const unit = store.state.settings.weightUnit;
  const source = workout || template;
  const exercises = source?.exercises?.length ? source.exercises : [{}];
  const values = source ? { ...source, date: workout ? source.date : todayKey() } : { date: todayKey() };
  return openDialog({
    title: workout ? 'Edit workout' : 'Log a workout',
    wide: true,
    submitLabel: workout ? 'Save changes' : 'Save workout',
    body: html`
      ${formFields(baseFields.filter(f => !f.more), values)}
      <div class="ex-head"><span>Exercise</span><span>Muscle</span><span>Sets</span><span>Reps</span><span>${unit}</span><span></span></div>
      <div class="ex-rows">${exercises.map(ex => exerciseRow(ex, unit))}</div>
      <button type="button" class="btn sm" data-add-row>${icon('plus')} Add exercise</button>
      <datalist id="exercise-list">${Object.keys(EXERCISES).map(name => html`<option value="${name}"></option>`)}</datalist>
      ${formFields(baseFields.filter(f => f.more), values, { openMore: !!workout })}`,
    onOpen: dialog => {
      const rows = dialog.querySelector('.ex-rows');
      dialog.querySelector('[data-add-row]').addEventListener('click', () => {
        rows.insertAdjacentHTML('beforeend', String(exerciseRow({}, unit)));
        rows.lastElementChild.querySelector('input').focus();
      });
      rows.addEventListener('click', event => {
        if (!event.target.closest('[data-remove-row]')) return;
        if (rows.children.length > 1) event.target.closest('.ex-row').remove();
        else rows.querySelectorAll('input').forEach(i => { i.value = ''; });
      });
      // Picking a known exercise fills in its muscle.
      rows.addEventListener('change', event => {
        if (event.target.name !== 'ex-name') return;
        const muscle = EXERCISES[Object.keys(EXERCISES).find(k => k.toLowerCase() === event.target.value.trim().toLowerCase())];
        if (muscle) event.target.closest('.ex-row').querySelector('[name="ex-muscle"]').value = muscle;
      });
    },
    onSubmit: form => {
      const data = readForm(form, baseFields);
      data.exercises = [...form.querySelectorAll('.ex-row')].map(row => {
        const get = n => row.querySelector(`[name="ex-${n}"]`).value;
        return { name: get('name').trim(), muscle: get('muscle'), sets: Number(get('sets')) || 0, reps: Number(get('reps')) || 0, weight: Number(get('weight')) || 0 };
      }).filter(ex => ex.name);
      workout ? store.update('workouts', workout.id, data) : store.add('workouts', data);
    },
    onDelete: workout ? () => removeWithUndo('workouts', workout.id, 'Workout') : null,
  });
}

export const addWorkout = () => edit();

function row(w, unit) {
  const muscles = [...new Set((w.exercises || []).map(e => MUSCLES[e.muscle]).filter(Boolean))];
  return html`<li class="workout">
    <div class="workout-date"><strong>${new Date(`${w.date}T00:00`).getDate()}</strong><span>${new Date(`${w.date}T00:00`).toLocaleDateString(undefined, { month: 'short' })}</span></div>
    <div class="workout-main">
      <h3><button class="link" data-action="edit" data-id="${w.id}">${w.name}</button></h3>
      <p class="muted small">${relDay(w.date)}${w.duration ? ` · ${w.duration} min` : ''} · ${plural((w.exercises || []).length, 'exercise')} · ${workoutSets(w)} sets${workoutVolume(w) ? ` · ${fmtNumber(workoutVolume(w))} ${unit} volume` : ''}</p>
      ${muscles.length ? html`<div class="chips">${muscles.map(m => html`<span class="chip">${m}</span>`)}</div>` : ''}
    </div>
    <div class="row-actions">
      <button class="btn sm" data-action="repeat" data-id="${w.id}" title="Log this workout again today">Repeat</button>
      <button class="icon-btn" data-action="edit" data-id="${w.id}" aria-label="Edit ${w.name}">${icon('edit')}</button>
    </div>
  </li>`;
}

export default {
  title: 'Workouts',
  render({ state }) {
    const unit = state.settings.weightUnit;
    const today = todayKey();
    const workouts = [...state.workouts].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const thisWeek = workouts.filter(w => w.date >= weekStart(today) && w.date <= today);
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const start = addDays(weekStart(today), -7 * (7 - i));
      const items = workouts.filter(w => w.date >= start && w.date <= addDays(start, 6));
      return { label: fmtDate(start, { month: 'numeric', day: 'numeric' }), workouts: items.length, sets: sum(items, workoutSets) };
    });

    if (!workouts.length) {
      return html`${pageHeader({ eyebrow: 'Health', title: 'Workouts', subtitle: 'Log sessions, track volume and see which muscles you are training.' })}
        ${empty({ iconName: 'dumbbell', title: 'Log your first workout', text: 'Add the exercises, sets, reps and weight. Nexus fills in the muscle for common lifts.', action: { id: 'add', label: 'Log a workout' } })}`;
    }

    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Workouts', subtitle: 'Log sessions, track volume and see which muscles you are training.', actions: primaryButton('add', 'Log workout') })}
      <div class="stats">
        ${stat('This week', plural(thisWeek.length, 'workout'))}
        ${stat('Sets this week', sum(thisWeek, workoutSets))}
        ${stat('Time this week', `${sum(thisWeek, w => w.duration)} min`)}
        ${stat('All workouts', workouts.length, workouts[0] ? `Last: ${relDay(workouts[0].date)}` : '')}
      </div>
      <div class="grid-2-1">
        ${panel('History', html`<ul class="workout-list">${workouts.slice(0, 50).map(w => row(w, unit))}</ul>`)}
        ${panel('Last 8 weeks', barChart(weeks, [{ key: 'sets', label: 'Sets', cls: 's1' }], { height: 160 }), { sub: 'Working sets per week' })}
      </div>`;
  },
  mount(root, { params }) { openFromParams(params, 'workouts', w => edit(w)); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('workouts', el.dataset.id)),
    repeat: el => edit(null, store.find('workouts', el.dataset.id)),
  },
};
