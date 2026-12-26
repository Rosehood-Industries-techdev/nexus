// How an exercise develops: a line over time, with the best and the latest.
import { store } from '../store.js';
import { html, icon, lineChart, openDialog } from '../ui.js';
import { addDays, fmtDate, fmtExact, plural, relDay, todayKey } from '../util.js';
import { exerciseKey } from '../logic/exercises.js';
import { METRICS, histories, pointsOf, progressList, trend } from '../logic/progress.js';
import { describeGroups } from '../logic/training.js';
import { panel, segmented, stat } from './common.js';

const PERIODS = { 90: '3 months', 365: 'Year', all: 'All' };
const SHOWN = 5;
const MOST_DOTS = 40;
const unitOf = (metric, weight) => ({ weight, e1rm: weight, volume: weight, reps: 'reps', total: 'reps' })[metric];
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtExact(Math.abs(v))}`;

/** Opens the progress of the exercise with this name. */
export function openProgress(name) {
  const h = histories(store.state.workouts).get(exerciseKey(name));
  if (!h) return null;
  const metrics = METRICS[h.kind];
  let metric = Object.keys(metrics)[0];
  let period = pointsOf(h, metric, addDays(todayKey(), -89)).length > 1 ? '90' : 'all';
  const draw = () => {
    const unit = h.kind === 'rounds' ? 'min' : unitOf(metric, store.state.settings.weightUnit);
    const points = pointsOf(h, metric, period === 'all' ? '' : addDays(todayKey(), 1 - Number(period)));
    const t = trend(points);
    const show = v => `${fmtExact(v)} ${unit}`;
    return html`
      ${Object.keys(metrics).length > 1 ? segmented('metric', metrics, metric, 'Show') : ''}
      ${segmented('period', PERIODS, period, 'Period')}
      ${t ? html`<div class="stats tight three">${stat('Latest', show(t.last.value), relDay(t.last.date))}${stat('Best', show(t.best.value), fmtDate(t.best.date))}${stat('Change', points.length > 1 ? `${signed(t.change)} ${unit}` : '–', points.length > 1 ? `since ${fmtDate(t.first.date)}` : '')}</div>` : ''}
      ${points.length > 1 ? lineChart(points.map(p => ({ label: fmtDate(p.date), value: p.value })), { height: 170, format: show, scale: true, dots: points.length <= MOST_DOTS })
        : html`<p class="muted small">${points.length ? 'Only one day in this period. Pick a longer one, or train it again to see a line.' : 'Nothing in this period.'}</p>`}
      ${metric === 'e1rm' ? html`<p class="muted small">What you could probably lift once, worked out from your sets: weight × (1 + reps ÷ 30).</p>` : metric === 'volume' ? html`<p class="muted small">Sets × reps × weight, added up for the day.</p>` : ''}
      <h3 class="group-title">Lately</h3>
      <ul class="plain-list compact">${h.points.slice(-8).reverse().map(p => html`<li><span>${fmtDate(p.date)}</span><span class="muted small">${describeGroups(p.groups, store.state.settings.weightUnit, h.rounds)}</span></li>`)}</ul>`;
  };
  return openDialog({
    title: h.name, wide: true,
    body: html`<div class="progress-view">${draw()}</div>`,
    onOpen: dialog => {
      dialog.querySelector('.btn[data-close]').textContent = 'Close';
      dialog.addEventListener('click', event => {
        const button = event.target.closest('.segmented [data-value]');
        if (!button) return;
        const { action, value } = button.dataset;
        if (action === 'metric') metric = value;
        else period = value;
        dialog.querySelector('.progress-view').innerHTML = String(draw());
        dialog.querySelector(`.segmented [data-action="${action}"][data-value="${value}"]`).focus();
      });
    },
  });
}

/** The exercises done more than once, on the Workouts page. */
export function progressPanel(workouts, unit, all) {
  const list = progressList(workouts);
  if (!list.length) return '';
  const line = h => {
    const metric = Object.keys(METRICS[h.kind])[0];
    const t = trend(pointsOf(h, metric));
    const name = h.kind === 'rounds' ? 'min' : unitOf(metric, unit);
    return html`<li><button class="link food" data-action="progress" data-name="${h.name}">${h.name}<span class="muted small">${plural(h.points.length, 'day')} · best ${fmtExact(t.best.value)} ${name}</span></button>
      <span class="small ${t.change > 0 ? 'good-text' : 'muted'}">${t.change ? `${signed(t.change)} ${name}` : 'steady'}</span></li>`;
  };
  return panel('Your progress', html`<ul class="plain-list compact">${(all ? list : list.slice(0, SHOWN)).map(line)}</ul>
    ${list.length > SHOWN ? html`<button class="link small" data-action="all-progress">${all ? 'Show fewer' : `Show all ${list.length}`}</button>` : ''}`, { sub: 'Since you started logging. Tap one for its chart.' });
}
