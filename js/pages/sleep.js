import { store } from '../store.js';
import { html, icon, empty, openForm, fieldError, barChart } from '../ui.js';
import { addDays, parseKey, plural, relDay, todayKey } from '../util.js';
import { RESTED, fmtHours, hoursBetween, lastNights, sleepAverage } from '../logic/sleep.js';
import { pageHeader, panel, primaryButton, removeWithUndo, stat } from './common.js';

/** Logs last night, or changes the night that is already there for that day. */
export function logSleep(entry) {
  const night = entry || store.state.sleeps.find(s => s.date === todayKey());
  const usual = [...store.state.sleeps].sort((a, b) => b.date.localeCompare(a.date))[0];
  const result = openForm({
    openMore: !!night,
    title: night ? 'Edit sleep' : 'How did you sleep?',
    fields: [
      { name: 'bed', label: 'Asleep at', type: 'time', half: true },
      { name: 'up', label: 'Awake at', type: 'time', half: true },
      { name: 'hours', label: 'Hours of sleep', type: 'number', min: 0.1, max: 24, step: 'any', required: true, half: true, hint: 'Filled in from the times. Take off time you were awake.' },
      { name: 'rested', label: 'How rested do you feel?', type: 'select', options: { '': 'Not set', ...RESTED }, half: true },
      { name: 'date', label: 'The day you woke up', type: 'date', required: true, half: true, more: true },
      { name: 'note', label: 'Note', half: true, more: true, placeholder: 'e.g. Coffee late' },
    ],
    values: night || { date: todayKey(), bed: usual?.bed || '', up: usual?.up || '', hours: hoursBetween(usual?.bed, usual?.up) },
    submitLabel: night ? 'Save' : 'Log sleep',
    onSubmit: (data, form) => {
      if (data.date > todayKey()) return fieldError(form, 'date', 'Choose today or an earlier day.');
      const record = { ...data, rested: Number(data.rested) || null };
      const same = store.state.sleeps.find(s => s.date === data.date);
      if (same && same.id !== night?.id) {
        if (night) return fieldError(form, 'date', 'This day already has a night. Edit that one instead.');
        store.update('sleeps', same.id, record);
      } else night ? store.update('sleeps', night.id, record) : store.add('sleeps', record);
    },
    onDelete: night ? () => removeWithUndo('sleeps', night.id, 'Night') : null,
  });
  const { elements } = document.querySelector('dialog.dialog:last-of-type form');
  const fill = () => { const hours = hoursBetween(elements.bed.value, elements.up.value); if (hours) { elements.hours.value = hours; elements.hours.setCustomValidity(''); } };
  elements.bed.addEventListener('input', fill);
  elements.up.addEventListener('input', fill);
  return result;
}

export default {
  title: 'Sleep',
  render({ state }) {
    const today = todayKey();
    const target = Number(state.settings.sleepTarget) || 0;
    const header = actions => pageHeader({ eyebrow: 'Health', title: 'Sleep', subtitle: 'How long you slept, and how it felt.', actions });
    if (!state.sleeps.length) return html`${header()}${empty({ iconName: 'moon', title: 'Log last night', text: 'Fill in when you fell asleep and woke up, and how rested you feel. After a week you can see the pattern.', action: { id: 'add', label: 'Log sleep' } })}`;
    const last = state.sleeps.find(s => s.date === today);
    const week = sleepAverage(state.sleeps, addDays(today, -6), today);
    const before = sleepAverage(state.sleeps, addDays(today, -13), addDays(today, -7));
    const change = week.hours !== null && before.hours !== null ? week.hours - before.hours : null;
    const nights = lastNights(state.sleeps, today);
    const list = [...state.sleeps].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
    return html`
      ${header(primaryButton('add', last ? 'Edit last night' : 'Log sleep', last ? 'edit' : 'plus'))}
      <div class="stats">
        ${stat('Last night', last ? fmtHours(last.hours) : '–', last?.rested ? RESTED[last.rested] : last ? '' : 'not logged yet')}
        ${stat('Average, 7 nights', week.hours === null ? '–' : fmtHours(week.hours), change !== null && Math.abs(change) >= 1 / 12 ? `${fmtHours(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than the week before` : week.nights ? `from ${plural(week.nights, 'night')}` : '')}
        ${stat('How it felt', week.rested === null ? '–' : RESTED[Math.round(week.rested)], 'on average this week')}
        ${stat('Your goal', target ? fmtHours(target) : '–', target ? `${nights.filter(n => n.sleep && n.sleep.hours >= target).length} of 7 nights reached it` : 'Set it in Settings')}
      </div>
      <div class="grid-2-1">
        ${panel('Last 7 nights', barChart(nights.map(n => ({ label: parseKey(n.date).toLocaleDateString(undefined, { weekday: 'short' }), hours: n.sleep?.hours || 0 })), [{ key: 'hours', label: 'Sleep', cls: 's1' }], { height: 160, format: fmtHours }), { sub: 'Each bar is under the morning you woke up' })}
        ${panel('Nights', html`<ul class="plain-list">${list.map(s => html`<li>
          <button class="link" data-action="edit" data-id="${s.id}">${relDay(s.date)}</button>
          <span class="muted small">${fmtHours(s.hours)}${s.rested ? ` · ${RESTED[s.rested]}` : ''}${s.note ? ` · ${s.note}` : ''}</span></li>`)}</ul>`)}
      </div>`;
  },
  actions: {
    add: () => logSleep(),
    edit: el => logSleep(store.find('sleeps', el.dataset.id)),
  },
};
