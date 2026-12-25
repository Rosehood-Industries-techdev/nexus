// The single source of truth. Everything lives in one JSON document saved to localStorage,
// so Nexus works fully offline and a backup is just that document.
// In the phone app it is also mirrored to a file on the device (see native.js).
import { uid } from './util.js';
import { STORAGE_KEY } from './store-key.js';
import { deviceBackedStorage } from './native.js';

export { STORAGE_KEY };
export const DATA_VERSION = 1;

export const COLLECTIONS = [
  'books', 'skills', 'languages', 'certificates',
  'notes', 'tasks', 'habits',
  'workouts', 'meals', 'records', 'weights',
  'transactions', 'budgets', 'sessions',
];

export const DEFAULT_SETTINGS = {
  theme: 'dark',          // dark | light | system
  accent: 'violet',       // violet | blue | emerald | rose | amber
  currency: 'USD',
  weightUnit: 'kg',       // kg | lb
  bodyModel: 'male',      // male | female (the muscle map's figure)
  calorieTarget: 2200,
  proteinTarget: 140,
};

export function blankState() {
  const state = { version: DATA_VERSION, profile: { name: '' }, settings: { ...DEFAULT_SETTINGS }, timer: null };
  for (const name of COLLECTIONS) state[name] = [];
  return state;
}

/** Fills in anything missing so older or partial documents always have the full shape. */
export function normalize(data) {
  const base = blankState();
  if (!data || typeof data !== 'object') return base;
  const state = { ...base, ...data, version: DATA_VERSION };
  state.profile = { ...base.profile, ...(data.profile || {}) };
  state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  for (const name of COLLECTIONS) state[name] = Array.isArray(data[name]) ? data[name] : [];
  return state;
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

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

export function createStore(storage = memoryStorage()) {
  let state = load();
  const listeners = new Set();

  function load() {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      return raw ? normalize(JSON.parse(raw)) : blankState();
    } catch {
      return blankState();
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
    setProfile(patch) { state = { ...state, profile: { ...state.profile, ...patch } }; commit(); },
    setTimer(timer) { state = { ...state, timer }; commit(); },

    exportData() { return { app: 'nexus', exportedAt: new Date().toISOString(), ...state }; },
    importData(data) { state = validateBackup(data); commit(); },
    replace(next) { state = normalize(next); commit(); },
    reset() { state = { ...blankState(), settings: state.settings }; commit(); },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function browserStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem('nexus:probe', '1');
    s.removeItem('nexus:probe');
    return s;
  } catch {
    return undefined; // private mode or a non-browser runtime: fall back to memory
  }
}

export const store = createStore(deviceBackedStorage(browserStorage(), STORAGE_KEY));
