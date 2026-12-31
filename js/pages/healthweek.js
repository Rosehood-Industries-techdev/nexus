// The week's sleep, training, food, water and weight on one page.
import { html, icon } from '../ui.js';
import { addDays, fmtDate, fmtExact, fmtNumber, parseKey, plural, todayKey, weekStart } from '../util.js';
import { hasHealth, healthWeek } from '../logic/health-week.js';
import { MUSCLES } from '../logic/fitness.js';
import { fmtHours } from '../logic/sleep.js';
import { fmtWater } from '../logic/water.js';
import { go, refresh } from '../app.js';
import { pageHeader, panel, stat, weekChange } from './common.js';
import { openProgress } from './progress.js';

let week = null; // Monday of the week shown; null = this week, or the last one on a Monday
const thisWeek = () => weekStart(todayKey());
const shownWeek = () => week || (todayKey() === thisWeek() ? addDays(thisWeek(), -7) : thisWeek());

/** Opens the page on a certain week. */
export const showHealthWeek = start => { go('healthweek'); setTimeout(() => { week = start; refresh(); }, 0); };

const whole = v => fmtNumber(Math.round(v));
const short = v => (v >= 1000 ? `${fmtExact(Math.round(v / 100) / 10)}k` : whole(v));
const ROWS = [
  ['Sleep', d => d.sleep !== null && fmtExact(Math.round(d.sleep * 10) / 10)],
  ['Sets', d => (d.sets || (d.workouts ? icon('tick') : false))],
  ['kcal', d => d.calories !== null && short(d.calories)],
  ['Protein', d => d.protein !== null && whole(d.protein)],
  ['Water', d => d.water !== null && fmtExact(Math.round(d.water / 100) / 10)],
];

/** What stands out, in plain sentences. Only facts from the user's own log. */
function highlights(w) {
  const list = [];
  const goal = (g, name, text) => { if (g.hit !== null && g.days) list.push([name, text(g)]); };
  goal(w.sleep, 'moon', g => `You slept ${fmtHours(g.target)} or more on ${g.hit} of ${plural(g.days, 'night')}.`);
  goal(w.calories, 'meal', g => `Your calories were close to your ${whole(g.target)} kcal target on ${g.hit} of ${plural(g.days, 'day')} you logged food.`);
  goal(w.protein, 'meal', g => `You reached ${whole(g.target)} g of protein on ${g.hit} of ${plural(g.days, 'day')}.`);
  goal(w.water, 'drop', g => `You reached your ${fmtWater(g.target)} of water on ${g.hit} of ${plural(g.days, 'day')} you logged it.`);
  if (w.trained.length) list.push(['body', `Most trained: ${w.trained.slice(0, 3).map(t => `${MUSCLES[t.muscle].toLowerCase()} (${plural(t.sets, 'set')})`).join(', ')}.${w.untrained.length ? ` Not trained: ${w.untrained.slice(0, 5).map(m => MUSCLES[m].toLowerCase()).join(', ')}${w.untrained.length > 5 ? ` and ${w.untrained.length - 5} more` : ''}.` : ''}`]);
  return list;
}

export default {
  title: 'Health week',
  leave() { week = null; },
  render({ state }) {
    const today = todayKey();
    const start = shownWeek();
    const running = start === thisWeek();
    const w = healthWeek(state, start, today);
    const before = healthWeek(state, addDays(start, -7), today);
    const unit = state.settings.weightUnit;
    const average = (key, show, least, empty) => {
      const [now, last] = [w[key], before[key]];
      return stat({ sleep: 'Sleep', calories: 'Calories', protein: 'Protein', water: 'Water' }[key], now.mean === null ? '–' : show(now.mean),
        now.mean === null ? empty : weekChange(now.mean, last.mean, show, least) || `a ${key === 'sleep' ? 'night' : 'day'}, from ${plural(now.days, key === 'sleep' ? 'night' : 'day')}`);
    };
    const now = w.days.find(d => d.date === today);
    const none = key => (now?.[key] ? 'counts from tomorrow' : 'nothing logged');
    return html`
      ${pageHeader({ eyebrow: 'Health', title: 'Health week', subtitle: 'Sleep, training, food, water and weight on one page.' })}
      <div class="day-nav">
        <button class="icon-btn" data-action="prev" aria-label="Week before">${icon('left')}</button>
        <strong>${fmtDate(start)} – ${fmtDate(addDays(start, 6))}</strong>
        <button class="icon-btn" data-action="next" aria-label="Next week" ${running ? 'disabled' : ''}>${icon('right')}</button>
        ${running ? '' : html`<button class="btn sm" data-action="now">This week</button>`}
      </div>
      ${hasHealth(w) ? html`
        <div class="stats">
          ${average('sleep', fmtHours, 1 / 12, 'nothing logged')}
          ${stat('Workouts', w.workouts, [w.sets && plural(w.sets, 'set'), w.minutes && `${whole(w.minutes)} min`].filter(Boolean).join(' · '))}
          ${average('calories', v => `${whole(v)} kcal`, 10, none('calories'))}
          ${average('protein', v => `${whole(v)} g`, 1, none('protein'))}
          ${average('water', fmtWater, 50, none('water'))}
          ${stat('Weight', w.weight ? `${fmtExact(w.weight.value)} ${unit}` : '–', !w.weight ? 'no weigh-in this week' : w.weight.change === null ? `on ${fmtDate(w.weight.date)}` : w.weight.change ? `${fmtExact(Math.abs(w.weight.change))} ${unit} ${w.weight.change > 0 ? 'up' : 'down'} since ${fmtDate(w.weight.since)}` : `same as ${fmtDate(w.weight.since)}`)}
        </div>
        ${panel('Day by day', html`<div class="table-wrap"><table class="week-grid">
          <thead><tr><td></td>${w.days.map(d => html`<th scope="col" class="${d.date === today ? 'today' : ''}">${parseKey(d.date).toLocaleDateString(undefined, { weekday: 'narrow' })}<small>${Number(d.date.slice(8))}</small></th>`)}</tr></thead>
          <tbody>${ROWS.map(([label, cell]) => html`<tr><th scope="row">${label}</th>${w.days.map(d => html`<td class="${d.date === today ? 'today' : ''}">${d.ahead ? '' : cell(d) || html`<span class="none">·</span>`}</td>`)}</tr>`)}</tbody></table></div>`,
          { sub: `Sleep in hours, protein in grams, water in litres.${running ? ' Food and water of today do not count in the averages yet.' : ''}` })}
        ${w.bests.length ? panel('New bests', html`<ul class="plain-list compact">${w.bests.map(b => html`<li><button class="link" data-action="progress" data-name="${b.name}">${b.name}</button><span class="small good-text">${b.kind === 'reps' ? `${fmtExact(b.before)} → ${fmtExact(b.value)} reps` : `${fmtExact(b.before)} → ${fmtExact(b.value)} ${unit}`}</span></li>`)}</ul>${w.bests.some(b => b.kind === 'weight') ? html`<p class="muted small">Weights are your estimated best for one lift.</p>` : ''}`) : ''}
        ${panel('The week in short', highlights(w).length ? html`<ul class="pattern-list">${highlights(w).map(([name, text]) => html`<li>${icon(name)}<div>${text}</div></li>`)}</ul><p class="muted small">You can change your targets in Settings.</p>` : html`<p class="muted small">Log a few more days to see how you did.</p>`)}`
    : panel('', html`<p class="muted">Nothing was logged ${running ? 'this week yet' : 'in this week'}. Log your sleep, a meal, water or a workout, and it shows here.</p>`)}`;
  },
  actions: {
    prev: () => { week = addDays(shownWeek(), -7); refresh(); },
    next: () => { week = addDays(shownWeek(), 7); refresh(); },
    now: () => { week = thisWeek(); refresh(); },
    progress: el => { openProgress(el.dataset.name); },
  },
};
