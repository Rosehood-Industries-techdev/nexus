import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertSpoken } from '../js/logic/voice.js';

test('spoken words fit into the text around them', () => {
  const add = (text, said, at) => insertSpoken(text, said, at).text;
  assert.equal(add('', 'today was good'), 'Today was good');
  assert.equal(add('Today was good', 'and long'), 'Today was good and long');
  assert.equal(add('Today was good.', 'then I slept'), 'Today was good. Then I slept');
  assert.equal(add('- ', 'milk'), '- Milk');
  assert.equal(add('Buy bread', 'new line buy milk new paragraph done'), 'Buy bread\nBuy milk\n\nDone');
  assert.equal(add('Buy milk.', 'New line! Call Sam.'), 'Buy milk.\nCall Sam.');
  assert.equal(add('', 'Done for today. New paragraph. Tomorrow'), 'Done for today.\n\nTomorrow');
  assert.equal(add('', 'they sell a new line of shoes'), 'They sell a new line of shoes');
  assert.equal(add('One three', 'two', 4), 'One two three');
  assert.equal(add('One', ', two'), 'One, two');
  assert.equal(add('Same', '  '), 'Same');
  const first = insertSpoken('A B', 'x', 1);
  assert.equal(insertSpoken(first.text, 'y', first.at).text, 'A x y B', 'the next words come after the last');
});
