import { store } from '../store.js';
import { html, raw, icon, lineChart } from '../ui.js';
import { todayKey, addDays, addMonths, fmtDate, fmtMonth, monthKey, parseKey, plural } from '../util.js';
import { MOODS, averageMood, dropBlankEntries, entryFor, hasMemory, hasText, isEntry, monthDays, onThisDay, questionFor, saveEntry, writingStreak } from '../logic/journal.js';
import { clearParams, refresh } from '../app.js';
import { canSpeak, endVoice, toggleVoice } from '../voice.js';
import { album, albumActions, fillThumbs, thumbs } from './album.js';
import { pageHeader, panel, stat } from './common.js';
import { renderMarkdown } from './notes.js';

let day = null;   // the day on screen, null for today
let month = null; // the month in the calendar, null for the day's own
let skip = 0;     // how often another question was asked for

const TEMPLATE = '## Grateful for\n- \n\n## Today I will\n- [ ] \n\n## Notes\n';
const current = () => day || todayKey();

// Typing saves quietly a moment after the last keystroke, so the cursor never jumps.
let pending = null;
let timer = null;
function flush() {
  clearTimeout(timer);
  if (!pending) return;
  const { date, body } = pending;
  pending = null;
  saveEntry(store, date, { body }, { silent: true });
  const status = document.getElementById('journal-status');
  if (status) status.textContent = 'Saved';
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

/** Five faces to tap. The page needs a `mood` action. */
export const moodPicker = mood => html`<div class="moods" role="group" aria-label="Mood">
  ${Object.entries(MOODS).map(([value, label]) => html`<button type="button" class="mood m${value} ${Number(value) === mood ? 'on' : ''}" data-action="mood" data-value="${value}" aria-pressed="${Number(value) === mood}">${icon(`mood${value}`)}<span>${label}</span></button>`)}
</div>`;
/** Tapping the chosen mood again takes it away. */
export function setMood(value, date = todayKey()) {
  flush();
  const mood = Number(value);
  saveEntry(store, date, { mood: entryFor(store.state.notes, date)?.mood === mood ? null : mood });
}

function show(date) {
  endVoice();
  flush();
  day = date === todayKey() ? null : date;
  month = null;
  skip = 0;
  refresh();
}

function calendar(notes, today) {
  const shown = month || monthKey(current());
  const entries = new Map(notes.filter(isEntry).map(n => [n.journalDate, n]));
  return panel('', html`
    <div class="cal-head"><button class="icon-btn" data-action="month" data-step="-1" aria-label="Previous month">${icon('left')}</button><h2>${fmtMonth(shown)}</h2><button class="icon-btn" data-action="month" data-step="1" aria-label="Next month" ${shown >= monthKey(today) ? 'disabled' : ''}>${icon('right')}</button></div>
    <div class="cal">
      ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => html`<span class="cal-day-name" aria-hidden="true">${d}</span>`)}
      ${monthDays(shown).map(d => {
        if (!d) return html`<span></span>`;
        const entry = entries.get(d);
        const label = `${fmtDate(d)}${entry?.mood ? `, ${MOODS[entry.mood]}` : ''}${hasText(entry) ? ', written' : ''}${entry?.photos?.length ? ', with photos' : ''}`;
        return html`<button class="cal-day ${entry?.mood ? `m${entry.mood}` : ''} ${hasMemory(entry) ? 'written' : ''} ${d === current() ? 'on' : ''}" data-action="day" data-day="${d}" aria-label="${label}" ${d === current() ? html`aria-current="date"` : ''} ${d > today ? 'disabled' : ''}>${Number(d.slice(8))}</button>`;
      })}
    </div>
    <p class="muted small">The colour is your mood, and a dot means you wrote something or added a photo.</p>`);
}

export default {
  title: 'Journal',
  leave() { endVoice(); flush(); dropBlankEntries(store); day = null; month = null; skip = 0; },
  render() {
    flush(); // silent, so typing that was not saved yet is not lost
    const { notes } = store.state;
    const today = todayKey();
    const date = current();
    const entry = entryFor(notes, date);
    const ownTitle = entry?.title && !entry.title.startsWith('Journal ·') ? entry.title : '';
    const memories = onThisDay(notes, date);
    const mood = averageMood(notes, addDays(today, -29), today);
    const streak = writingStreak(notes, today);
    const rated = notes.filter(n => isEntry(n) && n.mood && n.journalDate > addDays(today, -30) && n.journalDate <= today).sort((a, b) => a.journalDate.localeCompare(b.journalDate));
    const inMonth = notes.filter(n => isEntry(n) && monthKey(n.journalDate) === monthKey(today)).length;
    return html`
      ${pageHeader({ eyebrow: 'Journal', title: 'Journal', subtitle: 'A page for every day.' })}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous day">${icon('left')}</button>
        <strong>${parseKey(date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next day" ${date >= today ? 'disabled' : ''}>${icon('right')}</button>
        ${date !== today ? html`<button class="btn sm" data-action="today">Today</button>` : ''}
      </div>
      <div class="grid-2-1">
        <div class="stack">
          ${panel(date === today ? 'How are you today?' : 'How were you that day?', moodPicker(entry?.mood))}
          ${panel(ownTitle || 'Your day', html`
            <div class="question"><p>${icon('spark')} ${questionFor(date, skip)}</p>
              <div class="chips">${canSpeak ? html`<button class="chip btn-chip" data-action="voice">${icon('mic')} Speak</button>` : ''}<button class="chip btn-chip" data-action="answer">Write about this</button><button class="chip btn-chip" data-action="another">Another question</button>${hasText(entry) ? '' : html`<button class="chip btn-chip" data-action="template">Use a template</button>`}</div></div>
            <textarea id="journal-body" class="journal-body" data-day="${date}" data-input="write" data-focus-key="journal-body" placeholder="Write as much or as little as you like…" aria-label="Your journal for this day">${entry?.body || ''}</textarea>
            ${album(entry, date)}`,
            { action: html`<span class="small muted" id="journal-status" aria-live="polite">${hasText(entry) ? 'Saved' : ''}</span>` })}
          ${memories.length ? panel('On this day', html`<ul class="memories">${memories.map(({ entry: e, ago }) => html`<li>
              <button class="link" data-action="day" data-day="${e.journalDate}"><strong>${ago}</strong> <span class="muted small">${fmtDate(e.journalDate)}${e.mood ? ` · ${MOODS[e.mood]}` : ''}</span></button>
              <div class="prose memory">${raw(renderMarkdown(e.body || ''))}</div>${thumbs(e)}</li>`)}</ul>`) : ''}
        </div>
        <div class="stack">
          ${calendar(notes, today)}
          ${panel('Lately', html`<div class="stats tight pair">${stat('In a row', plural(streak, 'day'))}${stat('This month', plural(inMonth, 'entry', 'entries'))}</div>
            ${rated.length > 1 ? html`<h3 class="group-title">Mood, last 30 days${mood ? ` · mostly ${MOODS[Math.round(mood)].toLowerCase()}` : ''}</h3>${lineChart(rated.map(n => ({ label: fmtDate(n.journalDate), value: n.mood })), { height: 110, format: v => MOODS[v] })}` : html`<p class="muted small lately-note">Tap a face each day to see how your mood moves.</p>`}`)}
        </div>
      </div>`;
  },
  mount(root, { params }) {
    fillThumbs(root);
    if (!params.open && !params.day) return;
    const date = params.day || store.find('notes', params.open)?.journalDate;
    clearParams();
    if (date) show(date > todayKey() ? todayKey() : date);
  },
  actions: {
    ...albumActions,
    voice: () => { toggleVoice('#journal-body'); },
    mood: el => setMood(el.dataset.value, current()),
    prev: () => show(addDays(current(), -1)),
    next: () => show(addDays(current(), 1)),
    today: () => show(todayKey()),
    day: el => { show(el.dataset.day); window.scrollTo(0, 0); },
    month: el => { month = addMonths(month || monthKey(current()), Number(el.dataset.step)); refresh(); },
    another: () => { skip += 1; refresh(); },
    answer: () => {
      const box = document.getElementById('journal-body');
      const text = box.value.trimEnd();
      box.value = `${text}${text ? '\n\n' : ''}**${questionFor(current(), skip)}**\n`;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    },
    template: () => { saveEntry(store, current(), { body: TEMPLATE }); document.getElementById('journal-body').focus(); },
    write: el => {
      pending = { date: el.dataset.day, body: el.value }; // the day on screen, also when it is past midnight
      const status = document.getElementById('journal-status');
      if (status) status.textContent = 'Saving…';
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    },
  },
};
