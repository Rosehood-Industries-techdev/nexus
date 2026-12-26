// Copies the web app into www/, the folder Capacitor packages into the phone app.
// Run by `npm run app:sync`; you rarely need to run it on its own.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'www');
const ENTRIES = ['index.html', 'manifest.webmanifest', 'icon.svg', 'TERMS.md', 'PRIVACY.md', 'THIRD_PARTY_NOTICES.md', 'css', 'js'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const entry of ENTRIES) fs.cpSync(path.join(root, entry), path.join(out, entry), { recursive: true });

// Keep the bundled Capacitor runtime in step with the installed version.
fs.copyFileSync(path.join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), path.join(out, 'js/vendor/capacitor.js'));
fs.copyFileSync(path.join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), path.join(root, 'js/vendor/capacitor.js'));

console.log('Web app copied to www/');
