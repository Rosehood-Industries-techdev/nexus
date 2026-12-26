import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the offline file list matches the files on disk', () => {
  const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const listed = [...source.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
  const onDisk = ['js', 'css'].flatMap(dir => fs.readdirSync(path.join(root, dir), { recursive: true })
    .map(name => path.join(dir, name))
    .filter(file => fs.statSync(path.join(root, file)).isFile())
    .map(file => file.replaceAll('\\', '/')));
  // One missing file stops offline mode from installing; one unlisted file breaks the app offline.
  assert.deepEqual(listed.sort(), ['index.html', 'manifest.webmanifest', 'icon.svg', 'TERMS.md', 'PRIVACY.md', 'THIRD_PARTY_NOTICES.md', ...onDisk].sort());
});
