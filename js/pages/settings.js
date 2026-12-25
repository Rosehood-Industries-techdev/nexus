import { store, validateBackup, COLLECTIONS } from '../store.js';
import { html, icon, confirmDialog, toast } from '../ui.js';
import { todayKey, dateKey, relDay } from '../util.js';
import { backUp, shareBackupFile, saveFile } from '../backup.js';
import { canLock, canScan, toggleScan, choosePin, removePin, lockNow } from '../lock.js';
import { LOCK_AFTER } from '../logic/lock.js';
import { snoozeUntil } from '../logic/backup.js';
import { sampleData } from '../sample.js';
import { convertWeights } from '../logic/fitness.js';
import { pageHeader, panel, segmented } from './common.js';
import { canRemind, reminderStatus, turnOnReminders, allowExactReminders } from '../reminders.js';
import { isNative } from '../native.js';
import { askCategory, editCategory } from './categories.js';

// Your donation pages. A link left empty is hidden; with both empty, the whole Support section is hidden.
// They open in the normal browser, so the phone app still needs no internet permission.
const SUPPORT_LINKS = [
  { label: 'Tip in rand', note: 'South African cards and bank payments, through Paystack.', url: '' },
  { label: 'Tip from overseas', note: 'PayPal, through Ko-fi.', url: '' },
].filter(link => link.url);

const ACCENTS = { violet: 'Violet', blue: 'Blue', emerald: 'Emerald', rose: 'Rose', amber: 'Amber' };
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'CHF', 'INR', 'ZAR', 'BRL', 'MXN', 'SGD', 'PHP', 'NGN', 'KES'];

const isEmpty = state => COLLECTIONS.every(k => !state[k].length);

export default {
  title: 'Settings',
  render({ state }) {
    const s = state.settings;
    return html`
      ${pageHeader({ title: 'Settings', subtitle: 'Make Nexus yours. Everything is stored on this device.' })}
      <div class="settings">
        ${panel('Profile', html`
          <div class="setting">
            <label for="s-name"><strong>Your name</strong><span class="muted small">Used for greetings on the dashboard.</span></label>
            <input id="s-name" value="${state.profile.name}" placeholder="Your name" data-change="name" autocomplete="given-name">
          </div>`)}

        ${panel('Appearance', html`
          <div class="setting">
            <div><strong>Theme</strong><span class="muted small">System follows your device setting.</span></div>
            ${segmented('theme', { dark: 'Dark', light: 'Light', system: 'System' }, s.theme, 'Theme')}
          </div>
          <div class="setting">
            <div><strong>Accent colour</strong><span class="muted small">Used for buttons, highlights and charts.</span></div>
            <div class="swatches" role="radiogroup" aria-label="Accent colour">
              ${Object.entries(ACCENTS).map(([k, v]) => html`<button class="swatch a-${k} ${s.accent === k ? 'on' : ''}" role="radio" aria-checked="${s.accent === k}" aria-label="${v}" title="${v}" data-action="accent" data-value="${k}">${s.accent === k ? icon('tick') : ''}</button>`)}
            </div>
          </div>`)}

        ${panel('Units and goals', html`
          <div class="setting">
            <label for="s-currency"><strong>Currency</strong><span class="muted small">For the Wealth page.</span></label>
            <select id="s-currency" data-change="currency">${CURRENCIES.map(c => html`<option ${c === s.currency ? 'selected' : ''}>${c}</option>`)}</select>
          </div>
          <div class="setting">
            <div><strong>Weight unit</strong><span class="muted small">For workouts and weigh-ins.</span></div>
            ${segmented('unit', { kg: 'kg', lb: 'lb' }, s.weightUnit, 'Weight unit')}
          </div>
          <div class="setting">
            <label for="s-cal"><strong>Daily calorie target</strong><span class="muted small">Set to 0 to hide the target.</span></label>
            <input id="s-cal" type="number" min="0" step="50" value="${s.calorieTarget}" data-change="calorieTarget">
          </div>
          <div class="setting">
            <label for="s-protein"><strong>Daily protein target (g)</strong></label>
            <input id="s-protein" type="number" min="0" step="5" value="${s.proteinTarget}" data-change="proteinTarget">
          </div>`)}

        ${panel('Your money categories', html`
          ${[['expense', 'Spending'], ['income', 'Income']].map(([type, label]) => html`<div class="setting">
            <div><strong>${label}</strong><span class="muted small">${state.money.categories[type].length ? 'Tap one to rename or delete it.' : 'None of your own yet.'}</span></div>
            <div class="panel-actions">${state.money.categories[type].map(c => html`<button class="btn sm" data-action="category-edit" data-type="${type}" data-name="${c}">${c}</button>`)}<button class="btn sm" data-action="category-add" data-type="${type}" aria-label="Add a category for ${label.toLowerCase()}">${icon('plus')} Add</button></div>
          </div>`)}`, { sub: 'Used next to the ones Nexus already has.' })}

        ${canRemind ? panel('Reminders', html`
          <div class="setting">
            <div><strong>Notifications</strong><span class="muted small">For tasks and habits with a reminder time, and the money reminders below. Your phone shows them, with no internet needed.</span></div>
            ${reminderStatus.on ? html`<span class="pill valid">On</span>` : html`<button class="btn" data-action="reminders-on">${icon('bell')} Turn on</button>`}
          </div>
          <div class="setting">
            <div><strong>Right on time</strong><span class="muted small">Without this, Android may show reminders some minutes late to save battery.</span></div>
            ${reminderStatus.exact ? html`<span class="pill valid">On</span>` : html`<button class="btn" data-action="reminders-exact">Allow</button>`}
          </div>
          <div class="setting">
            <div><strong>Regular payments</strong><span class="muted small">Before a payment Nexus expects. Amounts are not shown.</span></div>
            ${segmented('bill-reminder', { 0: 'Off', 1: '1 day', 2: '2 days' }, String(s.billReminder), 'Remind me before regular payments')}
          </div>
          <div class="setting">
            <div><strong>New bank statement</strong><span class="muted small">About a month after the last statement you imported.</span></div>
            ${segmented('statement-reminder', { off: 'Off', on: 'On' }, s.statementReminder ? 'on' : 'off', 'Remind me about new bank statements')}
          </div>
          <div class="setting">
            <label for="s-money-time"><strong>Time for money reminders</strong><span class="muted small">For regular payments and new statements.</span></label>
            <input id="s-money-time" type="time" value="${s.moneyRemindAt}" data-change="moneyRemindAt">
          </div>
          <p class="muted small">Reminders are set 30 days ahead each time you open Nexus.</p>`) : ''}

        ${canLock ? panel('Privacy', html`
          <div class="setting">
            <div><strong>App lock</strong><span class="muted small">${state.lock ? 'Nexus asks for your PIN when it opens.' : 'Ask for a PIN when Nexus opens.'}</span></div>
            ${state.lock ? html`<div class="panel-actions"><button class="btn" data-action="lock-now">${icon('lock')} Lock now</button><button class="btn" data-action="pin-set">Change PIN</button><button class="btn" data-action="pin-off">Turn off</button></div>` : html`<button class="btn" data-action="pin-set">${icon('lock')} Set a PIN</button>`}
          </div>
          ${state.lock && canScan ? html`<div class="setting">
            <div><strong>Fingerprint or face</strong><span class="muted small">A quicker way in. Your PIN still works. Anyone whose fingerprint or face is saved on this phone can open Nexus.</span></div>
            <button class="btn" data-action="scan-toggle">${icon('fingerprint')} ${state.lock.bio ? 'Turn off' : 'Turn on'}</button>
          </div>` : ''}
          ${state.lock ? html`<div class="setting">
            <div><strong>Lock after leaving</strong><span class="muted small">How long you can be in another app or tab first.</span></div>
            ${segmented('lock-after', LOCK_AFTER, String(state.lock.after), 'Lock after leaving')}
          </div>` : ''}
          <p class="muted small">The lock keeps other people using this device out of Nexus. Backup files are not locked, so keep them somewhere private.</p>`) : ''}

        ${panel('Your data', html`
          <p class="small"><strong>Last backup:</strong> ${state.backup?.lastAt ? relDay(dateKey(new Date(state.backup.lastAt))) : 'never'}</p>
          ${isNative ? html`
          <p class="muted small">Nexus keeps everything on this phone, in the app's private storage. It works with no internet connection and nothing is sent anywhere. Uninstalling the app deletes the data, so keep a backup.</p>
          <div class="setting">
            <div><strong>Back up</strong><span class="muted small">Save all your data as a file in Documents/Nexus on this phone.</span></div>
            <button class="btn" data-action="export">${icon('down')} Save backup</button>
          </div>
          <div class="setting">
            <div><strong>Share backup</strong><span class="muted small">Send the file to Drive, Files, email or another device.</span></div>
            <button class="btn" data-action="share">${icon('up')} Share backup</button>
          </div>` : html`
          <p class="muted small">Nexus keeps everything in this browser on this device. Nothing is sent anywhere. Export a backup now and then, especially before clearing your browser data.</p>
          <div class="setting">
            <div><strong>Back up</strong><span class="muted small">Download all your data as a file.</span></div>
            <button class="btn" data-action="export">${icon('down')} Export backup</button>
          </div>`}
          ${store.damagedCopy() ? html`<div class="setting">
            <div><strong>Unreadable data</strong><span class="muted small">Nexus could not read some saved data, so it kept the original. Save it as a file before removing it.</span></div>
            <div class="panel-actions"><button class="btn" data-action="damaged-save">${icon('down')} Save copy</button><button class="btn" data-action="damaged-remove">Remove</button></div>
          </div>` : ''}
          <div class="setting">
            <div><strong>Restore</strong><span class="muted small">Replace everything here with a Nexus backup file.</span></div>
            <label class="btn file-btn">${icon('up')} Import backup<input type="file" accept="application/json,.json" data-change="import" hidden></label>
          </div>
          <div class="setting">
            <div><strong>Try it out</strong><span class="muted small">Fill Nexus with example books, habits, workouts and money so you can explore.</span></div>
            <button class="btn" data-action="sample">Load example data</button>
          </div>
          <div class="setting danger-zone">
            <div><strong>Delete everything</strong><span class="muted small">Removes all your data from this device. Settings are kept.</span></div>
            <button class="btn danger" data-action="reset">${icon('trash')} Delete all data</button>
          </div>`)}

        ${SUPPORT_LINKS.length ? panel('Support Nexus', html`
          <p class="muted small">Nexus is free. If it helps you, you can support its development. These open a donation page in your browser; none of your Nexus data is shared.</p>
          ${SUPPORT_LINKS.map(link => html`
          <div class="setting">
            <div><strong>${link.label}</strong><span class="muted small">${link.note}</span></div>
            <a class="btn" href="${link.url}" target="_blank" rel="noopener noreferrer" aria-label="${link.label}">${icon('heart')} Leave a tip</a>
          </div>`)}`) : ''}
        <p class="muted small center">Nexus · works offline · version 1.1${isNative ? ' · app' : ''}</p>
      </div>`;
  },
  actions: {
    name: el => store.setProfile({ name: el.value.trim() }),
    theme: el => store.setSettings({ theme: el.dataset.value }),
    accent: el => store.setSettings({ accent: el.dataset.value }),
    unit: el => {
      const unit = el.dataset.value;
      const { workouts, weights, settings } = store.state;
      if (unit === settings.weightUnit) return;
      store.setWeightUnit(unit);
      if (weights.length || workouts.some(w => (w.exercises || []).some(ex => ex.weight))) toast(`Your logged weights were converted to ${unit}.`);
    },
    'reminders-on': () => turnOnReminders(),
    'bill-reminder': el => store.setSettings({ billReminder: Number(el.dataset.value) }),
    'statement-reminder': el => store.setSettings({ statementReminder: el.dataset.value === 'on' }),
    moneyRemindAt: el => store.setSettings({ moneyRemindAt: el.value || '09:00' }),
    'category-add': el => askCategory(el.dataset.type),
    'category-edit': el => editCategory(el.dataset.type, el.dataset.name),
    'reminders-exact': () => allowExactReminders(),
    'damaged-save': () => saveFile(`nexus-unreadable-${todayKey()}.txt`, store.damagedCopy()),
    'damaged-remove': async () => {
      if (await confirmDialog('The unreadable copy will be deleted. This cannot be undone.', { title: 'Remove the copy?', confirmLabel: 'Remove' })) store.discardDamagedCopy();
    },
    currency: el => store.setSettings({ currency: el.value }),
    calorieTarget: el => store.setSettings({ calorieTarget: Math.max(0, Number(el.value) || 0) }),
    proteinTarget: el => store.setSettings({ proteinTarget: Math.max(0, Number(el.value) || 0) }),
    export: () => backUp(),
    share: () => shareBackupFile(),
    'pin-set': () => choosePin(),
    'pin-off': () => removePin(),
    'lock-now': () => lockNow({ ask: false }),
    'scan-toggle': () => toggleScan(),
    'lock-after': el => store.setLock({ ...store.state.lock, after: Number(el.dataset.value) }),
    import: async el => {
      const file = el.files?.[0];
      el.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        validateBackup(data); // say "not a Nexus backup" before offering to replace anything
        if (!(await confirmDialog('This replaces all the data currently in Nexus with the backup. Continue?', { title: 'Restore backup?', confirmLabel: 'Restore', danger: false }))) return;
        store.importData(data);
        toast('Backup restored.');
      } catch (error) {
        toast(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message, { timeout: 7000 });
      }
    },
    sample: async () => {
      if (!isEmpty(store.state) && !(await confirmDialog('This replaces your current data with example data. Export a backup first if you want to keep it.', { title: 'Load example data?', confirmLabel: 'Replace with examples' }))) return;
      const examples = sampleData(); // its weights are in kg
      const { settings, profile } = store.state;
      store.replace({ ...examples, ...convertWeights(examples, 'kg', settings.weightUnit), settings, profile });
      store.setBackup({ lastAt: null, snoozedUntil: snoozeUntil() }); // examples are not worth a backup reminder yet
      toast('Example data loaded. Have a look around.');
    },
    reset: async () => {
      if (!(await confirmDialog('All books, notes, tasks, habits, workouts, meals and money records on this device will be deleted. This cannot be undone.', { title: 'Delete all data?', confirmLabel: 'Delete everything' }))) return;
      store.reset();
      store.discardDamagedCopy();
      toast('All data deleted.');
    },
  },
};
