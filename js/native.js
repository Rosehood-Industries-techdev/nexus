// Support for the installed phone app (Android, and iOS later), built with Capacitor.
// In a normal browser `isNative` is false and everything here does nothing.
//
// Inside the app, data is kept in two places on the phone and never leaves it:
//   1. localStorage, which the store reads and writes synchronously, as in the browser.
//   2. A file in the app's private storage (nexus-data.json, plus the copy before it).
//      The phone's OS can clear a WebView's localStorage when space runs low; it does not
//      touch this file. It is removed only if the app is uninstalled.
// At start-up the newer of the two wins, so an interrupted write never loses data.

const cap = globalThis.capacitorExports;
export const capacitor = cap;
export const isNative = Boolean(cap?.Capacitor?.isNativePlatform?.());

const Filesystem = isNative ? cap.registerPlugin('Filesystem') : null;
const Share = isNative ? cap.registerPlugin('Share') : null;
const App = isNative ? cap.registerPlugin('App') : null;
const StatusBar = isNative ? cap.registerPlugin('StatusBar') : null;

/** Light status bar icons on the dark theme, dark icons on the light theme. */
export function setStatusBarTheme(dark) {
  StatusBar?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
}

const DATA = 'DATA';           // the app's private internal storage
const CACHE = 'CACHE';
const DOCUMENTS = 'DOCUMENTS';
const FILE = 'nexus-data.json';
const PREVIOUS = 'nexus-data.previous.json';
const STAMP_KEY = 'nexus:savedAt';
const WRITE_DELAY = 300;       // ms; typing in a note saves once it pauses

async function readSaved(path) {
  try {
    const { data } = await Filesystem.readFile({ path, directory: DATA, encoding: 'utf8' });
    const saved = JSON.parse(data);
    if (typeof saved?.data !== 'string' || !Number.isFinite(saved.savedAt)) return null;
    JSON.parse(saved.data); // only accept a complete document
    return saved;
  } catch {
    return null;
  }
}

/** The newest document when localStorage has no room for it. What localStorage still holds is then older, and must not be used. */
let held = null;

/** Before the app starts: if the device file is newer than localStorage (or localStorage was wiped), restore it. */
export async function restoreFromDevice(key) {
  if (!isNative) return;
  const saved = (await readSaved(FILE)) || (await readSaved(PREVIOUS));
  if (!saved) return;
  let newer = false;
  try {
    const localStamp = Number(localStorage.getItem(STAMP_KEY)) || 0;
    let readable = false;
    try { readable = !!JSON.parse(localStorage.getItem(key)); } catch { /* damaged: use the file */ }
    newer = !readable || saved.savedAt > localStamp;
    if (newer) {
      localStorage.setItem(key, saved.data);
      localStorage.setItem(STAMP_KEY, String(saved.savedAt));
    }
  } catch {
    // localStorage is full: work from the file's document instead.
    if (newer) held = saved.data;
  }
}

const errorListeners = new Set();
export const onDeviceSaveError = fn => errorListeners.add(fn);

/**
 * Wraps the store's storage so every save of `key` is also written to the device file.
 * Writes are queued in order and coalesced; pending data is flushed when the app goes to the background.
 */
export function deviceBackedStorage(storage, key) {
  if (!isNative || !storage) return storage;
  let pending = null;
  let timer = null;
  let queue = Promise.resolve();

  async function write(payload) {
    // Keep the last good copy first, so a write cut off half-way can never leave nothing to restore.
    try { await Filesystem.copy({ from: FILE, to: PREVIOUS, directory: DATA, toDirectory: DATA }); } catch { /* first save */ }
    await Filesystem.writeFile({ path: FILE, data: payload, directory: DATA, encoding: 'utf8' });
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (pending === null) return queue;
    const payload = pending;
    pending = null;
    queue = queue.then(() => write(payload)).catch(error => errorListeners.forEach(fn => fn(error)));
    return queue;
  }

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  document.addEventListener('pause', flush); // Capacitor's "app sent to background" event
  window.addEventListener('pagehide', flush);

  return {
    getItem: k => (k === key && held !== null ? held : storage.getItem(k)),
    removeItem: k => { if (k === key) held = null; storage.removeItem(k); },
    setItem(k, value) {
      if (k !== key) return storage.setItem(k, value);
      const savedAt = Date.now();
      pending = JSON.stringify({ app: 'nexus', savedAt, data: String(value) });
      clearTimeout(timer);
      timer = setTimeout(flush, WRITE_DELAY);
      try {
        storage.setItem(k, value);
        storage.setItem(STAMP_KEY, String(savedAt));
        held = null;
      } catch {
        // localStorage is full. The device file has no such limit and wins at the next start, so keep going.
        held = String(value);
      }
    },
  };
}

/** Saves a backup into the phone's Documents folder. Returns where it went. */
export async function saveBackupToDevice(filename, text) {
  const path = `Nexus/${filename}`;
  try {
    await Filesystem.writeFile({ path, data: text, directory: DOCUMENTS, encoding: 'utf8', recursive: true });
  } catch {
    // Older Android versions need permission to write to Documents.
    const status = await Filesystem.requestPermissions().catch(() => null);
    if (status?.publicStorage !== 'granted') throw new Error('Nexus needs storage permission to save into Documents. Use "Share backup" instead.');
    await Filesystem.writeFile({ path, data: text, directory: DOCUMENTS, encoding: 'utf8', recursive: true });
  }
  return `Documents/${path}`;
}

/* ---------- Automatic backups ---------- */
const BackupFile = isNative ? cap.registerPlugin('BackupFile') : null;

/** Writes a backup without asking for anything. Null if Android (10 or older) has not given storage permission yet. */
export async function writeBackup(path, text) {
  const { publicStorage } = await Filesystem.checkPermissions();
  if (publicStorage !== 'granted') return null;
  const write = p => Filesystem.writeFile({ path: p, data: text, directory: DOCUMENTS, encoding: 'utf8', recursive: true }).then(() => p);
  // After reinstalling, a file of the earlier copy of Nexus can be in the way, and Android keeps the two apart.
  return write(path).catch(() => write(path.replace(/\.json$/, `-${Date.now().toString(36)}.json`)));
}
export const readBackup = async path => (await Filesystem.readFile({ path, directory: DOCUMENTS, encoding: 'utf8' })).data;
export const deleteBackup = path => Filesystem.deleteFile({ path, directory: DOCUMENTS });
/** Lets the user choose a place, such as Google Drive. Resolves { uri, name, place, onPhone }, or null if they changed their mind. */
export const pickBackupPlace = async name => { const file = await BackupFile.pick({ name }); return file.uri ? file : null; };
export const writeBackupPlace = (uri, text) => BackupFile.write({ uri, text });
export const releaseBackupPlace = uri => BackupFile.release({ uri });
export const onLeaveApp = fn => App?.addListener('appStateChange', ({ isActive }) => { if (!isActive) fn(); });

/** Opens the phone's share sheet with a backup file (save to Drive or Files, email it, etc.). Returns false if cancelled. */
export async function shareBackup(filename, text) {
  const { uri } = await Filesystem.writeFile({ path: filename, data: text, directory: CACHE, encoding: 'utf8' });
  try {
    await Share.share({ title: 'Nexus backup', files: [uri], dialogTitle: 'Save or send your Nexus backup' });
    return true;
  } catch (error) {
    if (/cancel/i.test(error?.message || '')) return false;
    throw error;
  }
}

/**
 * Android back button, like other tab-based apps: close an open dialog or the menu first,
 * then leave a detail view (such as one note) for its list, then go Home, and on Home leave the app.
 * (The WebView does not count in-app page changes as history, so this does not rely on it.)
 */
export function handleBackButton({ closeDrawer }) {
  if (!isNative) return;
  App.addListener('backButton', () => {
    if (document.getElementById('lock')) { App.minimizeApp(); return; }
    const dialog = [...document.querySelectorAll('dialog[open]')].pop();
    if (dialog) { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
    if (document.body.classList.contains('drawer-open')) { closeDrawer(); return; }
    const [page, query] = location.hash.replace(/^#\/?/, '').split('?');
    if (page && query) { location.hash = `#/${page}`; return; }
    if (page) { location.hash = '#/'; return; }
    App.exitApp();
  });
}
