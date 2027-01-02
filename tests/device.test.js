import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// A phone whose localStorage has no room left for the data. The file on the device is then the newest copy.
const KEY = 'nexus:data';
const doc = (...titles) => JSON.stringify({ version: 1, tasks: titles.map(title => ({ id: title, title, status: 'todo' })) });
const files = { 'nexus-data.json': JSON.stringify({ app: 'nexus', savedAt: 5000, data: doc('new', 'old') }) };
const local = new Map([[KEY, doc('old')], ['nexus:savedAt', '1000']]);
let full = true;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: {
  getItem: k => local.get(k) ?? null, removeItem: k => local.delete(k),
  get length() { return local.size; },
  setItem(k, v) { if (full) throw new Error('QuotaExceededError'); local.set(k, String(v)); },
} });
const Filesystem = {
  readFile: async ({ path }) => { if (!(path in files)) throw new Error('missing'); return { data: files[path] }; },
  writeFile: async ({ path, data }) => { files[path] = data; return { uri: path }; },
  copy: async ({ from, to }) => { files[to] = files[from]; },
};
const plugin = name => new Proxy({}, { get: (_, k) => (name === 'Filesystem' && Filesystem[k]) || (async () => ({})) });
globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
globalThis.window = Object.assign(globalThis, { addEventListener() {}, capacitorExports: { Capacitor: { isNativePlatform: () => true }, registerPlugin: plugin } });

test('with a full localStorage the newer file on the phone is used, and not overwritten with the older copy', async () => {
  const { restoreFromDevice } = await import('../js/native.js');
  await restoreFromDevice(KEY);
  const { store } = await import('../js/store.js');
  assert.deepEqual(store.list('tasks').map(t => t.title), ['new', 'old']);
  store.add('tasks', { title: 'added', status: 'todo' });
  await new Promise(done => setTimeout(done, 900));
  assert.deepEqual(JSON.parse(JSON.parse(files['nexus-data.json']).data).tasks.map(t => t.title), ['added', 'new', 'old']);
  full = false;
  store.add('tasks', { title: 'room again', status: 'todo' });
  assert.equal(JSON.parse(local.get(KEY)).tasks.length, 4, 'once there is room, localStorage is used again');
});

test('the page only runs its own files and sends nothing anywhere', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.match(policy, /connect-src 'self' data: blob:(;|$)/);
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(page), 'no script inside the page, as the policy would stop it');
});
