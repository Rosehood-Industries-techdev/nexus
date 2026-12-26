import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/store.js';
import { suggestCards } from '../js/logic/book-cards.js';
import { habitYear, habitYears } from '../js/logic/habit-year.js';
import { dropBlankEntries, entryFor, onThisDay, saveEntry } from '../js/logic/journal.js';
import { GRACE_DAYS, photoHolders, sortUnused, usedPhotos } from '../js/logic/photos.js';

const today = '2026-12-26';

test('journal photos: a day with only a photo is kept, and its photo is never tidied away', () => {
  const store = createStore();
  saveEntry(store, today, { photos: ['aaaaaa'] });
  saveEntry(store, '2025-12-26', { photos: ['bbbbbb'] });
  saveEntry(store, '2026-12-24', { mood: 3 });
  saveEntry(store, '2026-12-24', { mood: null });
  dropBlankEntries(store);
  assert.deepEqual(store.state.notes.map(n => n.journalDate), ['2025-12-26', today]);
  store.add('transactions', { photos: ['cccccc'] });
  const holders = photoHolders(store.state);
  assert.deepEqual([...usedPhotos(holders)].sort(), ['aaaaaa', 'bbbbbb', 'cccccc']);
  const late = Date.now() + (GRACE_DAYS + 1) * 86400000;
  assert.deepEqual(sortUnused(['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd'], holders, { aaaaaa: 1, dddddd: 1 }, late).remove, ['dddddd']);
  assert.equal(onThisDay(store.state.notes, today)[0].entry, entryFor(store.state.notes, '2025-12-26'));
  assert.deepEqual(photoHolders({}), []);
});

test('book notes become cards', () => {
  const of = text => suggestCards(text).map(c => [c.front, c.back, c.sure]);
  assert.deepEqual(of('# Chapter 1\n- Deep work: focus without distraction\nshallow work = easy tasks'), [['Deep work', 'Focus without distraction', true], ['Shallow work', 'Easy tasks', true]]);
  assert.deepEqual(of('Why plan the day? Because time slips away.'), [['Why plan the day?', 'Because time slips away.', true]]);
  assert.deepEqual(of('Attention residue is the part of your mind stuck on the last task.'), [['What is Attention residue?', 'The part of your mind stuck on the last task', true]]);
  assert.deepEqual(of('Kaizen means small steps every day.'), [['What does kaizen mean?', 'Small steps every day', true]]);
  assert.deepEqual(of('Most people can focus for 4 hours a day.'), [['Most people can focus for ____ hours a day.', '4', true]]);
  assert.deepEqual(of('The idea comes from Cal Newport and others.'), [['The idea comes from ____ and others.', 'Cal Newport', true]]);
  assert.deepEqual(of('Small habits compound over time.'), [['Small habits ____ over time.', 'compound', false]]);
  assert.deepEqual(of('It is a good book.\nGreat!\n\n12'), [], 'too little to ask about');
  assert.deepEqual(suggestCards('Deep work: focus', [{ front: 'deep work' }]), []);
  assert.deepEqual(suggestCards(undefined), []);
});

test('a year of a habit', () => {
  const habit = { createdAt: '2026-12-01T08:00:00', frequency: 'daily', completions: ['2026-12-01', '2026-12-02', '2026-12-04'], rests: ['2026-12-03'] };
  const y = habitYear([habit], 2026, today);
  assert.equal(y.months.length, 12);
  assert.deepEqual([y.done, y.of, y.run, y.share], [3, 24, 3, 13], 'the day off does not count, nor does a today that is not over');
  const december = y.months[11].days;
  assert.equal(december[0], null, 'December 2026 starts on a Tuesday');
  assert.deepEqual([1, 3, 5, 31].map(i => december[i].mark), [4, 'off', 0, 'none']);
  assert.equal(y.months[10].of, 0);
  const counted = habitYear([{ ...habit, goal: 8, completions: [], counts: { '2026-12-01': 4 } }], 2026, today);
  assert.equal(counted.months[11].days[1].mark, 2);
  const quit = habitYear([{ frequency: 'quit', since: '2026-12-20', slips: ['2026-12-22'] }], 2026, today);
  assert.deepEqual([quit.done, quit.of], [6, 7]);
  const both = habitYear([habit, { createdAt: '2026-12-02T08:00:00', frequency: 'daily', completions: [] }], 2026, today);
  assert.deepEqual([1, 2, 5].map(i => both.months[11].days[i].mark), [4, 2, 0]);
  assert.deepEqual(habitYears([{ completions: ['2024-05-01'] }], today), [2024, 2025, 2026]);
  assert.deepEqual(habitYears([{}], today), [2026]);
});
