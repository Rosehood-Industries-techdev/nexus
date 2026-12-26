import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { NEWS, fromNotes, newsBetween, newsToShow, toNotes } from '../js/logic/news.js';
import { isNewer } from '../js/logic/updates.js';

const news = ['1.1.10', '1.1.9', '1.1.7'].map(version => ({ version, items: [`in ${version}`] }));
const versions = list => list.map(n => n.version);

test('every version says what is new, newest first', () => {
  NEWS.forEach((n, i) => {
    assert.match(n.version, /^\d+\.\d+\.\d+$/);
    assert.ok(n.items.length && n.items.length <= 12);
    assert.ok(n.items.every(item => item.trim() === item && item.length > 5 && item.length <= 160 && !item.includes('\n')), n.version);
    if (i) assert.ok(isNewer(NEWS[i - 1].version, n.version), n.version);
  });
});

test('after an update, only what the user has not seen', () => {
  assert.deepEqual(versions(newsToShow('1.1.7', '1.1.10', true, news)), ['1.1.10', '1.1.9'], 'also the versions that were skipped');
  assert.deepEqual(newsToShow('1.1.10', '1.1.10', true, news), []);
  assert.deepEqual(versions(newsToShow(undefined, '1.1.10', true, news)), ['1.1.10'], 'the first update that has this');
  assert.deepEqual(newsToShow(undefined, '1.1.10', false, news), [], 'nothing for a new user');
  assert.deepEqual(newsToShow('1.1.7', '', true, news), []);
  assert.deepEqual(versions(newsBetween('1.1.7', '1.1.9', news)), ['1.1.9'], 'nothing from the future');
});

test('release notes go to GitHub and back', () => {
  assert.deepEqual(fromNotes(`${toNotes(news)}\r\n\r\n## What's Changed\n* something by someone\n**Full Changelog**: https://x`), ['in 1.1.10', 'in 1.1.9', 'in 1.1.7']);
  assert.deepEqual(fromNotes(null), []);
  const run = (...args) => spawnSync(process.execPath, ['scripts/release-notes.js', ...args], { encoding: 'utf8' });
  const [top, before] = NEWS;
  const good = run(top.version, `v${before.version}`);
  assert.equal(good.status, 0);
  assert.deepEqual(fromNotes(good.stdout), top.items);
  assert.equal(run('99.0.0', `v${top.version}`).status, 1, 'no entry, no release');
});
