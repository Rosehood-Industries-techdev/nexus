import { store } from '../store.js';
import { html, icon, toast } from '../ui.js';
import { addDays, fmtDate, fmtMoney, plural, sum, todayKey, fmtExact } from '../util.js';
import { checkinDay } from '../logic/checkin.js';
import { countOn, goalOf, isDone } from '../logic/habits.js';
import { entryFor, questionFor, saveEntry, writingStreak } from '../logic/journal.js';
import { addWater, fmtWater, waterOn } from '../logic/water.js';
import { go, refresh } from '../app.js';
import { canRemind, turnOnReminders } from '../reminders.js';
import { canSpeak, endVoice, toggleVoice } from '../voice.js';
import { album, albumActions, fillThumbs } from './album.js';
import { pageHeader, panel } from './common.js';
import { habitCheck, toggleHabit } from './habits.js';
import { moodPicker, setMood } from './journal.js';
import { openSay } from './say.js';
import { taskRow, toggleTask } from './tasks.js';
import { addMoney } from './wealth.js';

let skip = 0; // how often another question was asked for
let pending = null; // { date, body } typed but not saved yet
let timer = null;
function flush() {
  clearTimeout(timer);
  if (!pending) return;
  const { date, body } = pending;
  pending = null;
  saveEntry(store, date, { body }, { silent: true });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

function moveOn(ids) {
  const old = ids.map(id => store.find('tasks', id)).filter(Boolean);
  const tomorrow = addDays(todayKey(), 1);
  old.forEach((t, i) => store.update('tasks', t.id, { due: tomorrow }, { silent: i < old.length - 1 }));
  toast(old.length === 1 ? 'Moved to tomorrow.' : `Moved ${old.length} tasks to tomorrow.`, { timeout: 8000, actionLabel: 'Undo', onAction: () => old.forEach((t, i) => store.update('tasks', t.id, { due: t.due }, { silent: i < old.length - 1 })) });
}

export default {
  title: 'Evening check-in',
  leave() { endVoice(); flush(); skip = 0; },
  render({ state }) {
    flush();
    const today = todayKey();
    const { habits, tasks, finished, spent } = checkinDay(state, today);
    const entry = entryFor(store.state.notes, today);
    const s = state.settings;
    const water = waterOn(state.waters, today);
    const done = s.checkInDone === today;
    return html`
      ${pageHeader({ eyebrow: fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' }), title: 'Evening check-in', subtitle: done ? 'Done for today. You can still change things.' : 'Close your day in about a minute. Skip what you like.' })}
      <div class="stack checkin">
        ${panel('How was your day?', moodPicker(entry?.mood))}
        ${habits.length ? panel('Habits', html`<ul class="dash-habits">${habits.map(h => html`<li>${habitCheck(h, today)}<span class="${isDone(h, today) ? 'struck' : ''}">${h.name}${goalOf(h) > 1 && !isDone(h, today) ? html` <small class="muted">${fmtExact(countOn(h, today))} of ${fmtExact(goalOf(h))} ${h.unit || ''}</small>` : ''}</span></li>`)}</ul>`, { sub: habits.every(h => isDone(h, today)) ? 'All done today.' : 'Tick what you did.' }) : ''}
        ${panel('Tasks', tasks.length ? html`<ul class="task-list">${tasks.map(t => html`${taskRow(t, { compact: true })}<li class="move-on"><button class="btn sm" data-action="tomorrow" data-id="${t.id}" aria-label="Move to tomorrow: ${t.title}">${icon('right')} Tomorrow</button></li>`)}</ul>`
          : html`<p class="muted small">Nothing left for today.</p>`, { sub: finished ? `${plural(finished, 'task')} done today.` : '', action: tasks.length > 1 ? html`<button class="btn sm" data-action="all-tomorrow">Move all to tomorrow</button>` : '' })}
        ${panel('Anything to add?', html`
          <div class="sleep-line"><span>${icon('drop')} Water: ${fmtWater(water)}${s.waterTarget ? html` <small class="muted">of ${fmtWater(s.waterTarget)}</small>` : ''}</span><button class="btn sm" data-action="water">+ ${fmtWater(s.waterGlass)}</button></div>
          <div class="sleep-line"><span>${icon('wallet')} Spent today: ${fmtMoney(sum(spent, t => t.amount), s.currency)}</span><button class="btn sm" data-action="expense">${icon('plus')} Expense</button></div>
          <div class="sleep-line"><span>${icon('spark')} Something else</span><button class="btn sm" data-action="say">${icon(canSpeak ? 'mic' : 'edit')} Tell Nexus</button></div>`)}
        ${panel('A few words', html`
          <div class="question"><p>${icon('spark')} ${questionFor(today, skip)}</p>
            <div class="chips">${canSpeak ? html`<button class="chip btn-chip" data-action="voice">${icon('mic')} Speak</button>` : ''}<button class="chip btn-chip" data-action="another">Another question</button></div></div>
          <textarea id="checkin-body" class="checkin-body" rows="4" data-day="${today}" data-input="write" data-focus-key="checkin-body" placeholder="One line is enough…" aria-label="A few words about today">${entry?.body || ''}</textarea>
          ${album(entry, today)}`, { sub: 'Saved in your journal.' })}
        <button class="btn primary checkin-done" data-action="finish">${icon('tick')} ${done ? 'Back to Home' : 'Done for today'}</button>
        ${canRemind && s.checkIn !== 'remind' ? html`<button class="link small center" data-action="remind">${icon('bell')} Remind me every evening at ${s.checkInAt}</button>` : ''}
      </div>`;
  },
  mount(root) { fillThumbs(root); },
  actions: {
    ...albumActions,
    mood: el => setMood(el.dataset.value),
    toggle: el => (store.find('tasks', el.dataset.id) ? toggleTask(el.dataset.id) : toggleHabit(el.dataset.id)),
    edit: el => go('tasks', { open: el.dataset.id }),
    tomorrow: el => moveOn([el.dataset.id]),
    'all-tomorrow': () => moveOn(checkinDay(store.state, todayKey()).tasks.map(t => t.id)),
    water: () => addWater(store, todayKey(), store.state.settings.waterGlass),
    expense: () => { addMoney('expense'); },
    say: () => { flush(); endVoice(); openSay(); },
    voice: () => { toggleVoice('#checkin-body'); },
    another: () => { skip += 1; refresh(); },
    write: el => { pending = { date: el.dataset.day, body: el.value }; clearTimeout(timer); timer = setTimeout(flush, 500); },
    remind: () => { store.setSettings({ checkIn: 'remind' }); turnOnReminders(); toast(`Nexus will remind you at ${store.state.settings.checkInAt}. You can change the time in Settings.`, { timeout: 7000 }); },
    finish: () => {
      flush();
      const today = todayKey();
      if (store.state.settings.checkInDone !== today) {
        store.setSettings({ checkInDone: today });
        const streak = writingStreak(store.state.notes, today);
        toast(streak > 1 ? `Day closed. ${streak} days in a row in your journal. Sleep well.` : 'Day closed. Sleep well.');
      }
      go('dashboard');
    },
  },
};
