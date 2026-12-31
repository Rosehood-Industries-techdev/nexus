// The workout that is going on now: sets to tick off, what was lifted last time, and a rest timer. Shown on the Workouts page.
import { store } from '../store.js';
import { html, raw, icon, bar, confirmDialog, toast } from '../ui.js';
import { dateKey, fmtDate, plural } from '../util.js';
import { bestLifts } from '../logic/fitness.js';
import { addSet, describeGroups, dropSet, endRound, setNumber, startRound, setsDone, setsLeft, tickSet, toWorkout } from '../logic/training.js';
import { reminderStatus } from '../reminders.js';
import { clock } from '../app.js';

const set = (training, options) => store.setTraining(training, options);
const now = () => store.state.training;

/** Two short tones, for when Android's own notification cannot be on time or is off. */
let audio = null;
function beep() {
  try {
    audio ||= new AudioContext();
    audio.resume();
    [0, 0.25].forEach(at => {
      const tone = audio.createOscillator();
      const level = audio.createGain();
      level.gain.value = 0.25;
      tone.frequency.value = 880;
      tone.connect(level).connect(audio.destination);
      tone.start(audio.currentTime + at);
      tone.stop(audio.currentTime + at + 0.15);
    });
  } catch { /* no sound on this device */ }
}

setInterval(() => {
  const training = now();
  if (!training) return;
  document.querySelectorAll('[data-training-clock]').forEach(el => { el.textContent = clock(Math.max(0, Math.floor((Date.now() - training.startedAt) / 1000))); });
  const { round } = training;
  const until = round?.until || training.restUntil;
  if (!until) return;
  const left = Math.ceil((until - Date.now()) / 1000);
  if (left > 0) {
    document.querySelectorAll('[data-rest-clock]').forEach(el => { el.textContent = clock(left); });
    document.querySelectorAll('[data-rest-bar] span').forEach(el => { el.style.width = `${Math.min(100, (left / (round?.length || training.rest)) * 100)}%`; });
    return;
  }
  if (left > -5 && !(reminderStatus.on && reminderStatus.exact)) beep();
  // Only drawn on its own page, so nothing someone is typing elsewhere is disturbed.
  set(round ? { ...endRound(training), roundedAt: until } : { ...training, restUntil: null, restedAt: training.restUntil }, { silent: !location.hash.startsWith('#/workouts') });
}, 500);

export function trainingView(training, unit) {
  const done = setsDone(training);
  const total = done + setsLeft(training);
  const { round } = training;
  const until = round?.until || training.restUntil;
  const left = until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  return html`
    <section class="panel training-head">
      <div><span class="eyebrow">Workout going on</span><h1>${training.name}</h1></div>
      <strong class="timer-clock" data-training-clock>${clock(Math.max(0, Math.floor((Date.now() - training.startedAt) / 1000)))}</strong>
      <div class="training-bar">${bar((done / total) * 100, { label: `${done} of ${total} sets done` })}<span class="small muted">${done} of ${plural(total, 'set')}</span></div>
    </section>
    ${training.exercises.map((e, x) => html`<section class="panel exercise">
      <header class="panel-head"><div><h2>${e.name}</h2><p class="muted small">${e.last ? `Last time (${fmtDate(e.last.date)}): ${describeGroups(e.last.groups, unit, e.rounds)}` : 'First time in Nexus'}</p></div></header>
      <ul class="sets">
        ${e.sets.map((s, i) => html`<li class="${s.done ? 'done' : ''}">
          <span class="set-no">${i + 1}</span>
          ${e.rounds ? html`<label><input type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${s.reps || ''}" placeholder="0" data-change="set-number" data-key="reps" data-x="${x}" data-i="${i}" aria-label="Minutes, round ${i + 1}"><span>min</span></label>
          <button class="btn round-go" data-action="round-start" data-x="${x}" data-i="${i}" ${s.done || (round?.x === x && round?.i === i) ? 'disabled' : ''} aria-label="Start round ${i + 1}">${icon('play')} Start</button>` : html`<label><input type="text" data-number autocomplete="off" min="0" step="any" inputmode="decimal" value="${s.weight || ''}" placeholder="0" data-change="set-number" data-key="weight" data-x="${x}" data-i="${i}" aria-label="Weight, set ${i + 1}"><span>${unit}</span></label>
          <label><input type="text" data-number autocomplete="off" min="0" inputmode="numeric" value="${s.reps || ''}" placeholder="0" data-change="set-number" data-key="reps" data-x="${x}" data-i="${i}" aria-label="Reps, set ${i + 1}"><span>reps</span></label>`}
          <button class="set-tick ${s.done ? 'on' : ''}" data-action="set-tick" data-x="${x}" data-i="${i}" role="checkbox" aria-checked="${s.done}" aria-label="${e.rounds ? 'Round' : 'Set'} ${i + 1} done">${icon('tick')}</button>
        </li>`)}
      </ul>
      <div class="chips"><button class="chip btn-chip" data-action="set-add" data-x="${x}">${icon('plus')} ${e.rounds ? 'Round' : 'Set'}</button>${e.sets.length > 1 && !e.sets.at(-1).done ? html`<button class="chip btn-chip" data-action="set-drop" data-x="${x}">Remove last</button>` : ''}</div>
    </section>`)}
    <div class="training-foot"><button class="btn danger-text" data-action="training-stop">Discard</button><button class="btn primary" data-action="training-finish">${icon('check')} Finish workout</button></div>
    ${left && round ? html`<div class="rest" role="timer"><div data-rest-bar>${bar((left / round.length) * 100)}</div><div class="rest-row"><span>Round ${round.i + 1}</span><strong data-rest-clock>${clock(left)}</strong><button class="btn sm" data-action="round-stop">Stop</button></div></div>`
      : left ? html`<div class="rest" role="timer"><div data-rest-bar>${bar((left / training.rest) * 100)}</div><div class="rest-row"><span>Rest</span><strong data-rest-clock>${clock(left)}</strong><button class="btn sm" data-action="rest-more">+30 s</button><button class="btn sm" data-action="rest-skip">Skip</button></div></div>`
      : training.restedAt ? html`<div class="rest over"><div class="rest-row"><strong>Rest is over</strong><button class="btn sm" data-action="rest-skip">OK</button></div></div>` : raw('')}`;
}

const at = el => [Number(el.dataset.x), Number(el.dataset.i)];
export const trainingActions = {
  // Saved without drawing the page again, so a tap on the tick right after typing still lands.
  'set-number': el => {
    const [x, i] = at(el);
    const next = setNumber(now(), x, i, el.dataset.key, el.value);
    set(next, { silent: true });
    document.querySelectorAll(`[data-key="${el.dataset.key}"][data-x="${x}"]`).forEach((input, n) => { if (n > i) input.value = next.exercises[x].sets[n][el.dataset.key] || ''; });
  },
  'set-tick': el => {
    try { audio ||= new AudioContext(); } catch { /* no sound */ } // browsers only allow sound after a tap
    set({ ...tickSet(now(), ...at(el)), restedAt: null });
  },
  'round-start': el => {
    try { audio ||= new AudioContext(); } catch { /* no sound */ }
    const next = startRound(now(), ...at(el));
    if (next === now()) toast('Fill in the minutes first.');
    else set(next);
  },
  'round-stop': () => set({ ...now(), round: null }),
  'set-add': el => set(addSet(now(), at(el)[0])),
  'set-drop': el => { const next = dropSet(now(), at(el)[0]); set(next.round && !next.exercises[next.round.x].sets[next.round.i] ? { ...next, round: null } : next); },
  'rest-more': () => { const t = now(); if (t.restUntil) set({ ...t, restUntil: t.restUntil + 30000 }); },
  'rest-skip': () => set({ ...now(), restUntil: null, restedAt: null }),
  'training-stop': async () => {
    const done = setsDone(now());
    if (done && !(await confirmDialog(`You ticked off ${plural(done, 'set')}. They will not be saved.`, { title: 'Discard this workout?', confirmLabel: 'Discard' }))) return;
    set(null);
  },
  'training-finish': async () => {
    const training = now();
    const done = setsDone(training);
    if (!done) { toast('Tick off at least one set first, or discard the workout.'); return; }
    const left = setsLeft(training);
    if (left && !(await confirmDialog(`${plural(left, 'set')} not ticked off will be left out.`, { title: 'Finish this workout?', confirmLabel: 'Finish', danger: false }))) return;
    const before = new Map(bestLifts(store.state.workouts).map(b => [b.name.toLowerCase(), b.e1rm]));
    const workout = store.add('workouts', toWorkout(training, dateKey(new Date(training.startedAt))));
    set(null);
    window.scrollTo(0, 0);
    const records = bestLifts([workout]).filter(b => before.has(b.name.toLowerCase()) && b.e1rm > before.get(b.name.toLowerCase()));
    toast(records.length ? `Workout saved. New best: ${records.map(r => r.name).join(', ')}!` : `Workout saved: ${plural(done, 'set')}${workout.duration ? ` in ${workout.duration} min` : ''}.`, { timeout: 7000 });
  },
};
