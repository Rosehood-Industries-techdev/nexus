// The single source of truth. Everything lives in one JSON document saved to localStorage,
// so Nexus works fully offline and a backup is just that document.
// In the phone app it is also mirrored to a file on the device (see native.js).
import { uid } from './util.js';
import { COLLECTIONS } from './collections.js';
import { STORAGE_KEY } from './store-key.js';
import { localCurrency } from './logic/currency.js';
import { deviceBackedStorage } from './native.js';
import { convertWeights } from './logic/fitness.js';
import { repair } from './logic/repair.js';

export { STORAGE_KEY };
export const DATA_VERSION = 1;
/** Where saved data that could not be read is kept, so it is never overwritten. */
export const DAMAGED_KEY = 'nexus:damaged';

export { COLLECTIONS };

export const DEFAULT_SETTINGS = {
  homeOpen: [], // panels on Home that stay open on a phone
  theme: 'dark',          // dark | light | system
  accent: 'violet',       // violet | blue | emerald | rose | amber
  currency: 'USD',
  weightUnit: 'kg',       // kg | lb
  bodyModel: 'male',      // male | female (the muscle map's figure)
  calorieTarget: 2200,
  proteinTarget: 140,
  mealEntry: 'per100',    // per100 | total: how food values are typed in
  mealEnergy: 'kcal',     // kcal | kj, as on the user's food labels
  sleepTarget: 8,         // hours
  waterTarget: 2000,      // ml a day; 0 = no goal
  waterGlass: 250,        // ml, for the button that adds one glass
  waterReminders: false,  // phone app: only when less was drunk than fits the time of day
  waterFrom: '08:00',
  waterUntil: '20:00',
  checkIn: 'home',        // off | home (a card on Home) | remind (a notification too)
  checkInAt: '20:00',
  checkInDone: null,      // the last day that was closed or skipped
  reviewSeen: null,       // Monday of the last week looked back on
  readingGoal: null,      // { books, year }: books a year, starting that year
  billReminder: 2,        // days before a regular payment; 0 = off
  autoBackup: true,       // phone app: save a backup file by itself
  updateCheck: true,      // phone app: look for a new version once a day
  widgetWhenLocked: false, // phone app: show names on the home screen widget while the app lock is on
  statementReminder: true,
  budgetWarnAt: 80,       // percent of a budget; 0 = no warnings
  supportAsked: null,     // the day Nexus last asked for support, or 'never'
  monthSeen: null,        // last month looked back on
  moneyRemindAt: '09:00', // for both of these
};

/** `plan`: what to do with the pay (see logic/budgets.js), `planSkipped`: the payday the user does not want one for. `quiet`: budget warnings waved away. */
/** `cash`: { amount, date, at } the account balance as typed in. `hidden`: regular payments the user said are not bills.
 * `categories`: the user's own ones, next to those in logic/money.js. */
const BLANK_MONEY = { plan: null, planSkipped: null, quiet: [], cash: null, hidden: [], snoozedUntil: null, categories: { expense: [], income: [] } };

export function blankState() {
  const state = { version: DATA_VERSION, profile: { name: '' }, settings: { ...DEFAULT_SETTINGS }, timer: null, training: null, money: { ...BLANK_MONEY }, lock: null, backup: null };
  for (const name of COLLECTIONS) state[name] = [];
  return state;
}

const isItem = item => !!item && typeof item === 'object' && !Array.isArray(item);

/** Fills in anything missing so older or partial documents always have the full shape. */
export function normalize(data) {
  const base = blankState();
  if (!data || typeof data !== 'object') return base;
  const state = { ...base, ...data, version: DATA_VERSION };
  state.profile = { ...base.profile, ...(data.profile || {}) };
  state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  if (!Array.isArray(state.settings.homeOpen)) state.settings.homeOpen = [];
  state.money = { ...BLANK_MONEY, ...(data.money || {}) };
  if (!Array.isArray(state.money.hidden)) state.money.hidden = [];
  if (!Array.isArray(state.money.quiet)) state.money.quiet = [];
  if (!Array.isArray(state.money.plan?.bills)) state.money.plan = null;
  delete state.photoFiles; // photos in a backup are files of their own (js/photos.js)
  const own = type => (Array.isArray(state.money.categories?.[type]) ? state.money.categories[type].filter(c => typeof c === 'string') : []);
  state.money.categories = { expense: own('expense'), income: own('income') };
  for (const name of COLLECTIONS) state[name] = Array.isArray(data[name]) ? data[name].filter(isItem) : []; // one broken item must not stop a page
  return repair(state, base);
}

/** Throws a readable error if a file is not a Nexus backup. */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || data.app !== 'nexus') throw new Error('This file is not a Nexus backup.');
  if (Number(data.version) > DATA_VERSION) throw new Error('This backup comes from a newer version of Nexus.');
  for (const name of COLLECTIONS) {
    if (data[name] !== undefined && !Array.isArray(data[name])) throw new Error(`The backup's "${name}" section is damaged.`);
  }
  return normalize(data);
}

/**
 * Looks inside a backup before it replaces anything: { data, count, broken, at }. `broken` is how many items cannot be read.
 * Throws a readable error if there is nothing in it to go back to. Every real backup has its lists, also when they are empty.
 */
export function inspectBackup(data) {
  const valid = validateBackup(data);
  const lists = COLLECTIONS.filter(name => Array.isArray(data[name]));
  const count = lists.reduce((total, name) => total + valid[name].length, 0);
  const broken = lists.reduce((total, name) => total + data[name].length, 0) - count;
  if (!lists.length || (broken && !count)) throw new Error('This backup is damaged: there is nothing in it that can be read. Your data was not changed.');
  return { data: valid, count, broken, at: Number.isNaN(Date.parse(data.exportedAt)) ? null : data.exportedAt };
}

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

/** `newUser`: settings for someone who has nothing saved yet, such as the currency of their country. */
export function createStore(storage = memoryStorage(), { newUser = {} } = {}) {
  const fresh = () => { const blank = blankState(); return { ...blank, settings: { ...blank.settings, ...newUser } }; };
  let foundDamage = false;
  let state = load();
  const listeners = new Set();

  function load() {
    let raw = null;
    try { raw = storage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
    if (!raw) return fresh();
    let data = null;
    try { data = JSON.parse(raw); } catch { /* cut off or corrupt */ }
    const isDocument = !!data && typeof data === 'object' && !Array.isArray(data);
    const complete = isDocument && COLLECTIONS.every(name => data[name] === undefined || (Array.isArray(data[name]) && data[name].every(isItem)));
    // The next save replaces what is stored, so put the original aside first.
    if (!complete) keepDamaged(raw);
    return isDocument ? normalize(data) : blankState();
  }

  function keepDamaged(raw) {
    foundDamage = true;
    try {
      storage.setItem(DAMAGED_KEY, raw);
    } catch {
      // No room for a second copy: move it instead.
      try {
        storage.removeItem(STORAGE_KEY);
        storage.setItem(DAMAGED_KEY, raw);
      } catch {
        try { storage.setItem(STORAGE_KEY, raw); } catch { /* nothing more can be done */ }
      }
    }
  }

  function commit({ silent = false } = {}) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      listeners.forEach(fn => fn({ error }));
    }
    if (!silent) listeners.forEach(fn => fn({ state }));
  }

  const assertCollection = name => {
    if (!COLLECTIONS.includes(name)) throw new Error(`Unknown collection: ${name}`);
  };

  return {
    get state() { return state; },
    /** True if the saved data could not be fully read when Nexus started. */
    get foundDamage() { return foundDamage; },
    damagedCopy() { try { return storage.getItem(DAMAGED_KEY); } catch { return null; } },
    discardDamagedCopy() { try { storage.removeItem(DAMAGED_KEY); } catch { /* storage unavailable */ } commit(); },
    list(name) { assertCollection(name); return state[name]; },
    find(name, id) { assertCollection(name); return state[name].find(item => item.id === id); },

    add(name, item, options) {
      assertCollection(name);
      const record = { id: uid(), createdAt: new Date().toISOString(), ...item };
      state = { ...state, [name]: [record, ...state[name]] };
      commit(options);
      return record;
    },
    update(name, id, patch, options) {
      assertCollection(name);
      let updated = null;
      state = {
        ...state,
        [name]: state[name].map(item => {
          if (item.id !== id) return item;
          updated = { ...item, ...(typeof patch === 'function' ? patch(item) : patch), updatedAt: new Date().toISOString() };
          return updated;
        }),
      };
      if (updated) commit(options);
      return updated;
    },
    /** Removes an item and returns what is needed to undo it. */
    remove(name, id, options) {
      assertCollection(name);
      const index = state[name].findIndex(item => item.id === id);
      if (index < 0) return null;
      const item = state[name][index];
      state = { ...state, [name]: state[name].filter(x => x.id !== id) };
      commit(options);
      return { name, item, index };
    },
    restore({ name, item, index }) {
      const list = [...state[name]];
      list.splice(Math.min(index, list.length), 0, item);
      state = { ...state, [name]: list };
      commit();
    },

    setSettings(patch) { state = { ...state, settings: { ...state.settings, ...patch } }; commit(); },
    /** Switches between kg and lb, converting every logged weight so it stays the same real weight. */
    setWeightUnit(unit) {
      const from = state.settings.weightUnit;
      if (unit === from) return;
      state = { ...state, ...convertWeights(state, from, unit), settings: { ...state.settings, weightUnit: unit } };
      commit();
    },
    setProfile(patch) { state = { ...state, profile: { ...state.profile, ...patch } }; commit(); },
    setMoney(patch) { state = { ...state, money: { ...state.money, ...patch } }; commit(); },
    /** The workout that is going on now (see logic/training.js). */
    setTraining(training, options) { state = { ...state, training }; commit(options); },
    setTimer(timer) { state = { ...state, timer }; commit(); },

    /** The PIN lock (see logic/lock.js) and when the last backup was made belong to this device, not to the data. */
    setLock(lock, options) { state = { ...state, lock }; commit(options); },
    setBackup(patch, options) { state = { ...state, backup: { ...state.backup, ...patch } }; commit(options); },

    exportData() {
      const { lock, backup, ...data } = state;
      return { app: 'nexus', exportedAt: new Date().toISOString(), ...data };
    },
    importData(data) { state = { ...validateBackup(data), lock: state.lock, backup: { ...state.backup, examples: false, lastAt: new Date().toISOString() } }; commit(); },
    replace(next) { state = { ...normalize(next), lock: state.lock, backup: state.backup }; commit(); },
    /** Backup files stay, so the way back to them does too. The copy in the user's own place is let go, so nothing replaces it. */
    reset() { state = { ...blankState(), settings: state.settings, lock: state.lock, backup: state.backup?.files ? { files: state.backup.files } : null }; commit(); },

    /** Takes over what another browser tab saved, so this one does not overwrite it with its own older copy. */
    reload() {
      let data = null;
      try { data = JSON.parse(storage.getItem(STORAGE_KEY)); } catch { /* keep what is here */ }
      if (!isItem(data)) return;
      state = normalize(data);
      listeners.forEach(fn => fn({ state, outside: true }));
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function browserStorage() {
  let s;
  try {
    s = globalThis.localStorage;
    s.setItem('nexus:probe', '1');
    s.removeItem('nexus:probe');
    return s;
  } catch {
    // Full is not the same as missing: what is in there must still be read, or Nexus would open empty.
    try { if (s.length) return s; } catch { /* not there at all */ }
    return undefined; // private mode or a non-browser runtime: fall back to memory
  }
}

export const store = createStore(deviceBackedStorage(browserStorage(), STORAGE_KEY), { newUser: { currency: localCurrency() } });
