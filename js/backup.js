// Saving, sharing and restoring backup files, by hand or automatically. Used by Settings and the dashboard's reminder.
import { store, validateBackup } from './store.js';
import { toast } from './ui.js';
import { todayKey } from './util.js';
import { photosForBackup, restorePhotos } from './photos.js';
import { isNative, saveBackupToDevice, shareBackup, writeBackup, readBackup, deleteBackup, pickBackupPlace, writeBackupPlace, releaseBackupPlace, onLeaveApp } from './native.js';
import { photoHolders, usedPhotos } from './logic/photos.js';
import { copyWait, isDue, itemCount, lostMuch, markOf, sortFiles } from './logic/backup.js';

const backupName = () => `nexus-backup-${todayKey()}.json`;
async function backupText() {
  const { photoFiles, left } = await photosForBackup();
  if (left) toast(`Your ${left} oldest photos did not fit in this backup. Everything else is in it.`, { timeout: 9000 });
  return JSON.stringify({ ...store.exportData(), ...(Object.keys(photoFiles).length && { photoFiles }) }, null, 2);
}
const markDone = () => store.setBackup({ lastAt: new Date().toISOString(), snoozedUntil: null });

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves a file to Documents in the phone app, or downloads it in a browser. Says where it went; false if it failed. */
export async function saveFile(filename, text, label = 'File') {
  if (!isNative) {
    download(filename, text);
    toast(`${label} downloaded.`);
    return true;
  }
  try {
    toast(`${label} saved to ${await saveBackupToDevice(filename, text)}.`, { timeout: 6000 });
    return true;
  } catch (error) {
    toast(error.message || 'Could not save the file.', { timeout: 7000 });
    return false;
  }
}

export async function backUp() {
  // A file in the phone's own Documents is lost with the phone, so the app keeps suggesting a copy elsewhere.
  if (await saveFile(backupName(), await backupText(), 'Backup') && !isNative) markDone();
}

export async function shareBackupFile() {
  try {
    if (await shareBackup(backupName(), await backupText())) markDone();
  } catch (error) {
    toast(error.message || 'Could not share the backup.', { timeout: 7000 });
  }
}

/* ---------- Automatic backups (phone app) ---------- */
let running = null;
let onChange = () => {};
const withPhotos = (data, photoFiles) => JSON.stringify({ ...data, ...(Object.keys(photoFiles).length && { photoFiles }) }, null, 2);
/** Data with photos counts as changed if its last backup was made without them. */
const markWith = data => markOf(data) + (usedPhotos(photoHolders(data)).size ? '-photos' : '');
// Silent: the page is not redrawn, because someone may be typing in it.
const note = patch => { store.setBackup(patch, { silent: true }); onChange(); };

/**
 * Only the newest daily file holds the photos, or seven days of them would fill the phone. Going back to an earlier day
 * still works: photos stay in Nexus's own storage for longer than that, and openBackup() looks in the newest file.
 */
async function slimOlder(newest) {
  for (const f of store.state.backup.files.filter(x => x.photos && x.path !== newest)) {
    try {
      const { photoFiles, ...data } = JSON.parse(await readBackup(f.path));
      const path = await writeBackup(f.path, JSON.stringify(data, null, 2));
      if (path) note({ files: store.state.backup.files.map(x => (x.path === f.path ? { ...x, path, photos: false } : x)) });
    } catch { /* it stays as it is, and is tried again next time */ }
  }
}

async function saveOnPhone(data, mark, { before = false } = {}) {
  const day = todayKey();
  const files = store.state.backup?.files || [];
  const today = !before && files.find(f => f.day === day && !f.before);
  const wanted = today?.path || (before ? `Nexus/nexus-before-restore-${day}-${Date.now().toString(36)}.json` : `Nexus/nexus-auto-${day}.json`);
  const at = new Date().toISOString();
  const { photoFiles, left } = before ? { photoFiles: {}, left: 0 } : await photosForBackup();
  const photos = Object.keys(photoFiles).length > 0;
  const path = await writeBackup(wanted, withPhotos(data, photoFiles)).catch(() => null);
  if (!path) { note({ auto: { ...store.state.backup?.auto, at, error: true } }); return false; }
  const { keep, remove } = sortFiles([{ path, day, at, count: itemCount(data), photos, ...(before ? { before } : {}) }, ...files.filter(f => f !== today)]);
  note({ files: keep, ...(before ? {} : { auto: { at, mark, left } }) });
  for (const f of remove) await deleteBackup(f.path).catch(() => {}); // already gone
  if (photos) await slimOlder(path);
  return true;
}

async function saveInPlace(data, mark) {
  const { copy } = store.state.backup;
  const at = new Date().toISOString();
  const { photoFiles, size, left } = await photosForBackup();
  let done = { at, mark, count: itemCount(data), photoBytes: size, left, error: null, paused: false };
  try { await writeBackupPlace(copy.uri, withPhotos(data, photoFiles)); } catch (error) { done = { error: error.message || 'The file could not be saved.' }; }
  if (store.state.backup?.copy?.uri === copy.uri) note({ copy: { ...copy, ...done } });
  return !done.error;
}

/** Saves what changed since the last time. Does nothing if that is not needed. */
function autoBackup({ force = false } = {}) {
  if (running) return running;
  const now = force ? Infinity : Date.now(); // forced: do not wait for the hour to pass
  running = (async () => {
    const data = store.exportData();
    const mark = markWith(data);
    if (isDue(store.state, store.state.backup?.auto, mark, now)) await saveOnPhone(data, mark);
    const { copy } = store.state.backup || {};
    if (!copy || !isDue(store.state, copy, mark, now, copyWait(copy))) return;
    if (lostMuch(store.state, copy)) { if (!copy.paused) note({ copy: { ...copy, paused: true, error: `Nexus now holds much less than the copy in ${placeName(copy)}, so it was not replaced.` } }); return; }
    await saveInPlace(data, mark);
  })().catch(error => console.warn('Automatic backup failed:', error?.message || error)).finally(() => { running = null; });
  return running;
}

/** Saves anything that is not in the last automatic backup yet, before something big such as an update. */
export const backUpNow = () => (isNative ? autoBackup({ force: true }) : null);

/** Backs up shortly after Nexus opens and each time the user leaves it. */
export function startAutoBackup(changed) {
  if (!isNative) return;
  onChange = changed;
  setTimeout(() => autoBackup(), 4000);
  onLeaveApp(() => autoBackup());
}

export const placeName = copy => copy.place || copy.name;

/** The user picks a place for a copy that Nexus then keeps up to date. */
export async function choosePlace() {
  try {
    const file = await pickBackupPlace('nexus-backup.json');
    if (!file) return;
    const old = store.state.backup?.copy;
    store.setBackup({ copy: { uri: file.uri, name: file.name, place: file.onPhone ? '' : file.place, onPhone: file.onPhone }, snoozedUntil: null });
    if (old && old.uri !== file.uri) await releaseBackupPlace(old.uri);
    await updatePlace();
  } catch (error) {
    toast(error.message || 'That place could not be used.', { timeout: 7000 });
  }
}
/** Writes the copy now, also when it was paused. */
export async function updatePlace() {
  await running;
  const data = store.exportData();
  const { copy } = store.state.backup;
  store.setBackup({ copy: { ...copy, paused: false } });
  const ok = await saveInPlace(data, markWith(data));
  toast(ok ? `Copy saved in ${placeName(copy)}.` : store.state.backup.copy.error, { timeout: 6000 });
}
export async function forgetPlace() {
  const { copy } = store.state.backup;
  store.setBackup({ copy: null });
  await releaseBackupPlace(copy.uri);
  toast(`Nexus no longer updates the copy in ${placeName(copy)}. The file is still there.`, { timeout: 7000 });
}

/** Replaces everything with a backup, after setting aside what was there. Throws a readable error if it is not a backup. */
export async function restoreBackup(data) {
  validateBackup(data);
  const now = store.exportData();
  if (isNative && itemCount(store.state) && !store.state.backup?.examples) await saveOnPhone(now, null, { before: true });
  const failed = await restorePhotos(data.photoFiles);
  store.importData(data);
  toast(failed ? `Backup restored, but ${failed} photos could not be saved. Your device may be full.` : 'Backup restored.', { timeout: 15000, actionLabel: 'Undo', onAction: () => store.importData(now) });
}
export const openBackup = async file => {
  let text;
  try { text = await readBackup(file.path); } catch { throw new Error('That file is no longer on the phone.'); }
  const data = JSON.parse(text);
  const newest = store.state.backup?.files?.find(f => f.photos && f.path !== file.path);
  if (data.photoFiles || !newest || !data || typeof data !== 'object') return data;
  const wanted = usedPhotos(photoHolders(data));
  if (!wanted.size) return data;
  const { photoFiles = {} } = await readBackup(newest.path).then(JSON.parse).catch(() => ({}));
  return { ...data, photoFiles: Object.fromEntries(Object.entries(photoFiles).filter(([id]) => wanted.has(id))) };
};
