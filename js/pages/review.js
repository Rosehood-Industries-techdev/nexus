import { store } from '../store.js';
import { html, icon } from '../ui.js';
import { addDays, fmtDate, fmtMinutes, parseKey, plural, todayKey, weekStart } from '../util.js';
import { hasAnything, patterns, reviewWeek, weekReview } from '../logic/review.js';
import { MOODS } from '../logic/journal.js';
import { fmtHours } from '../logic/sleep.js';
import { go, refresh } from '../app.js';
import { pageHeader, panel, stat } from './common.js';

let week = null; // Monday of the week shown; null = the one worth looking at now
const thisWeek = () => weekStart(todayKey());
const shownWeek = () => week || reviewWeek() || thisWeek();

const score = v => v.toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** "0.4 more than the week before", or nothing if there is nothing to compare with. */
function change(now, before, show, least) {
  if (now === null || before === null) return '';
  const d = now - before;
  return Math.abs(d) < least ? 'same as the week before' : `${show(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the week before`;
}

const PATTERNS = {
  'sleep-mood': p => ['moon', `After ${fmtHours(p.split)} of sleep or more, your mood is ${score(p.a)} out of 5 on average. After shorter nights it is ${score(p.b)}.`],
  'workout-mood': p => ['dumbbell', `On days with a workout your mood is ${score(p.a)} out of 5 on average, and ${score(p.b)} on other days.`],
  'habits-mood': p => ['flame', `When you do at least half of your habits, your mood is ${score(p.a)} out of 5 on average. On other days it is ${score(p.b)}.`],
  'focus-mood': p => ['play', `On days with 25 minutes of focus or more, your mood is ${score(p.a)} out of 5 on average, and ${score(p.b)} on other days.`],
  'workout-sleep': p => ['moon', `The night after a workout you sleep ${fmtHours(p.a)} on average, and ${fmtHours(p.b)} after other days.`],
  'sleep-focus': p => ['play', `After ${fmtHours(p.split)} of sleep or more you focus ${fmtMinutes(p.a)} a day on average. After shorter nights it is ${fmtMinutes(p.b)}.`],
};

const ROWS = [
  ['Mood', d => (d.mood ? html`<span class="mood-dot m${d.mood}" title="${MOODS[d.mood]}">${icon(`mood${d.mood}`)}</span>` : '')],
  ['Sleep', d => (d.sleep !== null ? score(d.sleep).replace(/[.,]0$/, '') : '')],
  ['Habits', d => (d.habitsDue ? `${d.habitsDone}/${d.habitsDue}` : '')],
  ['Workout', d => (d.workouts ? icon('tick') : '')],
  ['Focus', d => (d.focus ? (d.focus < 60 ? `${Math.round(d.focus)}m` : `${score(d.focus / 60).replace(/[.,]0$/, '')}h`) : '')],
  ['Journal', d => (d.wrote ? icon('tick') : '')],
];

export default {
  title: 'Weekly review',
  leave() { week = null; },
  render({ state }) {
    const today = todayKey();
    const start = shownWeek();
    const r = weekReview(state, start, today);
    const before = weekReview(state, addDays(start, -7), today);
    const running = start === thisWeek();
    const found = patterns(state, today);
    return html`
      ${pageHeader({ eyebrow: 'Journal', title: 'Weekly review', subtitle: 'How your week went, on one page.' })}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Week before">${icon('left')}</button>
        <strong>${fmtDate(start)} – ${fmtDate(addDays(start, 6))}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next week" ${running ? 'disabled' : ''}>${icon('right')}</button>
        ${running ? '' : html`<button class="btn sm" data-action="now">This week</button>`}
      </div>
      ${hasAnything(r) ? html`
        <div class="stats">
          ${stat('Mood', r.mood === null ? '–' : score(r.mood), r.mood === null ? 'tap a mood each day' : change(r.mood, before.mood, score, 0.1) || `out of 5, from ${plural(r.moods, 'day')}`)}
          ${stat('Sleep', r.sleep === null ? '–' : fmtHours(r.sleep), r.sleep === null ? 'nothing logged' : change(r.sleep, before.sleep, fmtHours, 1 / 12) || `a night, from ${plural(r.nights, 'night')}`)}
          ${stat('Daily habits', r.habits === null ? '–' : `${Math.round(r.habits * 100)}%`, r.habits === null ? '' : change(r.habits, before.habits, v => `${Math.round(v * 100)} points`, 0.01) || 'done')}
          ${stat('Workouts', r.workouts, running ? plural(r.sets, 'set') : change(r.workouts, before.workouts, v => v, 1))}
          ${stat('Focus time', fmtMinutes(r.focus), running ? '' : change(r.focus, before.focus, fmtMinutes, 1))}
          ${stat('Tasks finished', r.tasks, running ? '' : change(r.tasks, before.tasks, v => v, 1))}
        </div>
        ${panel('Day by day', html`<div class="table-wrap"><table class="week-grid">
          <thead><tr><td></td>${r.days.map(d => html`<th scope="col" class="${d.date === today ? 'today' : ''}">${parseKey(d.date).toLocaleDateString(undefined, { weekday: 'narrow' })}<small>${Number(d.date.slice(8))}</small></th>`)}</tr></thead>
          <tbody>${ROWS.map(([label, cell]) => html`<tr><th scope="row">${label}</th>${r.days.map(d => html`<td class="${d.date === today ? 'today' : ''}">${d.ahead ? '' : cell(d) || html`<span class="none">·</span>`}</td>`)}</tr>`)}</tbody></table></div>`)}`
    : panel('', html`<p class="muted">Nothing was logged ${running ? 'this week yet' : 'in this week'}. Tap a mood, log your sleep or tick off a habit, and it shows here.</p>`)}
      ${panel('What goes together', found.length ? html`<ul class="pattern-list">${found.map(p => { const [name, text] = PATTERNS[p.id](p); return html`<li>${icon(name)}<div>${text}<span class="muted small goal-sub">From ${p.days} days</span></div></li>`; })}</ul>
          <p class="muted small">These happened together in the last 90 days. That does not have to mean one causes the other.</p>`
        : html`<p class="muted small">Nexus compares your mood, sleep, habits, workouts and focus time over 90 days, and only shows a pattern here when it is clear. That takes a few weeks of logging. So far you have ${plural(state.notes.filter(n => n.mood && n.journalDate > addDays(today, -90)).length, 'mood')} and ${plural(state.sleeps.filter(s => s.date > addDays(today, -90)).length, 'night')}.</p>`)}
      ${panel('One thing for next week', html`<p class="muted small">What went well, and what would you like to do differently?</p><button class="btn" data-action="write">${icon('edit')} Write it in your journal</button>`)}`;
  },
  mount() {
    // Seen, so the dashboard stops asking about this week.
    const now = reviewWeek();
    if (now && shownWeek() === now && store.state.settings.reviewSeen !== now) setTimeout(() => store.setSettings({ reviewSeen: now }), 0);
  },
  actions: {
    prev: () => { week = addDays(shownWeek(), -7); refresh(); },
    next: () => { week = addDays(shownWeek(), 7); refresh(); },
    now: () => { week = thisWeek(); refresh(); },
    write: () => { go('journal'); setTimeout(() => document.getElementById('journal-body')?.focus(), 50); },
  },
};
