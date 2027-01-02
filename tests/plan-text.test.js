import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlan, readPlan, scheduleLines } from '../js/logic/plan-text.js';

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
  assert.deepEqual(readPlan('Tomorrow at 5pm I have gym', now), [{ title: 'Gym', repeat: 'none', due: '2026-10-11', remindAt: '17:00', timed: true }]);
});

test('ordinary tasks and stories are not plans', () => {
  for (const text of ['Buy milk and bread', 'Call Sam tomorrow at 5pm', 'Meet with Anna about the project', 'Dentist on Friday', 'Monday was long. I slept well.']) assert.equal(isPlan(text, now), false, text);
  assert.deepEqual(read('Monday was long. I slept well.', { loose: true }), {});
  assert.deepEqual(read('The sun was out. I need to call mom and pay the rent.', { loose: true }), { '10-10': ['Call mom', 'Pay the rent'] });
});

const list = (text, at = now) => readPlan(text, at, { loose: true }).map(t => `${t.title} ${t.due.slice(5)} ${t.timed ? t.remindAt : '-'}`);

test('every line of a written schedule is a task, whatever it is called', () => {
  assert.deepEqual(list('Run - 12 Oct - 04:40\nJuggling - 12 Oct - 19:00\nShop admin - 12 Oct - 19:10\n\nWalk - 13 Oct - 04:40\nFoot Work - 13 Oct - 19:45'),
    ['Run 10-12 04:40', 'Juggling 10-12 19:00', 'Shop admin 10-12 19:10', 'Walk 10-13 04:40', 'Foot Work 10-13 19:45']);
  for (const line of ['Juggling – 12 October – 19:00', 'Juggling | 12 Oct | 19h00', '| Juggling | 12 Oct | 19:00 |', 'Juggling, 12 Oct, 7pm', '- Juggling - Mon 12 Oct - 19:00 - 19:30', '12 Oct - 19:00 - Juggling',
    '19:00 - Juggling - 12 Oct', 'Juggling 12 Oct 19:00', 'Juggling - 2026-10-12 - 7:00 pm', 'Juggling - 12/10 - 19:00', 'Juggling: Oct 12th, 19:00', '- [ ] Juggling - 12 Oct 2026 - 19:00', '1. Juggling - 12 Oct at 19:00'])
    assert.deepEqual(list(line), ['Juggling 10-12 19:00'], line);
  assert.deepEqual(list('Mon 12 Oct\n04:40 - Run\n19:00 - Juggling\n\n13 Oct:\n05:10 Maths and art'), ['Run 10-12 04:40', 'Juggling 10-12 19:00', 'Maths and art 10-13 05:10']);
  assert.deepEqual(list('Juggling - 12 Oct\nFlute - 13 Oct'), ['Juggling 10-12 -', 'Flute 10-13 -']);
  assert.deepEqual(list('Walk - 12 Oct - 6:00\nWalk - 12 Oct - 18:00'), ['Walk 10-12 06:00', 'Walk 10-12 18:00']);
  // A list that runs into the next year, and one that began in the last.
  assert.deepEqual(readPlan('Flute - 2 Jan - 19:00', new Date(2026, 11, 30, 9)).map(t => t.due), ['2027-01-02']);
  assert.deepEqual(readPlan('Flute - 30 Dec - 19:00', new Date(2027, 0, 2, 9)).map(t => t.due), ['2026-12-30']);
});

test('only a day and a time with a dash are asked about without tapping Find tasks', () => {
  const lines = text => scheduleLines(text, now).map(l => l.title);
  assert.deepEqual(lines('My week\nFlute - 12 Oct - 19:00\n- [ ] Call Sam - 12 Oct - 19:00\nFlute - 12 Oct\nWe met on 12 October at 10:00\nButter - 1/2\nRatio - 10:30\nMonday was long'), ['Flute']);
  assert.deepEqual(list('Butter: 250 g\nPage 12 - 14\nThe score was 3-2\nWe met on 2 October at 10:00.'), []);
});
