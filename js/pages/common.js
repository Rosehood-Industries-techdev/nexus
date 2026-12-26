// Building blocks shared by every page.
import { store } from '../store.js';
import { html, icon, toast } from '../ui.js';
import { clearParams } from '../app.js';

export const pageHeader = ({ eyebrow, title, subtitle, actions }) => html`
  <header class="page-head">
    <div>
      ${eyebrow ? html`<span class="eyebrow">${eyebrow}</span>` : ''}
      <h1>${title}</h1>
      ${subtitle ? html`<p class="subtitle">${subtitle}</p>` : ''}
    </div>
    ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
  </header>`;

export const primaryButton = (action, label, iconName = 'plus') => html`<button class="btn primary" data-action="${action}">${icon(iconName)} ${label}</button>`;

export const stat = (label, value, sub = '', tone = '') => html`
  <div class="stat ${tone}">
    <span class="stat-label">${label}</span>
    <strong class="stat-value">${value}</strong>
    ${sub ? html`<span class="stat-sub">${sub}</span>` : ''}
  </div>`;

export const panel = (title, body, { action, cls = '', sub, foot } = {}) => html`
  <section class="panel ${cls}">
    ${title ? html`<header class="panel-head"><div><h2>${title}</h2>${sub ? html`<p class="muted small">${sub}</p>` : ''}</div>${action || ''}</header>` : ''}
    ${body}${foot || ''}
  </section>`;

export const segmented = (action, options, current, label) => html`
  <div class="segmented" role="group" aria-label="${label}">
    ${Object.entries(options).map(([value, text]) => html`<button type="button" data-action="${action}" data-value="${value}" aria-pressed="${value === current}" class="${value === current ? 'on' : ''}">${text}</button>`)}
  </div>`;

/** Deletes immediately and offers Undo, which is friendlier than a confirmation for small items. */
export function removeWithUndo(collection, id, label) {
  const removed = store.remove(collection, id);
  if (removed) toast(`${label} deleted.`, { actionLabel: 'Undo', onAction: () => store.restore(removed) });
}

/** If the page was opened from search with ?open=id, run `fn` for that item once. */
export function openFromParams(params, collection, fn) {
  if (!params.open) return;
  const item = store.find(collection, params.open);
  clearParams();
  if (item) setTimeout(() => fn(item), 0);
}

/** "0.4 more than the week before", or nothing if there is nothing to compare with. */
export function weekChange(now, before, show, least) {
  if (now === null || before === null) return '';
  const d = now - before;
  return Math.abs(d) < least ? 'same as the week before' : `${show(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the week before`;
}

export const stars = rating => html`<span class="stars" aria-label="${rating || 0} out of 5">${[1, 2, 3, 4, 5].map(i => icon('star', i <= (rating || 0) ? 'on' : ''))}</span>`;
