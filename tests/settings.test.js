import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findSettings, GROUPS, SETTINGS } from '../js/logic/settings-index.js';

const all = ['reminders', 'native', 'lock', 'scan', 'update', 'support'];
const first = (query, has = all) => findSettings(query, has)[0]?.at;

test('settings are found in the words people use', () => {
  for (const [query, at] of Object.entries({
    backup: 'backup', 'back up': 'backup', pin: 'pin', password: 'pin', 'change my pin': 'pin', 'dark mode': 'theme', fingerprint: 'fingerprint', currency: 'currency', rand: 'currency',
    'google drive': 'copy', restore: 'restore', 'delete everything': undefined, 'delete data': 'delete', widget: 'widgets', 'water goal': 'water', notif: 'notifications', privacy: 'policy', update: 'update', donate: 'support',
  })) assert.equal(first(query), at, query);
});

test('nothing is offered that the device does not have, and noise finds nothing', () => {
  assert.equal(first('fingerprint', []), undefined);
  assert.equal(first('password', []), undefined);
  for (const query of ['', ' ', 'a', 'settings', 'the', 'zzz']) assert.deepEqual(findSettings(query, all), [], query);
});

test('every setting belongs to a part of the page and points at something on it', () => {
  const page = readFileSync(new URL('../js/pages/settings.js', import.meta.url), 'utf8');
  assert.equal(new Set(SETTINGS.map(s => s.at)).size, SETTINGS.length);
  for (const s of SETTINGS) {
    assert.ok(GROUPS[s.group], s.at);
    const key = s.show.match(/^#([\w-]+)$|="([\w=-]+)"|\.([\w-]+)$/).slice(1).find(Boolean);
    if (s.at !== 'sample' && !['theme', 'unit', 'budget-warn', 'check-in', 'bill-reminder', 'statement-reminder', 'water-reminders', 'auto-backup'].includes(key)) assert.ok(page.includes(key), `${s.at}: ${key}`);
    else assert.ok(page.includes(`'${key}'`) || page.includes(`"${key}"`), `${s.at}: ${key}`);
  }
  for (const group of Object.keys(GROUPS)) assert.ok(page.includes(`group('${group}'`), group);
});
