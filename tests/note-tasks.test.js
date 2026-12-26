import test from 'node:test';
import assert from 'node:assert/strict';
import { compareNote, oldLinks, readWhen, soonAfter, taskFrom, taskLines, tickLines } from '../js/logic/note-tasks.js';

const now = new Date(2026, 11, 26, 10, 10); // a Saturday
const when = (text, at = now) => { const { title, day, time } = readWhen(text, at); return [title, day, time]; };

test('the day and time are read from a line', () => {
  const cases = [
    ['call Sam tomorrow at 5pm', 'Call Sam', '2026-12-27', '17:00'],
    ['Call Sam at 5 p.m. tomorrow.', 'Call Sam', '2026-12-27', '17:00'],
    ['Call the dentist on Monday', 'Call the dentist', '2026-12-28', null],
    ['Dentist Monday at 8:30', 'Dentist', '2026-12-28', '08:30'],
    ['Fetch the kids at 14h30', 'Fetch the kids', '2026-12-26', '14:30'],
    ['Gym at 7', 'Gym', '2026-12-26', '19:00'],
    ['Gym tomorrow at 7', 'Gym', '2026-12-27', '07:00'],
    ['Gym at 7 tomorrow evening', 'Gym', '2026-12-27', '19:00'],
    ['Lunch at noon', 'Lunch', '2026-12-26', '12:00'],
    ['Stretch at 9am', 'Stretch', '2026-12-27', '09:00'],
    ['Turn off the oven in 20 minutes', 'Turn off the oven', '2026-12-26', '10:30'],
    ['Pay rent on 1 January', 'Pay rent', '2027-01-01', null],
    ['Party on 30/12 at 18:00', 'Party', '2026-12-30', '18:00'],
    ['Book flights by Dec 31st', 'Book flights', '2026-12-31', null],
    ['Wash up tonight', 'Wash up', '2026-12-26', '20:00'],
    ['Collect the parcel at 5 Main Road', 'Collect the parcel at 5 Main Road', null, null],
    ['Buy 2 l milk and 6 eggs', 'Buy 2 l milk and 6 eggs', null, null],
    ['Pay R10.50 for parking', 'Pay R10.50 for parking', null, null],
    ['May need new shoes', 'May need new shoes', null, null],
    ['Prepare Monday notes', 'Prepare Monday notes', null, null],
    ['Tomorrow', 'Tomorrow', '2026-12-27', null],
  ];
  for (const [text, ...expected] of cases) assert.deepEqual(when(text), expected, text);
  assert.equal(readWhen('Take vitamins every day at 8am', now).repeat, 'daily');
  assert.equal(readWhen('Bins out every Tuesday', now).repeat, 'weekly');
});

test('without a time the reminder comes one to two hours later', () => {
  for (let m = 0; m < 24 * 60; m += 7) {
    const at = new Date(2026, 11, 26, 0, m);
    const { day, time } = soonAfter(at);
    const [y, mo, d] = day.split('-').map(Number), [h, min] = time.split(':').map(Number);
    const wait = (new Date(y, mo - 1, d, h, min) - at) / 60000;
    if (h === 7 && at.getHours() !== 6) assert.ok(wait > 60);
    else assert.ok(wait >= 60 && wait <= 120, `${at} ${time}`);
    assert.ok(h >= 6);
  }
  assert.deepEqual(taskFrom('Buy milk', now), { title: 'Buy milk', due: '2026-12-26', remindAt: '11:30', repeat: 'none' });
  assert.equal(taskFrom('Buy milk tomorrow', now).remindAt, '09:00');
});

test('only lines meant as tasks count', () => {
  const body = 'Monday was long.\n- milk\n- [ ] Call Sam\n- [x] Pay rent\n[ ] Wash car\nTask: Buy bread\nI slept well. Remind me to book the car at 3pm. It was fine.\nRemind me tomorrow to phone gran\nRemind me how to bake\nRemember to rest\nThis task is hard';
  assert.deepEqual(taskLines(body).map(l => l.line + (l.done ? '*' : '')), ['Call Sam', 'Pay rent*', 'Wash car', 'Buy bread', 'book the car at 3pm.', 'phone gran tomorrow', 'rest']);
});

test('a note and its tasks stay linked', () => {
  const first = compareNote([], '- [ ] Buy milk\n- [ ] Call Sam', now);
  assert.equal(first.add.length, 2);
  first.links.forEach((l, i) => { l.id = `t${i}`; });
  const none = compareNote(first.links, '- [ ] Call Sam\n- [ ] Buy milk', now);
  assert.deepEqual([none.add, none.change, none.finish], [[], [], []]);
  const edited = compareNote(first.links, '- [x] Buy milk\n- [ ] Call Sam at 5pm\n- [ ] Buy bread', now);
  assert.deepEqual(edited.change, [{ id: 't1', patch: { title: 'Call Sam', due: '2026-12-26', remindAt: '17:00' } }]);
  assert.deepEqual(edited.finish, ['t0']);
  assert.deepEqual(edited.add.map(a => a.task.title), ['Buy bread']);
  assert.equal(compareNote(first.links, '', now).links.length, 0);
});

test('a list from before is left alone, only new lines are added', () => {
  const links = oldLinks('- [ ] Milk\n- [ ] Eggs');
  assert.deepEqual(compareNote(links, '- [ ] Milk\n- [ ] Eggs\n- [ ] Phone gran', now).add.map(a => a.task.title), ['Phone gran']);
});

test('a task finished in the list is ticked in the note', () => {
  const links = [{ line: 'Milk', done: false, id: 'a' }, { line: 'Eggs', done: false, id: 'gone' }];
  const { body, links: next } = tickLines('Shop\n- [ ] Milk\n- [ ] Eggs', links, [{ id: 'a', status: 'done' }]);
  assert.equal(body, 'Shop\n- [x] Milk\n- [ ] Eggs');
  assert.deepEqual(next.map(l => l.done), [true, false]);
  assert.deepEqual(compareNote(next, body, now).finish, []);
});
