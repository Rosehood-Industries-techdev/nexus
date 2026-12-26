// Prints the notes for a release: node scripts/release-notes.js <version> <previous version>
// Stops the build if js/logic/news.js does not say what is new.
import { newsBetween, toNotes } from '../js/logic/news.js';

const [version, previous = '0'] = process.argv.slice(2).map(v => v.replace(/^v/, ''));
const entries = newsBetween(previous || '0', version);
if (!entries.length) {
  console.error(`::error::Say what is new: add an entry for ${version} to js/logic/news.js. It must be newer than ${previous} and not newer than ${version}.`);
  process.exit(1);
}
console.log(toNotes(entries));
