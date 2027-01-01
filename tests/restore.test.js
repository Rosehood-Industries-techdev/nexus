import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, createStore, inspectBackup, DAMAGED_KEY, STORAGE_KEY } from '../js/store.js';
import { itemCount, restoreWarning } from '../js/logic/backup.js';

const made = () => { const s = createStore(); s.add('tasks', { title: 'a' }); s.add('notes', { body: 'b' }); return s.exportData(); };

test('a real backup is counted, also an older one without the newer lists', () => {
  const { count, broken, at } = inspectBackup(made());
  assert.deepEqual([count, broken, typeof at], [2, 0, 'string']);
  const { waters, debts, ...older } = made();
  assert.equal(inspectBackup(older).count, 2);
  assert.equal(inspectBackup(createStore().exportData()).count, 0, 'a backup of an empty Nexus is a real one');
});

test('a backup without anything to read is refused', () => {
  for (const bad of [{ app: 'nexus', version: 1 }, { app: 'nexus', version: 1, settings: {}, exportedAt: 'x' }, { app: 'nexus', version: 1, tasks: [null, 'x', 3] }]) assert.throws(() => inspectBackup(bad), /damaged/);
  for (const bad of [null, [], 'x', 5, {}, { tasks: [] }]) assert.throws(() => inspectBackup(bad), /not a Nexus backup/);
});

test('broken items are left out and the rest is kept', () => {
  const data = { ...made(), exportedAt: 'never' };
  data.tasks = [null, ...data.tasks, 'x', []];
  const found = inspectBackup(data);
  assert.deepEqual([found.count, found.broken, found.at], [2, 3, null]);
  const s = createStore();
  s.importData(data);
  assert.equal(s.list('tasks').length, 1);
});

test('saved data with broken items still opens, and the original is kept', () => {
  const raw = JSON.stringify({ ...blankState(), tasks: [null, { id: '1', title: 'a' }] });
  const map = new Map([[STORAGE_KEY, raw]]);
  const s = createStore({ getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) });
  assert.deepEqual([itemCount(s.state), s.foundDamage, map.get(DAMAGED_KEY)], [1, true, raw]);
});

test('the question before restoring says what will happen', () => {
  const ask = (count, now, broken = 0, day) => restoreWarning({ count, broken }, now, day);
  assert.equal(ask(120, 100, 0, 'Dec 3').text, 'This backup from Dec 3 has 120 items. Nexus has 100 items now. Everything in Nexus is replaced by the backup. Continue?');
  assert.equal(ask(120, 100).less, false);
  assert.ok(ask(0, 100).less);
  assert.match(ask(0, 100).text, /is empty.*right file/);
  assert.match(ask(5, 0, 1).text, /Nexus is empty now\. One item is damaged and will be left out\. Continue\?$/);
});

test('a fresh start, and settings that make no sense, have a usable Home', () => {
  assert.deepEqual(createStore().state.settings.homeOpen, []);
  const s = createStore();
  s.importData({ ...made(), settings: { homeOpen: 'x' } });
  assert.deepEqual(s.state.settings.homeOpen, []);
});
