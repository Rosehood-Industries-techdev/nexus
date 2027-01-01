// "Tell Nexus": say or type what you did, check how Nexus understood it, and save it all in one go. Opens from the + on every page.
import { store } from '../store.js';
import { html, icon, openDialog, toast } from '../ui.js';
import { fmtMoney, fmtMinutes, fmtTime, plural, relDay, todayKey, fmtExact } from '../util.js';
import { MOODS } from '../logic/journal.js';
import { categoryList } from '../logic/money.js';
import { fmtHours } from '../logic/sleep.js';
import { readSpoken, saveSpoken, spokenCategory } from '../logic/spoken.js';
import { fmtWater } from '../logic/water.js';
import { reminderSaved } from '../reminders.js';
import { canSpeak, endVoice, toggleVoice, voiceDone } from '../voice.js';
import { warnBudget } from './wealth.js';

const TYPES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
const money = v => fmtMoney(v, store.state.settings.currency);
/** [icon, what it is, the details] */
const SHOW = {
  expense: e => ['wallet', `${e.saved ? 'Saved' : 'Expense'} · ${money(e.amount)}`, [e.note, e.goal && `for your goal ${store.find('goals', e.goal)?.name}`, e.debt && `pays off ${store.find('debts', e.debt)?.name}`].filter(Boolean).join(' · ')],
  income: e => ['down', `Income · ${money(e.amount)}`, e.note],
  water: e => ['drop', `Water · ${fmtWater(e.ml)}`],
  sleep: e => ['moon', `Sleep · ${fmtHours(e.hours)}`, e.bed ? `${fmtTime(e.bed)} to ${fmtTime(e.up)}` : ''],
  weight: e => ['body', `Weight · ${fmtExact(e.weight)} ${store.state.settings.weightUnit}`],
  meal: e => ['meal', `${TYPES[e.type]} · ${e.name}`, e.calories ? `${Math.round(e.calories)} kcal` : ''],
  workout: e => ['dumbbell', `Workout · ${e.name}`, [e.duration ? `${e.duration} min` : '', e.notes].filter(Boolean).join(', ')],
  lift: e => ['dumbbell', `Exercise · ${e.name}`, `${e.sets} × ${e.reps}${e.weight ? ` at ${fmtExact(e.weight)} ${store.state.settings.weightUnit}` : ''}`],
  focus: e => ['play', `${{ study: 'Study', reading: 'Reading', work: 'Deep work' }[e.activity]} · ${fmtMinutes(e.minutes)}`],
  book: e => ['book', `Book · ${e.name}`, `${e.more ? `+ ${plural(e.more, 'page')}, now on` : 'Now on'} page ${e.page}`],
  done: e => ['tick', `Done · ${e.name}`, 'Ticks off this task'],
  habit: e => ['flame', `Habit · ${e.name}`, e.amount > 1 ? `+ ${fmtExact(e.amount)}` : 'Done'],
  mood: e => [`mood${e.mood}`, `Mood · ${MOODS[e.mood]}`],
  task: e => ['check', `Task · ${e.title}`, e.remindAt ? fmtTime(e.remindAt) : ''],
  journal: e => ['calendar', 'Journal', e.body],
  note: e => ['note', 'Note', e.body],
};
const UNSURE = { '': 'Leave out', task: 'Add as a task', journal: 'Add to my journal', note: 'Save as a note' };

function row(e, i, choice) {
  if (e.kind === 'unknown') return html`<li class="said unsure">
    ${icon('spark')}<div><strong>“${e.text}”</strong><span class="muted small">Nexus is not sure what this is.</span>
    <select data-as="${i}" aria-label="What to do with: ${e.text}">${Object.entries(UNSURE).map(([v, l]) => html`<option value="${v}" ${v === (choice.as || '') ? 'selected' : ''}>${l}</option>`)}</select></div></li>`;
  const [iconName, title, detail] = SHOW[e.kind](e);
  const list = ['expense', 'income'].includes(e.kind) && categoryList(e.kind, store.state.money.categories);
  return html`<li class="said">
    <input type="checkbox" id="said-${i}" data-on="${i}" ${choice.off ? '' : 'checked'}>
    ${icon(iconName)}<div><label for="said-${i}"><strong>${title}</strong><span class="muted small">${[detail, relDay(e.day || e.due)].filter(Boolean).join(' · ')}</span></label>
    ${list ? html`<select data-category="${i}" aria-label="Category for ${e.note || title}">${list.map(c => html`<option ${c === e.category ? 'selected' : ''}>${c}</option>`)}</select>` : ''}</div></li>`;
}

const HINT = 'I spent 50 on bread, drank two glasses of water and slept seven hours. Remind me to call Sam at 5pm.';

/** Opens the box. `listen` starts the microphone at once (phone app only). */
export function openSay({ listen = canSpeak } = {}) {
  let entries = [];
  const choices = new Map(); // what the user changed, by the words it belongs to, so it survives more speaking
  const choiceOf = e => choices.get(e.text) || {};
  return openDialog({
    title: 'Tell Nexus',
    submitLabel: 'Save',
    body: html`
      <textarea id="say-text" rows="3" placeholder="${HINT}" aria-label="What you did or need to do"></textarea>
      ${canSpeak ? html`<div class="say-voice"><button type="button" class="btn sm" data-speak>${icon('mic')} Speak</button></div><div data-voice-place></div>` : ''}
      <div class="say-found" aria-live="polite"></div>`,
    onOpen: dialog => {
      const box = dialog.querySelector('#say-text');
      const found = dialog.querySelector('.say-found');
      const button = dialog.querySelector('[type=submit]');
      const count = () => {
        const n = entries.filter(e => (e.kind === 'unknown' ? choiceOf(e).as : !choiceOf(e).off)).length;
        button.textContent = n ? `Save ${plural(n, 'thing')}` : 'Save';
        button.disabled = !n;
      };
      const draw = () => {
        entries = readSpoken(box.value, store.state).map(e => (['expense', 'income'].includes(e.kind) ? { ...e, category: choiceOf(e).category || spokenCategory(store.state, e) } : e));
        found.innerHTML = String(entries.length ? html`<p class="muted small">Check it before you save. You can change the words above.</p><ul class="said-list">${entries.map((e, i) => row(e, i, choiceOf(e)))}</ul>`
          : html`<p class="muted small">Money, meals, water, sleep, weight, workouts, sets, study time, books, habits, your mood and tasks all work. Say “I called the dentist” to tick off a task. Start with “note” or “journal” to write something down.</p>`);
        count();
      };
      const set = (i, patch) => { const e = entries[i]; choices.set(e.text, { ...choiceOf(e), ...patch }); };
      found.addEventListener('change', event => {
        const { on, as, category } = event.target.dataset;
        if (on !== undefined) set(on, { off: !event.target.checked });
        else if (as !== undefined) set(as, { as: event.target.value });
        else if (category !== undefined) { set(category, { category: event.target.value }); entries[category].category = event.target.value; }
        count();
      });
      box.addEventListener('input', draw);
      dialog.querySelector('[data-speak]')?.addEventListener('click', () => toggleVoice('#say-text'));
      draw();
      if (listen && canSpeak) { dialog.querySelector('[data-speak]').setAttribute('autofocus', ''); setTimeout(() => toggleVoice('#say-text'), 0); }
    },
    onSubmit: async () => {
      // Still listening: wait for the last words, and let them be checked first if they changed anything.
      const before = JSON.stringify(entries);
      await voiceDone();
      if (JSON.stringify(entries) !== before) return false;
      const chosen = entries.flatMap(e => {
        const { off, as } = choiceOf(e);
        if (e.kind !== 'unknown') return off ? [] : [e];
        if (as === 'task') return [readSpoken(`Task: ${e.text}`, store.state)[0]].filter(Boolean);
        return as ? [{ kind: as, body: e.text, day: todayKey(), text: e.text }] : [];
      });
      if (!chosen.length) return false;
      const old = store.state;
      const undo = saveSpoken(store, chosen);
      setTimeout(() => {
        toast(chosen.length === 1 ? 'Saved.' : `Saved ${chosen.length} things.`, { timeout: 8000, actionLabel: 'Undo', onAction: undo });
        [...new Set(chosen.filter(e => e.kind === 'expense').map(e => e.category))].forEach(c => warnBudget(old, c));
        const next = chosen.find(e => e.kind === 'task' && e.remindAt);
        if (next) reminderSaved(next.remindAt, next.due);
      }, 0);
      return true;
    },
  }).finally(endVoice);
}
