// Front and back muscle map. The outlines come from MuscleMap (MIT licence, see bodymap-data.js).
// The colours are MuscleMap's defaults: everything light grey, a grey head with dark hair, and trained muscles on its
// "workout" heat scale from yellow to red. Body parts Nexus does not track (hands, knees, feet…) cannot be selected.
// Each muscle is one <g data-muscle> holding all of its shapes, so it is coloured, hovered and selected as one.
import { html } from './ui.js';
import { MUSCLES } from './logic/fitness.js';
import { BODIES } from './bodymap-data.js';

function figure(view, label, load, selected) {
  // The selected muscle is drawn last so its outline is not hidden under a neighbour.
  const entries = Object.entries(view.muscles).sort(([a], [b]) => (a === selected) - (b === selected));
  const groups = entries.map(([muscle, shapes]) => {
    const info = load[muscle] || { sets: 0, level: 0 };
    const name = `${MUSCLES[muscle]}: ${info.sets} sets`;
    const paths = shapes.map(d => `<path d="${d}"/>`).join('');
    return `<g class="muscle l${info.level}${muscle === selected ? ' selected' : ''}" data-action="muscle" data-muscle="${muscle}" tabindex="0" role="button" aria-label="${name}" aria-pressed="${muscle === selected}"><title>${name}</title>${paths}</g>`;
  }).join('');
  const part = (cls, paths) => `<g class="${cls}" aria-hidden="true">${paths.map(d => `<path d="${d}"/>`).join('')}</g>`;
  const body = part('body-part', view.body) + part('body-head', view.head) + part('body-hair', view.hair);
  return html`<figure class="body-figure">
    <svg viewBox="${view.viewBox}" role="group" aria-label="${label} view">${html([body + groups])}</svg>
    <figcaption>${label}</figcaption>
  </figure>`;
}

/** Front and back figures of the `model` body ('male' or 'female'), coloured by `load` ({ muscle: { sets, level 0–5 } }). */
export function bodyMap(load, selected, model = 'male') {
  const body = BODIES[model] || BODIES.male;
  return html`<div class="body-map">${figure(body.front, 'Front', load, selected)}${figure(body.back, 'Back', load, selected)}</div>`;
}
