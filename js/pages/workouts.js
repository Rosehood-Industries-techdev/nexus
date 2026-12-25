import { store } from '../store.js';
import { html, icon, empty, openDialog, formFields, readForm, barChart, toast } from '../ui.js';
import { todayKey, addDays, weekStart, fmtDate, relDay, fmtNumber, sum, plural } from '../util.js';
import { MUSCLES, EXERCISES, workoutVolume, workoutSets } from '../logic/fitness.js';
import { DEFAULT_REST, planFrom, startTraining } from '../logic/training.js';
import { trainingActions, trainingView } from './training.js';
import { pageHeader, primaryButton, stat, panel, removeWithUndo, openFromParams } from './common.js';

const baseFields = [
  { name: 'name', label: 'Workout name', required: true, placeholder: 'e.g. Upper body' },
  { name: 'duration', label: 'Duration (minutes)', type: 'number', min: 0, half: true, more: true },
  { name: 'feeling', label: 'How did it feel?', type: 'select', options: { '': 'Not set', great: 'Great', good: 'Good', ok: 'Okay', tough: 'Tough' }, half: true, more: true },
  { name: 'date', label: 'Date', type: 'date', required: true, half: true, more: true },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, more: true },
];

const planFields = [
  { name: 'name', label: 'Plan name', required: true, placeholder: 'e.g. Push day' },
  { name: 'rest', label: 'Rest between sets (seconds)', type: 'number', min: 0, max: 900, half: true, hint: '0 for no rest timer.' },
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

/** Edits a workout, or with `plan` a plan to use again and again. */
function edit(workout, template, plan = false) {
  const unit = store.state.settings.weightUnit;
  const name = plan ? 'plans' : 'workouts';
  const formOf = plan ? planFields : baseFields;
  const source = workout || template;
  const exercises = source?.exercises?.length ? source.exercises : [{}];
  const values = plan ? { rest: DEFAULT_REST, ...source } : source ? { ...source, date: workout ? source.date : todayKey() } : { date: todayKey() };
  return openDialog({
    title: plan ? (workout ? 'Edit plan' : 'New workout plan') : workout ? 'Edit workout' : 'Log a workout',
    wide: true,
    submitLabel: workout ? 'Save changes' : plan ? 'Save plan' : 'Save workout',
    body: html`
      ${formFields(formOf.filter(f => !f.more), values)}
      <div class="ex-head"><span>Exercise</span><span>Muscle</span><span>Sets</span><span>Reps</span><span>${unit}</span><span></span></div>
      <div class="ex-rows">${exercises.map(ex => exerciseRow(ex, unit))}</div>
      <button type="button" class="btn sm" data-add-row>${icon('plus')} Add exercise</button>
      <datalist id="exercise-list">${Object.keys(EXERCISES).map(name => html`<option value="${name}"></option>`)}</datalist>
      ${formFields(formOf.filter(f => f.more), values, { openMore: !!workout })}
      ${workout && !plan ? html`<button type="button" class="btn sm make-plan" data-close data-plan>${icon('pin')} Make a plan from this</button>` : ''}`,
    onOpen: dialog => {
      dialog.querySelector('[data-plan]')?.addEventListener('click', () => setTimeout(() => edit(null, planFrom(workout), true), 0));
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
      const data = readForm(form, formOf);
      if (plan) data.rest = data.rest ?? DEFAULT_REST;
      data.exercises = [...form.querySelectorAll('.ex-row')].map(row => {
        const get = n => row.querySelector(`[name="ex-${n}"]`).value;
        return { name: get('name').trim(), muscle: get('muscle'), sets: Number(get('sets')) || 0, reps: Number(get('reps')) || 0, weight: Number(get('weight')) || 0 };
      }).filter(ex => ex.name);
      workout ? store.update(name, workout.id, data) : store.add(name, data);
      if (plan && !workout) toast('Plan saved. Tap Start when you train.');
    },
    onDelete: workout ? () => removeWithUndo(name, workout.id, plan ? 'Plan' : 'Workout') : null,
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

const plansPanel = plans => panel('Plans', plans.length ? html`<ul class="plain-list">${plans.map(p => html`<li>
    <button class="link food" data-action="plan-edit" data-id="${p.id}">${p.name}<span class="muted small">${(p.exercises || []).map(e => e.name).join(', ')}</span></button>
    <button class="btn sm primary" data-action="plan-start" data-id="${p.id}">${icon('play')} Start</button></li>`)}</ul>`
  : html`<p class="muted small">Save a routine once, then start it with one tap. Nexus fills in what you lifted last time and times your rest.</p>`,
  { action: html`<button class="btn sm" data-action="plan-new">${icon('plus')} Plan</button>` });

export default {
  title: 'Workouts',
  render({ state }) {
    const unit = state.settings.weightUnit;
    if (state.training) return trainingView(state.training, unit);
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
        ${empty({ iconName: 'dumbbell', title: 'Log your first workout', text: 'Add the exercises, sets, reps and weight. Nexus fills in the muscle for common lifts.', action: { id: 'add', label: 'Log a workout' } })}${plansPanel(state.plans)}`;
    }

    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Workouts', subtitle: 'Log sessions, track volume and see which muscles you are training.', actions: primaryButton('add', 'Log workout') })}
      ${plansPanel(state.plans)}
      <div class="stats workout-stats">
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
  mount(root, { params }) { if (!store.state.training) openFromParams(params, 'workouts', w => edit(w)); },
  actions: {
    ...trainingActions,
    'plan-new': () => edit(null, null, true),
    'plan-edit': el => edit(store.find('plans', el.dataset.id), null, true),
    'plan-start': el => { const plan = store.find('plans', el.dataset.id); store.setTraining(startTraining(plan, store.state.workouts)); window.scrollTo(0, 0); },
    add: () => edit(),
    edit: el => edit(store.find('workouts', el.dataset.id)),
    repeat: el => edit(null, store.find('workouts', el.dataset.id)),
  },
};
