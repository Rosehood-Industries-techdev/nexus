import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlan, readPlan } from '../js/logic/plan-text.js';

const now = new Date(2026, 9, 10, 8, 0); // a Saturday
const read = (text, options) => {
  const days = {};
  for (const t of readPlan(text, now, options)) (days[t.due.slice(5)] ||= []).push(t.title);
  return days;
};

test('a spoken plan becomes small tasks on their own days', () => {
  // With the odd full stops and capitals that speech recognition gives.
  const said = "Okay, so the 5th week of October Or not the 5th week the week after 5th I forgot a few things. So Thursday I have history Studies Rowing exercise and a reading of 12 pages. Then Friday. I've a history studies and balance exercise. Along with another six page reading On Saturday. It's I have history studies as well as footwork. And then Sunday, Um, I have an art project ex-Balance exercise Next week Monday, I have art project with rowing exercise and that would be the end of it 2027 comes later";
  assert.deepEqual(read(said), {
    '10-08': ['History studies', 'Rowing exercise', 'Reading of 12 pages'],
    '10-09': ['History studies', 'Balance exercise', 'Six page reading'],
    '10-10': ['History studies', 'Footwork'],
    '10-11': ['Art project', 'Balance exercise'],
    '10-12': ['Art project', 'Rowing exercise'],
  });
  assert.ok(isPlan(said, now));
});

test('written plans work in the usual ways', () => {
  assert.deepEqual(read('Call Sam on Monday and buy milk on Tuesday'), { '10-12': ['Call Sam'], '10-13': ['Buy milk'] });
  assert.deepEqual(read('Monday:\n- maths homework\n- buy bread, milk and eggs\nTuesday\n- gym'), { '10-12': ['Maths homework', 'Buy bread, milk and eggs'], '10-13': ['Gym'] });
  assert.deepEqual(read('Buy stamps on Monday and post the letter'), { '10-12': ['Buy stamps', 'Post the letter'] });
  assert.deepEqual(read('On 5 January start the course'), { '01-05': ['Start the course'] });
  assert.deepEqual(readPlan('Tomorrow at 5pm I have gym', now), [{ title: 'Gym', repeat: 'none', due: '2026-10-11', remindAt: '17:00' }]);
});

test('ordinary tasks and stories are not plans', () => {
  for (const text of ['Buy milk and bread', 'Call Sam tomorrow at 5pm', 'Meet with Anna about the project', 'Dentist on Friday', 'Monday was long. I slept well.']) assert.equal(isPlan(text, now), false, text);
  assert.deepEqual(read('Monday was long. I slept well.', { loose: true }), {});
  assert.deepEqual(read('The sun was out. I need to call mom and pay the rent.', { loose: true }), { '10-10': ['Call mom', 'Pay the rent'] });
});
