import test from 'node:test';
import assert from 'node:assert/strict';
import { blankState, createStore } from '../js/store.js';
import { digits, readSpoken, saveSpoken, spokenCategory } from '../js/logic/spoken.js';

const now = new Date(2026, 11, 26, 14, 10); // a Saturday
const today = '2026-12-26';
const state = {
  ...blankState(),
  habits: [{ id: 'h1', name: 'Meditate', frequency: 'daily', completions: [] }, { id: 'h2', name: 'Read 10 pages', frequency: 'daily', goal: 10, completions: [] }, { id: 'h3', name: 'Smoking', frequency: 'quit', since: '2026-12-01' }],
  foods: [{ id: 'f1', name: 'Rice', per100: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3 } }],
};
const short = e => ({
  expense: () => `expense ${e.amount} ${e.note}`, income: () => `income ${e.amount} ${e.note}`, water: () => `water ${e.ml}`, sleep: () => `sleep ${e.hours}${e.bed ? ` ${e.bed}-${e.up}` : ''}${e.rested ? ` r${e.rested}` : ''}`,
  weight: () => `weight ${e.weight}`, meal: () => `${e.type} ${e.name}${e.calories ? ` ${e.calories}` : ''}`, workout: () => `workout ${e.name} ${e.duration ?? '-'} ${e.notes}`.trim(), habit: () => `habit ${e.id} ${e.amount}`,
  mood: () => `mood ${e.mood}`, task: () => `task ${e.title} ${e.due.slice(5)} ${e.remindAt}`, note: () => `note ${e.body}`, journal: () => `journal ${e.body}`, unknown: () => `? ${e.text}`,
})[e.kind]() + (e.day && e.day !== today ? ` @${e.day.slice(5)}` : '');
const read = text => readSpoken(text, state, now).map(short);

const CASES = {
  'I spent 150 on petrol': ['expense 150 Petrol'],
  'I spent R150 on petrol, drank two glasses of water and slept seven hours': ['expense 150 Petrol', 'water 500', 'sleep 7'],
  'spent 50 on bread and milk and 300 on electricity': ['expense 50 Bread and milk', 'expense 300 Electricity'],
  'I bought bread for 30 rand': ['expense 30 Bread'],
  'Bought 2 loaves of bread for 45,50': ['expense 45.5 2 loaves of bread'],
  'Paid Sam 100 for lunch': ['expense 100 Sam for lunch'],
  'Paid the rent, R5 500': ['expense 5500 Rent'],
  'I paid two hundred and fifty rand for a haircut': ['expense 250 Haircut'],
  'Lunch cost me 85': ['expense 85 Lunch'],
  'Yesterday I spent 40 on parking and 20 on coffee': ['expense 40 Parking @12-25', 'expense 20 Coffee @12-25'],
  'I spent 1,500 on groceries on Monday': ['expense 1500 Groceries @12-21'],
  'I saved 500 rand': ['expense 500 Savings'],
  'I got paid 12000': ['income 12000 '],
  'I got R500 from Mom': ['income 500 Mom'],
  'My salary of 12 000 came in': ['income 12000 Salary'],
  'I drank half a litre of water': ['water 500'],
  'Had a glass of water': ['water 250'],
  'I had some water': ['water 250'],
  'I drank a bottle of water and ate a sandwich': ['water 500', 'lunch Sandwich'],
  'I slept from 10 to 6': ['sleep 8 22:00-06:00'],
  'Last night I slept seven and a half hours and feel great': ['sleep 7.5', 'mood 5'],
  'I slept badly, only 5 hours': ['sleep 5 r2'],
  'I weigh 82.5 kilos': ['weight 82.5'],
  'I had eggs and toast for breakfast and chicken for lunch': ['breakfast Eggs and toast', 'lunch Chicken'],
  'I ate 200 grams of rice for supper': ['dinner Rice 260'],
  'I had pizza with 800 calories': ['lunch Pizza 800'],
  'I meditated': ['habit h1 1'],
  'I went for a 5 km run': ['workout Run - 5 km'],
  'Did boxing for 45 minutes': ['workout Boxing 45'],
  'Went to the gym for an hour and a half': ['workout Gym 90'],
  'I feel tired': ['mood 2'],
  'Today was good': ['mood 4'],
  "I'm feeling not so great": ['mood 2'],
  'Remind me to call Sam tomorrow at 5pm': ['task Call Sam 12-27 17:00'],
  'I need to buy milk tomorrow and I spent 20 on sweets': ['task Buy milk 12-27 09:00', 'expense 20 Sweets'],
  'Call the bank on Monday': ['task Call the bank 12-28 09:00'],
  'Dentist tomorrow at 8:30': ['task Dentist 12-27 08:30'],
  'Pay the rent on Friday': ['task Pay the rent 01-01 09:00'],
  'Dear diary, today was long. I spent time with my family.': ['journal Today was long. I spent time with my family.'],
  "I'm so tired today": ['mood 2'],
  'I paid 100 rand for parking and forgot the milk': ['expense 100 Parking', '? Forgot the milk'],
  'I spent 200 on food and I also got 1000 rand from work': ['expense 200 Food', 'income 1000 Work'],
  'Note: the gate code is with Sam': ['note The gate code is with Sam'],
};
test('spoken sentences become entries', () => {
  for (const [text, want] of Object.entries(CASES)) assert.deepEqual(read(text), want, text);
});

test('what is not clear is never guessed', () => {
  for (const text of ['I had a long day', 'We ran out of milk', 'I walked to the shop', "I didn't go to the gym", 'I spent two hours on maths', 'I owe Sam R50', 'I feel like pizza', 'I got two new shirts', 'I was smoking', 'I am good at this', 'I made 3 new friends', 'The weather is lovely', 'I never drank 2 glasses of water']) {
    assert.deepEqual(readSpoken(text, state, now).map(e => e.kind), ['unknown'], `${text}: ${read(text)}`);
  }
  assert.deepEqual(read('Okay so um.'), []);
  assert.deepEqual(read(''), []);
});

test('number words', () => {
  assert.equal(digits('two hundred and fifty'), '250');
  assert.equal(digits('a thousand two hundred'), '1200');
  assert.equal(digits('thirty-five'), '35');
  assert.equal(digits('seven and a half hours'), '7.5 hours');
});

test('categories come from the user first, then from the words', () => {
  const own = { ...state, money: { ...state.money, categories: { expense: ['Dog'], income: [] } }, transactions: [{ type: 'expense', note: 'Sweets', category: 'Family', date: today }] };
  const of = note => spokenCategory(own, { kind: 'expense', amount: 10, note });
  assert.deepEqual(['Dog food', 'Sweets', 'Petrol', 'Bread and milk', 'Something'].map(of), ['Dog', 'Family', 'Transport', 'Groceries', 'Other']);
  assert.equal(spokenCategory(own, { kind: 'expense', amount: 10, note: 'Savings', saved: true }), 'Savings');
});

test('saving puts everything in its place, and undo takes it back out', () => {
  const store = createStore();
  store.add('habits', { name: 'Meditate', frequency: 'daily', completions: [] });
  store.add('waters', { date: today, drinks: [250] });
  store.add('notes', { title: '', body: 'Earlier', tags: ['journal'], journalDate: today });
  const before = JSON.stringify(store.state);
  const entries = readSpoken('I spent 150 on petrol, drank 2 glasses of water, slept 7 hours, weigh 80, had eggs for breakfast, meditated, went for a 30 minute run and feel good. Remind me to call Sam. Journal: a fine day.', store.state, now)
    .map(e => ({ ...e, category: e.kind === 'expense' ? 'Transport' : undefined }));
  assert.deepEqual(entries.map(e => e.kind), ['expense', 'water', 'sleep', 'weight', 'meal', 'habit', 'workout', 'mood', 'task', 'journal']);
  const undo = saveSpoken(store, entries);
  const s = store.state;
  assert.deepEqual([s.transactions.length, s.sleeps.length, s.weights.length, s.meals.length, s.workouts.length, s.tasks.length], [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(s.waters[0].drinks, [250, 500]);
  assert.deepEqual(s.habits[0].completions, [today]);
  assert.equal(s.notes[0].body, 'Earlier\n\nA fine day.');
  assert.equal(s.notes[0].mood, 4);
  undo();
  assert.equal(JSON.stringify(store.state), before);
});
