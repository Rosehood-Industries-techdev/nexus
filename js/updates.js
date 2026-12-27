// New versions of the phone app: a look at GitHub once a day, a notice, and an update from inside Nexus.
// The Google Play version does none of this: Google Play updates it, and it cannot go online.
// Going online is done by UpdatePlugin.java alone, and nothing about the user or their data is sent.
import { store } from './store.js';
import { isNative, capacitor } from './native.js';
import { toast } from './ui.js';
import { backUpNow } from './backup.js';
import { COLLECTIONS } from './collections.js';
import { NEWS, fromNotes, newsToShow } from './logic/news.js';
import { LATER_DAYS, checkDue, isNewer, updateToShow } from './logic/updates.js';

const Update = isNative ? capacitor.registerPlugin('Update') : null;
const App = isNative ? capacitor.registerPlugin('App') : null;
const KEY = 'nexus:update'; // belongs to this phone, not to the user's data

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start afresh */ }
const remember = patch => { saved = { ...saved, ...patch }; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* not important */ } };

let onChange = () => {};
/** `busy`: what is happening now, in words, or an empty string. `byStore`: this is the Google Play version. */
export const update = { current: '', busy: '', byStore: false };
const show = busy => { update.busy = busy; onChange(); };

export const newVersion = () => (!update.byStore && isNewer(saved.latest?.version, update.current) ? saved.latest : null);
export const updateNotice = () => (!update.byStore && store.state.settings.updateCheck ? updateToShow(saved, update.current) : null);
export const checkedAt = () => saved.checkedAt || 0;
export function updateLater() { remember({ later: { version: saved.latest.version, until: Date.now() + LATER_DAYS * 86400000 } }); onChange(); }

/** What this version brought, until the user has seen it. */
export const freshNews = () => newsToShow(saved.seen, update.current, true);
export function newsSeen() { remember({ seen: update.current }); onChange(); }

async function look() {
  const { version, size, notes } = await Update.check();
  remember({ checkedAt: Date.now(), latest: { version, size, items: fromNotes(notes) } });
}

export async function checkNow() {
  if (update.busy) return;
  show('Checking…');
  let message;
  try {
    await look();
    message = newVersion() ? `Nexus ${newVersion().version} is ready to download.` : 'You have the newest version.';
  } catch (error) { message = error.message; }
  show('');
  toast(message);
}

export async function installUpdate() {
  if (update.busy) return;
  show('Starting…');
  try {
    await look(); // the newest one, also if the notice is a few days old
    if (!newVersion()) throw new Error('You have the newest version.');
    await backUpNow();
    show('Downloading…');
    await Update.download();
    show('Installing…');
    await Update.install();
  } catch (error) {
    toast(error.message || 'The update did not work. Please try again.', { timeout: 8000 });
  }
  show('');
}

/** Looks for a new version when Nexus opens or comes back, at most once a day. Without internet it just tries again later. */
export async function startUpdates(changed) {
  onChange = changed;
  const app = isNative ? await Update.current().catch(() => ({})) : { version: NEWS[0].version };
  update.current = app.version || '';
  update.byStore = Boolean(app.byStore);
  // Someone new has nothing to catch up on.
  if (!saved.seen && update.current && !saved.checkedAt && COLLECTIONS.every(k => !store.state[k].length)) remember({ seen: update.current });
  if (!isNative || update.byStore) { onChange(); return; }
  Update.addListener('progress', ({ percent }) => { if (update.busy.startsWith('Downloading')) show(`Downloading ${percent}%`); });
  const auto = () => {
    if (!store.state.settings.updateCheck || update.busy || !checkDue(saved.checkedAt)) return;
    look().then(onChange, () => {});
  };
  onChange();
  setTimeout(auto, 6000);
  App.addListener('appStateChange', ({ isActive }) => { if (isActive) auto(); });
}
