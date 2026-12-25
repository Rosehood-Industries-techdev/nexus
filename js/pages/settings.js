import { store, validateBackup, COLLECTIONS } from '../store.js';
import { html, icon, confirmDialog, toast } from '../ui.js';
import { todayKey } from '../util.js';
import { sampleData } from '../sample.js';
import { convertWeights } from '../logic/fitness.js';
import { pageHeader, panel, segmented } from './common.js';
import { canRemind, reminderStatus, turnOnReminders, allowExactReminders } from '../reminders.js';
import { isNative, saveBackupToDevice, shareBackup } from '../native.js';

// Your donation pages. A link left empty is hidden; with both empty, the whole Support section is hidden.
// They open in the normal browser, so the phone app still needs no internet permission.
const SUPPORT_LINKS = [
  { label: 'Tip in rand', note: 'South African cards and bank payments, through Paystack.', url: '' },
  { label: 'Tip from overseas', note: 'PayPal, through Ko-fi.', url: '' },
].filter(link => link.url);

const ACCENTS = { violet: 'Violet', blue: 'Blue', emerald: 'Emerald', rose: 'Rose', amber: 'Amber' };
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'CHF', 'INR', 'ZAR', 'BRL', 'MXN', 'SGD', 'PHP', 'NGN', 'KES'];

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isEmpty = state => COLLECTIONS.every(k => !state[k].length);

/** Saves a file to Documents in the phone app, or downloads it in a browser. Says where it went. */
async function saveFile(filename, text) {
  if (!isNative) {
    download(filename, text);
    toast('File downloaded.');
    return;
  }
  try {
    toast(`Saved to ${await saveBackupToDevice(filename, text)}.`, { timeout: 6000 });
  } catch (error) {
    toast(error.message || 'Could not save the file.', { timeout: 7000 });
  }
}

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

        ${canRemind ? panel('Reminders', html`
          <div class="setting">
            <div><strong>Notifications</strong><span class="muted small">For tasks and habits with a reminder time. Your phone shows them, with no internet needed.</span></div>
            ${reminderStatus.on ? html`<span class="pill valid">On</span>` : html`<button class="btn" data-action="reminders-on">${icon('bell')} Turn on</button>`}
          </div>
          <div class="setting">
            <div><strong>Right on time</strong><span class="muted small">Without this, Android may show reminders some minutes late to save battery.</span></div>
            ${reminderStatus.exact ? html`<span class="pill valid">On</span>` : html`<button class="btn" data-action="reminders-exact">Allow</button>`}
          </div>
          <p class="muted small">Reminders are set 30 days ahead each time you open Nexus.</p>`) : ''}

        ${panel('Your data', html`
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
    'reminders-exact': () => allowExactReminders(),
    'damaged-save': () => saveFile(`nexus-unreadable-${todayKey()}.txt`, store.damagedCopy()),
    'damaged-remove': async () => {
      if (await confirmDialog('The unreadable copy will be deleted. This cannot be undone.', { title: 'Remove the copy?', confirmLabel: 'Remove' })) store.discardDamagedCopy();
    },
    currency: el => store.setSettings({ currency: el.value }),
    calorieTarget: el => store.setSettings({ calorieTarget: Math.max(0, Number(el.value) || 0) }),
    proteinTarget: el => store.setSettings({ proteinTarget: Math.max(0, Number(el.value) || 0) }),
    export: async () => {
      const filename = `nexus-backup-${todayKey()}.json`;
      const text = JSON.stringify(store.exportData(), null, 2);
      if (!isNative) {
        download(filename, text);
        toast('Backup downloaded.');
        return;
      }
      try {
        toast(`Backup saved to ${await saveBackupToDevice(filename, text)}.`, { timeout: 6000 });
      } catch (error) {
        toast(error.message || 'Could not save the backup.', { timeout: 7000 });
      }
    },
    share: async () => {
      try {
        await shareBackup(`nexus-backup-${todayKey()}.json`, JSON.stringify(store.exportData(), null, 2));
      } catch (error) {
        toast(error.message || 'Could not share the backup.', { timeout: 7000 });
      }
    },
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
