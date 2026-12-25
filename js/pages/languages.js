import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError } from '../ui.js';
import { sum, fmtMinutes } from '../util.js';
import { CEFR } from '../logic/leveling.js';
import { pageHeader, primaryButton, stat, removeWithUndo, openFromParams } from './common.js';

const LEVEL_NAMES = { A1: 'A1 · Beginner', A2: 'A2 · Elementary', B1: 'B1 · Intermediate', B2: 'B2 · Upper intermediate', C1: 'C1 · Advanced', C2: 'C2 · Proficient' };

const fields = [
  { name: 'name', label: 'Language', required: true, placeholder: 'e.g. Spanish' },
  { name: 'level', label: 'Current level', type: 'select', options: LEVEL_NAMES, half: true },
  { name: 'goal', label: 'Goal level', type: 'select', options: LEVEL_NAMES, half: true },
  { name: 'minutes', label: 'Minutes practised so far', type: 'number', min: 0, half: true },
  { name: 'method', label: 'How you practise', half: true, placeholder: 'e.g. App, tutor, podcasts' },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
];

const normalize = d => {
  const level = CEFR.includes(d.level) ? d.level : 'A1';
  const goal = CEFR.indexOf(d.goal) >= CEFR.indexOf(level) ? d.goal : level;
  return { ...d, level, goal, minutes: Number(d.minutes) || 0 };
};

function edit(lang) {
  openForm({
    title: lang ? 'Edit language' : 'Add a language',
    fields,
    values: lang || { level: 'A1', goal: 'B1', minutes: 0 },
    submitLabel: lang ? 'Save changes' : 'Add language',
    onSubmit: (data, form) => {
      if (CEFR.indexOf(data.goal) < CEFR.indexOf(data.level)) return fieldError(form, 'goal', `Pick a goal at or above your current level (${data.level}).`);
      lang ? store.update('languages', lang.id, normalize(data)) : store.add('languages', normalize(data));
    },
    onDelete: lang ? () => removeWithUndo('languages', lang.id, lang.name) : null,
  });
}

function practice(lang) {
  openForm({
    title: `Log practice · ${lang.name}`,
    fields: [{ name: 'minutes', label: 'Minutes practised', type: 'number', min: 1, required: true, value: 20 }],
    submitLabel: 'Log practice',
    onSubmit: ({ minutes }) => { store.update('languages', lang.id, { minutes: (Number(lang.minutes) || 0) + minutes }); },
  });
}

function card(l) {
  const at = CEFR.indexOf(l.level) + 1;
  const goal = CEFR.indexOf(l.goal) + 1;
  return html`<article class="card language">
    <div class="card-top">
      <div class="lang-title">
        <span class="lang-badge">${l.level}</span>
        <div>
          <h3><button class="link" data-action="edit" data-id="${l.id}">${l.name}</button></h3>
          <p class="muted small">${LEVEL_NAMES[l.level].split(' · ')[1]}${l.method ? ` · ${l.method}` : ''}</p>
        </div>
      </div>
      <button class="icon-btn" data-action="edit" data-id="${l.id}" aria-label="Edit ${l.name}">${icon('edit')}</button>
    </div>
    <div class="cefr" aria-label="Level ${l.level}, goal ${l.goal}">
      ${CEFR.map((c, i) => html`<span class="${i < at ? 'on' : i < goal ? 'goal' : ''}">${c}</span>`)}
    </div>
    ${bar((at / goal) * 100, { label: `Progress to ${l.goal}` })}
    <div class="card-foot">
      <span class="small muted">${icon('clock')} ${fmtMinutes(l.minutes)} practised · goal ${l.goal}</span>
      <button class="btn sm" data-action="practice" data-id="${l.id}">Log practice</button>
    </div>
  </article>`;
}

export default {
  title: 'Languages',
  render({ state }) {
    const langs = [...state.languages].sort((a, b) => CEFR.indexOf(b.level) - CEFR.indexOf(a.level));
    return html`
      ${pageHeader({ eyebrow: 'Mind', title: 'Languages', subtitle: 'Levels follow the CEFR scale, from A1 (beginner) to C2 (proficient).', actions: primaryButton('add', 'Add language') })}
      <div class="stats">
        ${stat('Languages', langs.length)}
        ${stat('Time practised', fmtMinutes(sum(langs, l => l.minutes)))}
        ${stat('Conversational (B1+)', langs.filter(l => CEFR.indexOf(l.level) >= 2).length)}
        ${stat('Goals reached', langs.filter(l => l.level === l.goal).length, langs.length ? `of ${langs.length}` : '')}
      </div>
      ${langs.length ? html`<div class="card-grid">${langs.map(card)}</div>`
        : empty({ iconName: 'globe', title: 'Learning a language?', text: 'Add it with your current level and a goal, then log practice as you go.', action: { id: 'add', label: 'Add a language' } })}`;
  },
  mount(root, { params }) { openFromParams(params, 'languages', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('languages', el.dataset.id)),
    practice: el => practice(store.find('languages', el.dataset.id)),
  },
};
