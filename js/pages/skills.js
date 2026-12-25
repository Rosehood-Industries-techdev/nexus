import { store } from '../store.js';
import { html, icon, empty, openForm } from '../ui.js';
import { sum, fmtNumber } from '../util.js';
import { pageHeader, primaryButton, stat, removeWithUndo, openFromParams } from './common.js';

export const SKILL_LEVELS = { 1: 'Beginner', 2: 'Novice', 3: 'Intermediate', 4: 'Advanced', 5: 'Expert' };

const fields = [
  { name: 'name', label: 'Skill', required: true, placeholder: 'e.g. Public speaking' },
  { name: 'category', label: 'Category', half: true, placeholder: 'e.g. Communication' },
  { name: 'hours', label: 'Hours practised so far', type: 'number', min: 0, step: 0.5, half: true },
  { name: 'level', label: 'Current level', type: 'select', options: SKILL_LEVELS, half: true },
  { name: 'target', label: 'Goal level', type: 'select', options: SKILL_LEVELS, half: true },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, placeholder: 'Resources, what to practise next…' },
];

const normalize = d => ({ ...d, level: Number(d.level) || 1, target: Math.max(Number(d.target) || 1, Number(d.level) || 1), hours: Number(d.hours) || 0 });

function edit(skill) {
  openForm({
    title: skill ? 'Edit skill' : 'Add a skill',
    fields,
    values: skill || { level: 1, target: 3, hours: 0 },
    submitLabel: skill ? 'Save changes' : 'Add skill',
    onSubmit: data => { skill ? store.update('skills', skill.id, normalize(data)) : store.add('skills', normalize(data)); },
    onDelete: skill ? () => removeWithUndo('skills', skill.id, `“${skill.name}”`) : null,
  });
}

function practice(skill) {
  openForm({
    title: `Log practice · ${skill.name}`,
    fields: [{ name: 'hours', label: 'Hours practised', type: 'number', min: 0.25, step: 0.25, required: true, value: 1 }],
    submitLabel: 'Log practice',
    onSubmit: ({ hours }) => { store.update('skills', skill.id, { hours: (Number(skill.hours) || 0) + hours, lastPractised: new Date().toISOString() }); },
  });
}

const levelDots = (level, target) => html`<span class="dots" aria-label="Level ${level} of 5, goal ${target}">
  ${[1, 2, 3, 4, 5].map(i => html`<i class="${i <= level ? 'on' : i <= target ? 'goal' : ''}"></i>`)}
</span>`;

function card(s) {
  return html`<article class="card skill">
    <div class="card-top">
      <div>
        <h3><button class="link" data-action="edit" data-id="${s.id}">${s.name}</button></h3>
        <p class="muted small">${s.category || 'General'}</p>
      </div>
      <button class="icon-btn" data-action="edit" data-id="${s.id}" aria-label="Edit ${s.name}">${icon('edit')}</button>
    </div>
    <div class="skill-level">
      ${levelDots(s.level, s.target)}
      <span class="small">${SKILL_LEVELS[s.level]}${s.target > s.level ? html` <span class="muted">→ ${SKILL_LEVELS[s.target]}</span>` : ''}</span>
    </div>
    <div class="card-foot">
      <span class="small muted">${icon('clock')} ${fmtNumber(s.hours)} h practised</span>
      <button class="btn sm" data-action="practice" data-id="${s.id}">Log practice</button>
    </div>
  </article>`;
}

export default {
  title: 'Skills',
  render({ state }) {
    const skills = [...state.skills].sort((a, b) => (b.level - a.level) || a.name.localeCompare(b.name));
    const categories = [...new Set(skills.map(s => s.category || 'General'))].sort();
    return html`
      ${pageHeader({ eyebrow: 'Mind', title: 'Skills', subtitle: 'Track what you are getting better at and where you want to be.', actions: primaryButton('add', 'Add skill') })}
      <div class="stats">
        ${stat('Skills', skills.length)}
        ${stat('Hours practised', fmtNumber(sum(skills, s => s.hours)))}
        ${stat('Advanced or expert', skills.filter(s => s.level >= 4).length)}
        ${stat('Goals reached', skills.filter(s => s.level >= s.target).length, skills.length ? `of ${skills.length}` : '')}
      </div>
      ${skills.length ? categories.map(cat => html`
        <h2 class="section-title">${cat}</h2>
        <div class="card-grid">${skills.filter(s => (s.category || 'General') === cat).map(card)}</div>`)
        : empty({ iconName: 'spark', title: 'What are you learning?', text: 'Add a skill, set a goal level and log practice to watch it grow.', action: { id: 'add', label: 'Add your first skill' } })}`;
  },
  mount(root, { params }) { openFromParams(params, 'skills', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('skills', el.dataset.id)),
    practice: el => practice(store.find('skills', el.dataset.id)),
  },
};
