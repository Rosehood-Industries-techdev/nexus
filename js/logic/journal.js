// The daily journal. An entry is a note with a `journalDate`, one per day, so older journal notes are entries too.
import { addDays, addMonths, daysBetween, monthKey, parseKey, sum } from '../util.js';

export const MOODS = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

export const isEntry = note => !!note.journalDate;
export const hasText = entry => !!String(entry?.body || '').trim();
/** Something to look back on: words or a photo. */
export const hasMemory = entry => hasText(entry) || !!entry?.photos?.length;
export const entryFor = (notes, date) => notes.find(n => n.journalDate === date);

/** Changes the entry of a day, making it first if needed. Nothing is made for an empty change. */
export function saveEntry(store, date, patch, options) {
  const entry = entryFor(store.state.notes, date);
  if (entry) return store.update('notes', entry.id, patch, options);
  if (!patch.mood && !hasMemory(patch)) return null;
  return store.add('notes', { title: '', body: '', tags: ['journal'], pinned: false, journalDate: date, ...patch }, options);
}
/** Removes days that were started but hold no mood, text or photo. */
export function dropBlankEntries(store) {
  store.state.notes.filter(n => isEntry(n) && !n.mood && !hasMemory(n) && !String(n.title || '').trim()).forEach(n => store.remove('notes', n.id, { silent: true }));
}

/** Days in a row with an entry. Today not written yet does not break it. */
export function writingStreak(notes, today) {
  const days = new Set(notes.filter(isEntry).map(n => n.journalDate));
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  for (; days.has(day); day = addDays(day, -1)) streak += 1;
  return streak;
}

export function averageMood(notes, from, to) {
  const rated = notes.filter(n => isEntry(n) && n.mood && n.journalDate >= from && n.journalDate <= to);
  return rated.length ? sum(rated, n => n.mood) / rated.length : null;
}

/** What was written on this date one, three and six months ago, and in every earlier year. */
export function onThisDay(notes, date) {
  const day = date.slice(8);
  const found = [];
  for (const months of [1, 3, 6]) {
    const then = `${addMonths(monthKey(date), -months)}-${day}`; // e.g. 31 June does not exist and finds nothing
    const entry = entryFor(notes, then);
    if (hasMemory(entry)) found.push({ entry, ago: months === 1 ? 'A month ago' : `${months} months ago` });
  }
  const year = Number(date.slice(0, 4));
  notes.filter(n => isEntry(n) && hasMemory(n) && n.journalDate.slice(4) === date.slice(4) && n.journalDate < date)
    .sort((a, b) => b.journalDate.localeCompare(a.journalDate))
    .forEach(entry => { const years = year - Number(entry.journalDate.slice(0, 4)); found.push({ entry, ago: years === 1 ? 'A year ago' : `${years} years ago` }); });
  return found;
}

/** The days of a month in weeks from Monday, with nulls before the first. */
export function monthDays(month) {
  const first = `${month}-01`;
  const lead = (parseKey(first).getDay() + 6) % 7;
  const count = daysBetween(first, `${addMonths(month, 1)}-01`);
  return [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => addDays(first, i))];
}

const QUESTIONS = [
  'What made you smile today?', 'What are you grateful for right now?', 'What drained you today, and what gave you energy?', 'What did you learn today?',
  'What would make tomorrow a good day?', 'Who made your day better, and how?', 'What are you putting off, and why?', 'What went better than you expected?',
  'What do you want to remember about today?', 'What was the hardest part of today?', 'What are you proud of this week?', 'What did you do today just for yourself?',
  'If today had a title, what would it be?', 'What is on your mind that you have not said out loud?', 'What would you tell a friend who had your day?', 'What small thing went right today?',
  'What do you need more of at the moment?', 'What can you let go of?', 'When did you feel most like yourself today?', 'What are you looking forward to?',
  'What did your body tell you today?', 'What is one thing you would do differently?', 'What are you worried about, and what part of it is in your hands?', 'Who do you want to thank?',
  'What has changed for you in the last year?', 'What did you spend your best hour on today?', 'What do you want to say no to?', 'What habit is helping you most right now?',
  'What place makes you feel calm?', 'What would you try if you knew it would work out?', 'What was the best thing you ate, saw or heard today?', 'What is one step towards something you want?',
  'What did you find beautiful today?', 'What are you getting better at?', 'What made today different from yesterday?', 'What do you want to feel more often?',
  'Which conversation stayed with you?', 'What does a good ordinary day look like for you?', 'What is something you used to want and now have?', 'What would make this week a success?',
  'What did you worry about that turned out fine?', 'What rule do you want to live by this month?', 'What did someone teach you recently?', 'What are you avoiding thinking about?',
  'What would the you of five years ago think of today?', 'What deserves more of your time?', 'What deserves less of your time?', 'What was a moment of kindness you saw or gave?',
  'What song fits today?', 'What did you finish, however small?', 'Where did your money go this week, and are you happy with it?', 'What is a memory you want to keep?',
  'What gave you hope today?', 'What do you wish people knew about you?', 'What is something good about where you live?', 'What would you like to ask someone?',
  'What are three words for today?', 'What do you want to do before this month ends?', 'What helped you when things were hard?',
];
/** The same question all day, another one the next day. `skip` moves on to the ones after it. */
export const questionFor = (date, skip = 0) => QUESTIONS[(daysBetween('2026-01-01', date) + skip * 7 + QUESTIONS.length * 1000) % QUESTIONS.length];
