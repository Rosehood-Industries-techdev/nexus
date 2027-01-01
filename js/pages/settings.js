import { store, COLLECTIONS, inspectBackup } from '../store.js';
import { html, icon, confirmDialog, openDialog, toast } from '../ui.js';
import { CURRENCIES } from '../logic/currency.js';
import { newsBetween } from '../logic/news.js';
import { todayKey, dateKey, fmtDate, relDay, plural } from '../util.js';
import { backUp, shareBackupFile, saveFile, choosePlace, updatePlace, forgetPlace, placeName, restoreBackup, openBackup } from '../backup.js';
import { canLock, canScan, toggleScan, choosePin, removePin, lockNow } from '../lock.js';
import { LEAST_DAY, minutesOf } from '../logic/water.js';
import { refresh, clearParams } from '../app.js';
import { GROUPS, settingAt } from '../logic/settings-index.js';
import { LOCK_AFTER } from '../logic/lock.js';
import { checkNow, checkedAt, installUpdate, newVersion, update } from '../updates.js';
import { itemCount, restoreWarning, snoozeUntil } from '../logic/backup.js';
import { sampleData } from '../sample.js';
import { convertWeights } from '../logic/fitness.js';
import { pageHeader, segmented } from './common.js';
import { canRemind, reminderStatus, turnOnReminders, allowExactReminders } from '../reminders.js';
import { isNative } from '../native.js';
import { photoHolders } from '../logic/photos.js';
import { deleteAllPhotos } from '../photos.js';
import { addWidget } from '../widget.js';
import { askCategory, editCategory } from './categories.js';
import { links } from '../logic/support.js';
import { openSupport } from './support.js';

const ACCENTS = { violet: 'Violet', blue: 'Blue', emerald: 'Emerald', rose: 'Rose', amber: 'Amber' };

const when = at => { const d = new Date(at); return `${relDay(dateKey(d))}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; };
/** Phone app: what is backed up by itself, where, and the way back. */
function autoPanel({ settings, backup }) {
  const { auto, copy, files = [], examples } = backup || {};
  const on = settings.autoBackup && !examples;
  const status = examples ? 'Off while the example data is loaded.' : !on ? 'Off.' : auto?.error ? 'The last one could not be saved. Tap "Save backup" below once, so Android can ask for permission.'
    : auto?.at ? `Last saved: ${when(auto.at)}.` : 'The first one is saved soon after you add something.';
  return html`
    <div class="setting">
      <div><strong>Automatic backup</strong><span class="muted small">When something changed, Nexus saves a file in Documents/Nexus on this phone. It keeps the last 7 days.</span><span class="small ${on && auto?.error ? 'bad-text' : ''}">${status}</span></div>
      ${segmented('auto-backup', { off: 'Off', on: 'On' }, on ? 'on' : 'off', 'Automatic backup')}
    </div>
    <div class="setting">
      <div><strong>Copy outside this phone</strong><span class="muted small">${copy ? html`${copy.name}${copy.place ? ` in ${copy.place}` : ''}. ${on ? 'Kept up to date with the automatic backup.' : 'Not updated while automatic backup is off.'}` : 'Choose a place such as Google Drive. That app uploads the file; Nexus itself sends nothing. The file is not locked, so pick a place only you can open.'}</span>
        ${copy ? html`<span class="small ${copy.error ? 'bad-text' : ''}">${copy.error || (copy.at ? `Last saved: ${when(copy.at)}.` : '')}</span>` : ''}
        ${copy?.onPhone ? html`<span class="small">This place is on the phone itself, so the copy is lost if the phone is.</span>` : ''}</div>
      <div class="panel-actions">${copy ? html`<button class="btn sm" data-action="place-update">${copy.paused ? 'Replace it anyway' : 'Update now'}</button><button class="btn sm" data-action="place-choose">Change place</button><button class="btn sm" data-action="place-forget">Stop</button>` : html`<button class="btn" data-action="place-choose">${icon('up')} Choose a place</button>`}</div>
    </div>
    ${files.length ? html`<details class="more"><summary>${icon('right')} Go back to an earlier backup</summary>
      <ul class="backup-list">${files.map((f, i) => html`<li><span><strong>${when(f.at)}</strong><span class="muted small">${plural(f.count, 'item')}${f.before ? ' · before a restore' : ''}</span></span><button class="btn sm" data-action="backup-restore" data-index="${i}">Restore</button></li>`)}</ul></details>` : ''}`;
}

/** Every version up to this one, newest first. */
function showNews() {
  openDialog({ title: 'What is new', body: html`${newsBetween('0', update.current).map(n => html`<h3 class="group-title">Nexus ${n.version}${n.version === update.current ? ' · this version' : ''}</h3><ul class="news-list">${n.items.map(item => html`<li>${item}</li>`)}</ul>`)}`,
    onOpen: dialog => { dialog.querySelector('.btn[data-close]').textContent = 'Close'; dialog.querySelector('.dialog-body').scrollTop = 0; } });
}

/**
 * Asks for a file. The input is not part of the page: choosing a file means leaving Nexus, which can start a backup or
 * an update check, and those draw this page again. An input on the page would be gone by the time the file is chosen.
 */
let picker = null;
const pickFile = () => new Promise(resolve => {
  picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
  picker.addEventListener('change', () => resolve(picker.files[0]));
  picker.addEventListener('cancel', () => resolve(null));
  picker.click();
});

const isEmpty = state => COLLECTIONS.every(k => !state[k].length);

function waterDay(patch) {
  const { waterFrom, waterUntil } = { ...store.state.settings, ...patch };
  if (minutesOf(waterUntil) - minutesOf(waterFrom) < LEAST_DAY) { toast('Leave at least two hours between the two times.'); refresh(); return; }
  store.setSettings(patch);
}

/** The parts of the page that are open. Everything starts closed, so the page is a short list. */
const open = new Set();
function group(key, sub, body, { tone = '' } = {}) {
  const on = open.has(key);
  return html`<section class="panel set ${on ? 'open' : ''}" data-group="${key}">
    <h2><button class="set-head" data-action="group" data-key="${key}" aria-expanded="${on}" aria-label="${GROUPS[key]}"><span>${GROUPS[key]}<small class="${tone || 'muted'}">${sub}</small></span>${icon('right')}</button></h2>
    ${on ? html`<div class="set-body">${body()}</div>` : ''}
  </section>`;
}

/** What this device can do, for the search. */
export const settingsHere = () => [canRemind && 'reminders', isNative && 'native', canLock && 'lock', canLock && canScan && store.state.lock && 'scan', isNative && !update.byStore && 'update', links().length && !update.byStore && 'support'].filter(Boolean);

function backupStatus({ settings, backup }) {
  const { auto, copy, lastAt, examples } = backup || {};
  if (!isNative) return [`Last backup: ${lastAt ? relDay(dateKey(new Date(lastAt))).toLowerCase() : 'never'}`];
  if (copy?.error || (settings.autoBackup && !examples && auto?.error)) return ['A backup needs a look', 'bad-text'];
  return [auto?.at ? `Last backup: ${when(auto.at)}` : 'Backups, restoring and deleting'];
}

export default {
  title: 'Settings',
  leave() { open.clear(); },
  render({ state, params }) {
    const wanted = settingAt(params.at);
    if (wanted) open.add(wanted.group);
    const s = state.settings;
    const [backedUp, backupTone] = backupStatus(state);
    const photoNote = photoHolders(state).some(t => t.photos?.length) ? ', with your photos' : '';
    return html`
      ${pageHeader({ title: 'Settings', subtitle: 'Make Nexus yours. Everything is stored on this device.' })}
      <div class="settings">
        ${group('you', state.profile.name ? `${state.profile.name} · theme and colour` : 'Name, theme and colour', () => html`
          <div class="setting">
            <label for="s-name"><strong>Your name</strong><span class="muted small">Used for greetings on the dashboard.</span></label>
            <input id="s-name" value="${state.profile.name}" placeholder="Your name" data-change="name" autocomplete="given-name">
          </div>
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
        ${group('goals', `${s.currency}, ${s.weightUnit}, and your goals for food, sleep and water`, () => html`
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
            <input id="s-cal" type="text" data-number autocomplete="off" inputmode="decimal" min="0" step="50" value="${s.calorieTarget}" data-change="calorieTarget">
          </div>
          <div class="setting">
            <label for="s-protein"><strong>Daily protein target (g)</strong></label>
            <input id="s-protein" type="text" data-number autocomplete="off" inputmode="decimal" min="0" step="5" value="${s.proteinTarget}" data-change="proteinTarget">
          </div>
          <div class="setting">
            <label for="s-sleep"><strong>Sleep goal (hours a night)</strong><span class="muted small">Set to 0 for no goal.</span></label>
            <input id="s-sleep" type="text" data-number autocomplete="off" inputmode="decimal" min="0" max="14" step="0.25" value="${s.sleepTarget}" data-change="sleepTarget">
          </div>
          <div class="setting">
            <label for="s-water"><strong>Water goal (ml a day)</strong><span class="muted small">Set to 0 for no goal. If a doctor told you how much to drink, use that.</span></label>
            <input id="s-water" type="text" data-number autocomplete="off" inputmode="decimal" min="0" max="10000" step="50" value="${s.waterTarget}" data-change="waterTarget">
          </div>
          <div class="setting">
            <label for="s-glass"><strong>Your glass (ml)</strong><span class="muted small">What one tap on the water button adds.</span></label>
            <input id="s-glass" type="text" data-number autocomplete="off" inputmode="decimal" min="10" max="2000" step="10" value="${s.waterGlass}" data-change="waterGlass">
          </div>`)}
        ${group('money', 'Budget warnings and your own categories', () => html`<div class="setting">
            <div><strong>Warn me when a budget is nearly used up</strong><span class="muted small">When you log an expense, and on the dashboard.</span></div>
            ${segmented('budget-warn', { 0: 'Off', 70: '70%', 80: '80%', 90: '90%' }, String(s.budgetWarnAt), 'Warn me about budgets')}
          </div>
          <h3 class="group-title">Your categories</h3>
          <p class="muted small">Used next to the ones Nexus already has.</p>
          ${[['expense', 'Spending'], ['income', 'Income']].map(([type, label]) => html`<div class="setting">
            <div><strong>${label}</strong><span class="muted small">${state.money.categories[type].length ? 'Tap one to rename or delete it.' : 'None of your own yet.'}</span></div>
            <div class="panel-actions">${state.money.categories[type].map(c => html`<button class="btn sm" data-action="category-edit" data-type="${type}" data-name="${c}">${c}</button>`)}<button class="btn sm" data-action="category-add" data-type="${type}" aria-label="Add a category for ${label.toLowerCase()}">${icon('plus')} Add</button></div>
          </div>`)}`)}
        ${group('reminders', canRemind ? `Notifications are ${reminderStatus.on ? 'on' : 'off'}` : `Evening check-in: ${s.checkIn === 'off' ? 'off' : 'on'}`, () => html`
          <div class="setting">
            <div><strong>Ask how my day was</strong><span class="muted small">One short page for your mood, habits, tasks and a few words.</span></div>
            ${segmented('check-in', { off: 'Off', home: 'On Home', ...(canRemind && { remind: 'Remind me' }) }, s.checkIn, 'Evening check-in')}
          </div>
          ${s.checkIn === 'off' ? '' : html`<div class="setting">
            <label for="s-checkin"><strong>From</strong></label>
            <input id="s-checkin" type="time" value="${s.checkInAt}" data-change="checkInAt">
          </div>`}
          ${canRemind ? html`<h3 class="group-title">Reminders</h3>
          <div class="setting set-notifications">
            <div><strong>Notifications</strong><span class="muted small">For tasks and habits with a reminder time, and the money reminders below. Your phone shows them, with no internet needed.</span></div>
            ${reminderStatus.on ? html`<span class="pill valid">On</span>` : html`<button class="btn" data-action="reminders-on">${icon('bell')} Turn on</button>`}
          </div>
          <div class="setting set-exact">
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
          <div class="setting">
            <div><strong>Water</strong><span class="muted small">${s.waterTarget ? 'Up to four a day, and only when you are behind on your goal.' : 'Set a water goal above first.'}</span></div>
            ${segmented('water-reminders', { off: 'Off', on: 'When behind' }, s.waterReminders ? 'on' : 'off', 'Remind me to drink water')}
          </div>
          ${s.waterReminders ? html`<div class="setting">
            <div><strong>Your day</strong><span class="muted small">Water reminders stay between these times.</span></div>
            <div class="time-pair"><input type="time" value="${s.waterFrom}" data-change="waterFrom" aria-label="Water reminders from"><span>to</span><input type="time" value="${s.waterUntil}" data-change="waterUntil" aria-label="Water reminders until"></div>
          </div>` : ''}
          <p class="muted small">Reminders are set 30 days ahead each time you open Nexus.</p>` : ''}`)}
        ${isNative ? group('widgets', 'Today and the focus timer', () => html`
          <div class="setting">
            <div><strong>Today</strong><span class="muted small">Your habits and tasks for today on your phone's home screen. Tap one to tick it off, and again to undo.</span></div>
            <button class="btn" data-action="widget-add">${icon('plus')} Add widget</button>
          </div>
          <div class="setting">
            <div><strong>Focus timer</strong><span class="muted small">Start and stop a session from your home screen.${state.lock ? ' It works with the app lock on too, without your PIN.' : ''}</span></div>
            <button class="btn" data-action="widget-timer">${icon('plus')} Add timer</button>
          </div>
          ${state.lock ? html`<div class="setting">
            <div><strong>Show Today with the app lock on</strong><span class="muted small">Anyone who can see your home screen can then read these names and tick them off without your PIN.</span></div>
            ${segmented('widget-locked', { off: 'Hide', on: 'Show' }, s.widgetWhenLocked ? 'on' : 'off', 'Widget with the app lock on')}
          </div>` : ''}`) : ''}
        ${canLock ? group('privacy', state.lock ? 'On' : 'Off', () => html`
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
        ${group('data', backedUp, () => html`
          ${isNative ? '' : html`<p class="small"><strong>Last backup:</strong> ${state.backup?.lastAt ? relDay(dateKey(new Date(state.backup.lastAt))) : 'never'}</p>`}
          ${isNative ? html`
          <p class="muted small">Nexus keeps everything on this phone, in the app's private storage. It works without internet, and none of your data is sent anywhere unless you choose a place for a copy below. Uninstalling the app deletes the data, so keep a copy outside this phone.</p>
          ${autoPanel(state)}
          ${photoNote ? html`<p class="muted small">Your photos are in the newest automatic backup, and in the copy outside this phone. With many photos, that copy is updated once a day to save mobile data.</p>` : ''}
          ${s.autoBackup && Math.max(state.backup?.auto?.left || 0, state.backup?.copy?.left || 0) ? html`<p class="small st-warn">Your ${plural(Math.max(state.backup.auto?.left || 0, state.backup.copy?.left || 0), 'oldest photo', 'oldest photos')} no longer fit in a backup. They are still on this phone.</p>` : ''}
          <div class="setting">
            <div><strong>Back up</strong><span class="muted small">Save an extra file in Documents/Nexus on this phone now${photoNote}.</span></div>
            <button class="btn" data-action="export">${icon('down')} Save backup</button>
          </div>
          <div class="setting">
            <div><strong>Share backup</strong><span class="muted small">Send the file to Drive, Files, email or another device${photoNote}.</span></div>
            <button class="btn" data-action="share">${icon('up')} Share backup</button>
          </div>` : html`
          <p class="muted small">Nexus keeps everything in this browser on this device. Nothing is sent anywhere. Export a backup now and then, especially before clearing your browser data.</p>
          <div class="setting">
            <div><strong>Back up</strong><span class="muted small">Download all your data as a file${photoNote}.</span></div>
            <button class="btn" data-action="export">${icon('down')} Export backup</button>
          </div>`}
          ${store.damagedCopy() ? html`<div class="setting">
            <div><strong>Unreadable data</strong><span class="muted small">Nexus could not read some saved data, so it kept the original. Save it as a file before removing it.</span></div>
            <div class="panel-actions"><button class="btn" data-action="damaged-save">${icon('down')} Save copy</button><button class="btn" data-action="damaged-remove">Remove</button></div>
          </div>` : ''}
          <div class="setting">
            <div><strong>Restore</strong><span class="muted small">Replace everything here with a Nexus backup file.</span></div>
            <button class="btn" data-action="import">${icon('up')} Import backup</button>
          </div>
          <div class="setting">
            <div><strong>Try it out</strong><span class="muted small">Fill Nexus with example books, habits, workouts and money so you can explore.</span></div>
            <button class="btn" data-action="sample">Load example data</button>
          </div>
          <div class="setting danger-zone">
            <div><strong>Delete everything</strong><span class="muted small">Removes all your data from this device. Settings are kept.</span></div>
            <button class="btn danger" data-action="reset">${icon('trash')} Delete all data</button>
          </div>`, { tone: backupTone })}
        ${group('updates', newVersion() && !update.byStore ? `Nexus ${newVersion().version} is out` : `Nexus ${update.current}`, () => html`
          <div class="setting">
            <div><strong>What is new</strong><span class="muted small">What each version of Nexus brought.</span></div>
            <button class="btn" data-action="news">${icon('spark')} Read</button>
          </div>
          ${isNative && update.byStore ? html`<div class="setting">
            <div><strong>Nexus ${update.current}</strong><span class="muted small">Google Play keeps Nexus up to date. This version has no internet access.</span></div>
          </div>` : ''}
          ${isNative && !update.byStore ? html`<div class="setting">
            <div><strong>${newVersion() ? `Nexus ${newVersion().version} is out` : `Nexus ${update.current}`}</strong><span class="muted small">${newVersion() ? `You have ${update.current}. Your data stays as it is, and Nexus makes a backup first.${newVersion().items?.length ? ` New: ${newVersion().items.join(' ')}` : ''}` : checkedAt() ? `Last checked: ${when(checkedAt())}.` : 'Not checked yet.'}</span></div>
            ${newVersion() ? html`<button class="btn primary" data-action="update" ${update.busy ? 'disabled' : ''}>${icon('down')} ${update.busy || 'Update'}</button>` : html`<button class="btn" data-action="update-check" ${update.busy ? 'disabled' : ''}>${update.busy || 'Check now'}</button>`}
          </div>
          <div class="setting">
            <div><strong>Look for new versions</strong><span class="muted small">Once a day, on Nexus's GitHub page. This is the only time Nexus goes online, and nothing about you or your data is sent.</span></div>
            ${segmented('update-auto', { off: 'Off', on: 'On' }, s.updateCheck ? 'on' : 'off', 'Look for new versions')}
          </div>` : ''}`, { tone: newVersion() && !update.byStore ? 'accent-text' : '' })}
        ${group('about', 'Terms, privacy and notices', () => html`${links().length && !update.byStore ? html`<div class="setting">
            <div><strong>Support the developer</strong><span class="muted small">Nexus is free. If it helps you, you can leave a tip.</span></div>
            <button class="btn" data-action="support">${icon('heart')} Support the developer</button>
          </div>` : ''}
          <div class="setting">
            <div><strong>Terms of Use</strong><span class="muted small">What you can expect from Nexus, and what not.</span></div>
            <a class="btn" href="#/legal?doc=terms">Read</a>
          </div>
          <div class="setting">
            <div><strong>Privacy Policy</strong><span class="muted small">What stays on your device, and when something goes online.</span></div>
            <a class="btn" href="#/legal?doc=privacy">Read</a>
          </div>
          <div class="setting">
            <div><strong>Third-party notices</strong><span class="muted small">Work by others that Nexus uses, and its licences.</span></div>
            <a class="btn" href="#/legal?doc=notices">Read</a>
          </div>`)}
        <p class="muted small center">Nexus · works offline · version ${update.current}<br>© 2026 Rosehood Industries – Tech Development Sector</p>
      </div>`;
  },
  mount(root, { params }) {
    const wanted = settingAt(params.at);
    if (!wanted) return;
    clearParams();
    setTimeout(() => {
      const el = root.querySelector(`[data-group="${wanted.group}"]`)?.querySelector(wanted.show);
      const row = el?.closest('.setting') || root.querySelector(`[data-group="${wanted.group}"]`);
      row?.scrollIntoView({ block: 'center' });
      row?.classList.add('found');
    }, 0);
  },
  actions: {
    group: el => {
      const { key } = el.dataset;
      open.has(key) ? open.delete(key) : open.add(key);
      refresh();
      document.querySelector(`.set-head[data-key="${key}"]`)?.focus({ preventScroll: true });
    },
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
    'budget-warn': el => store.setSettings({ budgetWarnAt: Number(el.dataset.value) }),
    'bill-reminder': el => store.setSettings({ billReminder: Number(el.dataset.value) }),
    'statement-reminder': el => store.setSettings({ statementReminder: el.dataset.value === 'on' }),
    moneyRemindAt: el => store.setSettings({ moneyRemindAt: el.value || '09:00' }),
    'water-reminders': el => { const on = el.dataset.value === 'on'; store.setSettings({ waterReminders: on }); if (on) turnOnReminders(); },
    waterFrom: el => waterDay({ waterFrom: el.value || '08:00' }),
    waterUntil: el => waterDay({ waterUntil: el.value || '20:00' }),
    'check-in': el => { store.setSettings({ checkIn: el.dataset.value }); if (el.dataset.value === 'remind') turnOnReminders(); },
    checkInAt: el => store.setSettings({ checkInAt: el.value || '20:00' }),
    'category-add': el => askCategory(el.dataset.type),
    'category-edit': el => editCategory(el.dataset.type, el.dataset.name),
    'reminders-exact': () => allowExactReminders(),
    'damaged-save': () => saveFile(`nexus-unreadable-${todayKey()}.txt`, store.damagedCopy()),
    'damaged-remove': async () => {
      if (await confirmDialog('The unreadable copy will be deleted. This cannot be undone.', { title: 'Remove the copy?', confirmLabel: 'Remove' })) store.discardDamagedCopy();
    },
    currency: el => store.setSettings({ currency: el.value }),
    calorieTarget: el => store.setSettings({ calorieTarget: Math.max(0, Number(el.value) || 0) }),
    sleepTarget: el => store.setSettings({ sleepTarget: Math.min(14, Math.max(0, Number(el.value) || 0)) }),
    waterTarget: el => store.setSettings({ waterTarget: Math.min(10000, Math.max(0, Math.round(Number(el.value) || 0))) }),
    waterGlass: el => store.setSettings({ waterGlass: Math.min(2000, Math.max(10, Math.round(Number(el.value) || 250))) }),
    proteinTarget: el => store.setSettings({ proteinTarget: Math.max(0, Number(el.value) || 0) }),
    update: () => installUpdate(),
    support: () => { openSupport(); },
    news: () => showNews(),
    'widget-add': () => addWidget(),
    'widget-timer': () => addWidget({ timer: true }),
    'widget-locked': el => store.setSettings({ widgetWhenLocked: el.dataset.value === 'on' }),
    'update-check': () => checkNow(),
    'update-auto': el => store.setSettings({ updateCheck: el.dataset.value === 'on' }),
    'auto-backup': el => { store.setSettings({ autoBackup: el.dataset.value === 'on' }); if (el.dataset.value === 'on' && store.state.backup?.examples) store.setBackup({ examples: false }); },
    'place-choose': () => choosePlace(),
    'place-update': () => updatePlace(),
    'place-forget': () => forgetPlace(),
    'backup-restore': async el => {
      const file = store.state.backup.files[Number(el.dataset.index)];
      if (!(await confirmDialog(`Everything in Nexus goes back to how it was: ${when(file.at)}. What is here now is saved as a backup first.`, { title: 'Go back to this backup?', confirmLabel: 'Restore', danger: false }))) return;
      try { await restoreBackup(await openBackup(file)); } catch (error) { toast(error instanceof SyntaxError ? 'That backup is damaged. Choose another one.' : error.message, { timeout: 7000 }); }
    },
    export: () => backUp(),
    share: () => shareBackupFile(),
    'pin-set': () => choosePin(),
    'pin-off': () => removePin(),
    'lock-now': () => lockNow({ ask: false }),
    'scan-toggle': () => toggleScan(),
    'lock-after': el => store.setLock({ ...store.state.lock, after: Number(el.dataset.value) }),
    import: async () => {
      const file = await pickFile();
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const found = inspectBackup(data);
        const { text, less } = restoreWarning(found, itemCount(store.state), found.at && fmtDate(dateKey(found.at)));
        if (!(await confirmDialog(text, { title: 'Restore backup?', confirmLabel: 'Restore', danger: less }))) return;
        await restoreBackup(data);
      } catch (error) {
        toast(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message, { timeout: 7000 });
      }
    },
    sample: async () => {
      if (!isEmpty(store.state) && !(await confirmDialog('This replaces your current data with example data. Export a backup first if you want to keep it.', { title: 'Load example data?', confirmLabel: 'Replace with examples' }))) return;
      const examples = sampleData(); // its weights are in kg
      const { settings, profile } = store.state;
      store.replace({ ...examples, ...convertWeights(examples, 'kg', settings.weightUnit), settings, profile });
      store.setBackup({ lastAt: null, snoozedUntil: snoozeUntil(), examples: true }); // not worth a backup, and they must not replace a real one
      toast('Example data loaded. Have a look around.');
    },
    reset: async () => {
      if (!(await confirmDialog(`All books, notes, tasks, habits, workouts, meals, money records and photos in Nexus will be deleted. This cannot be undone.${isNative ? ' Backup files in Documents/Nexus and in a place you chose are not deleted.' : ''}`, { title: 'Delete all data?', confirmLabel: 'Delete everything' }))) return;
      store.reset();
      await deleteAllPhotos();
      store.discardDamagedCopy();
      toast('All data deleted.');
    },
  },
};
