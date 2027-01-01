// What the search can find on the Settings page, in the words people use for it.
// `at` is its name in a link (#/settings?at=pin), `group` the part of the page it is in, `show` what to bring into view there.
// `needs`: only where the device or the browser has it, see findSettings().
export const GROUPS = {
  you: 'You and the look', goals: 'Units and goals', money: 'Money', reminders: 'Check-in and reminders',
  widgets: 'Home screen widgets', privacy: 'App lock', data: 'Backup and data', updates: 'Updates', about: 'About Nexus',
};

export const SETTINGS = [
  { at: 'name', group: 'you', label: 'Your name', words: 'profile call me greeting', show: '#s-name' },
  { at: 'theme', group: 'you', label: 'Theme: dark or light', words: 'mode night black white appearance look screen', show: '[data-action="theme"]' },
  { at: 'accent', group: 'you', label: 'Accent colour', words: 'color appearance look violet purple blue green emerald rose pink amber orange', show: '[data-action="accent"]' },
  { at: 'currency', group: 'goals', label: 'Currency', words: 'money rand zar dollar usd euro eur pound', show: '#s-currency' },
  { at: 'unit', group: 'goals', label: 'Weight unit: kg or lb', words: 'kilos pounds kilograms', show: '[data-action="unit"]' },
  { at: 'calories', group: 'goals', label: 'Daily calorie target', words: 'goal food meals kcal', show: '#s-cal' },
  { at: 'protein', group: 'goals', label: 'Daily protein target', words: 'goal food meals', show: '#s-protein' },
  { at: 'sleep', group: 'goals', label: 'Sleep goal', words: 'target hours night', show: '#s-sleep' },
  { at: 'water', group: 'goals', label: 'Water goal', words: 'target drink litres ml', show: '#s-water' },
  { at: 'glass', group: 'goals', label: 'Size of your glass', words: 'water drink cup ml', show: '#s-glass' },
  { at: 'budget', group: 'money', label: 'Budget warnings', words: 'alert warn limit overspend', show: '[data-action="budget-warn"]' },
  { at: 'categories', group: 'money', label: 'Your money categories', words: 'category add rename delete own spending income expense', show: '[data-action="category-add"]' },
  { at: 'checkin', group: 'reminders', label: 'Evening check-in', words: 'day mood ask time', show: '[data-action="check-in"]' },
  { at: 'notifications', group: 'reminders', label: 'Notifications', words: 'reminders alerts alarm turn on', show: '.set-notifications', needs: 'reminders' },
  { at: 'exact', group: 'reminders', label: 'Reminders right on time', words: 'exact late alarm notifications', show: '.set-exact', needs: 'reminders' },
  { at: 'bills', group: 'reminders', label: 'Remind me of payments', words: 'reminders bills regular debit orders notifications', show: '[data-action="bill-reminder"]', needs: 'reminders' },
  { at: 'statement', group: 'reminders', label: 'Remind me of a new bank statement', words: 'reminders notifications', show: '[data-action="statement-reminder"]', needs: 'reminders' },
  { at: 'water-reminders', group: 'reminders', label: 'Water reminders', words: 'drink notifications', show: '[data-action="water-reminders"]', needs: 'reminders' },
  { at: 'widgets', group: 'widgets', label: 'Add a home screen widget', words: 'widgets today focus timer', show: '[data-action="widget-add"]', needs: 'native' },
  { at: 'pin', group: 'privacy', label: 'App lock and PIN', words: 'password code security privacy private lock change', show: '[data-action="pin-set"]', needs: 'lock' },
  { at: 'fingerprint', group: 'privacy', label: 'Fingerprint or face', words: 'biometric bio unlock security privacy lock', show: '[data-action="scan-toggle"]', needs: 'scan' },
  { at: 'backup', group: 'data', label: 'Back up', words: 'backup save export download copy file data', show: '[data-action="export"]' },
  { at: 'auto', group: 'data', label: 'Automatic backup', words: 'back up save daily', show: '[data-action="auto-backup"]', needs: 'native' },
  { at: 'copy', group: 'data', label: 'Backup copy outside this phone', words: 'back up google drive cloud place', show: '[data-action^="place-"]', needs: 'native' },
  { at: 'share', group: 'data', label: 'Share backup', words: 'back up send email drive export new phone move transfer', show: '[data-action="share"]', needs: 'native' },
  { at: 'restore', group: 'data', label: 'Restore a backup', words: 'import open file back up new phone move transfer recover', show: '[data-action="import"]' },
  { at: 'sample', group: 'data', label: 'Load example data', words: 'sample demo try', show: '[data-action="sample"]' },
  { at: 'delete', group: 'data', label: 'Delete all data', words: 'reset erase remove clear wipe start over', show: '[data-action="reset"]' },
  { at: 'news', group: 'updates', label: 'What is new', words: 'version changes updates news', show: '[data-action="news"]' },
  { at: 'update', group: 'updates', label: 'Check for a new version', words: 'update upgrade latest', show: '[data-action="update-check"], [data-action="update"]', needs: 'update' },
  { at: 'support', group: 'about', label: 'Support the developer', words: 'donate donation tip', show: '[data-action="support"]', needs: 'support' },
  { at: 'terms', group: 'about', label: 'Terms of Use', words: 'legal rules conditions', show: '[href*="doc=terms"]' },
  { at: 'policy', group: 'about', label: 'Privacy Policy', words: 'legal data', show: '[href*="doc=privacy"]' },
  { at: 'notices', group: 'about', label: 'Third-party notices', words: 'licences licenses legal open source', show: '[href*="doc=notices"]' },
];

export const settingAt = at => SETTINGS.find(s => s.at === at);

const wordsOf = text => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const FILLER = new Set(['my', 'the', 'a', 'to', 'for', 'of', 'in', 'set', 'change', 'setting', 'settings', 'how', 'do', 'i']);

/** The settings every word of `query` fits, those with it in their name first. `has` lists what this device can do. */
export function findSettings(query, has = []) {
  const said = wordsOf(query);
  const asked = said.filter(w => !FILLER.has(w));
  if (!asked.length || (asked.length === 1 && asked[0].length < 2)) return [];
  const fits = (list, word) => list.some(w => w.startsWith(word));
  // Its own name first, then whole words, then words in the label.
  const score = ({ s, label, all }) => (s.at === asked.join('') ? 100 : 0) + asked.filter(w => all.includes(w)).length * 2 + asked.filter(w => fits(label, w)).length * 3;
  return SETTINGS.filter(s => !s.needs || has.includes(s.needs))
    .map(s => ({ s, label: wordsOf(s.label), all: [...wordsOf(s.label), ...wordsOf(s.words)] }))
    .filter(({ all }) => asked.every(w => fits(all, w)))
    .sort((a, b) => score(b) - score(a))
    .map(({ s }) => s);
}
