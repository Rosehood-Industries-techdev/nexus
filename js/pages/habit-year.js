// A year of habits on one screen: twelve small months.
import { store } from '../store.js';
import { html, icon, openDialog } from '../ui.js';
import { fmtDate, parseKey, plural, todayKey } from '../util.js';
import { habitYear, habitYears } from '../logic/habit-year.js';
import { isQuit } from '../logic/habits.js';
import { stat } from './common.js';

const WORDS = { none: '', off: 'day off', slip: 'slipped', 0: 'not done', 1: 'partly done', 2: 'partly done', 3: 'partly done', 4: 'done' };

/** Opens the year of one habit, or of all when there is no id. */
export function openYear(id = null) {
  const today = todayKey();
  const habits = id ? [store.find('habits', id)] : store.state.habits.filter(h => !isQuit(h));
  if (!habits.length) return null;
  const one = id ? habits[0] : null;
  const quit = one && isQuit(one);
  const years = habitYears(habits, today);
  let year = years.at(-1);
  const draw = () => {
    const y = habitYear(habits, year, today);
    return html`
      <div class="day-nav"><button type="button" class="icon-btn" data-step="-1" aria-label="Year before" ${year <= years[0] ? 'disabled' : ''}>${icon('left')}</button><strong>${year}</strong><button type="button" class="icon-btn" data-step="1" aria-label="Next year" ${year >= years.at(-1) ? 'disabled' : ''}>${icon('right')}</button></div>
      <div class="stats tight three">${stat(quit ? 'Free days' : one ? 'Days done' : 'Active days', y.done)}${stat(one?.frequency === 'weekly' ? 'Of all days' : 'Of the days', `${y.share}%`)}${stat('Longest row', y.run, y.run === 1 ? 'day' : 'days')}</div>
      <div class="year c-${one?.color || 'violet'} ${one ? '' : 'all'}">${y.months.map(m => html`<section role="img" aria-label="${parseKey(`${m.key}-01`).toLocaleDateString(undefined, { month: 'long' })}: ${m.done} of ${plural(m.of, 'day')}">
        <h3>${parseKey(`${m.key}-01`).toLocaleDateString(undefined, { month: 'short' })}<span>${m.of ? m.done : ''}</span></h3>
        <div>${m.days.map(d => (d ? html`<i class="y-${d.mark} ${d.day === today ? 'now' : ''}" title="${fmtDate(d.day)}${WORDS[d.mark] ? `: ${WORDS[d.mark]}` : ''}"></i>` : html`<i class="gap"></i>`))}</div></section>`)}</div>
      <p class="muted small year-key">${quit ? html`<i class="y-4"></i> free <i class="y-slip"></i> slipped` : one ? html`<i class="y-4"></i> done <i class="y-0"></i> not done <i class="y-off"></i> day off` : html`Less <i class="y-0"></i><i class="y-1"></i><i class="y-2"></i><i class="y-3"></i><i class="y-4"></i> more habits done`}</p>`;
  };
  return openDialog({
    title: one ? one.name : 'All habits', wide: true,
    body: html`<div class="year-view c-${one?.color || 'violet'} ${one ? '' : 'all'}">${draw()}</div>`,
    onOpen: dialog => {
      dialog.querySelector('.btn[data-close]').textContent = 'Close';
      dialog.addEventListener('click', event => {
        const step = event.target.closest('[data-step]');
        if (!step) return;
        year += Number(step.dataset.step);
        dialog.querySelector('.year-view').innerHTML = String(draw());
      });
    },
  });
}
