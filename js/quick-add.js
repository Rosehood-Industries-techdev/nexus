// The + button on every page: pick what to log and its form opens on the spot, without leaving the page.
import { html, icon, openDialog, toast } from './ui.js';
import { addTask } from './pages/tasks.js';
import { addMoney } from './pages/wealth.js';
import { addMeal, logWater } from './pages/meals.js';
import { addWorkout } from './pages/workouts.js';
import { logWeight } from './pages/body.js';
import { logSleep } from './pages/sleep.js';
import { addHabit } from './pages/habits.js';
import { addBook } from './pages/books.js';
import { addCard } from './pages/cards.js';
import { newNote, voiceNote } from './pages/notes.js';
import { go } from './app.js';
import { openSay } from './pages/say.js';
import { canSpeak } from './voice.js';

const CHOICES = {
  task: { label: 'Task', icon: 'check', run: addTask },
  expense: { label: 'Expense', icon: 'wallet', run: () => addMoney('expense') },
  income: { label: 'Income', icon: 'down', run: () => addMoney('income') },
  meal: { label: 'Meal', icon: 'meal', run: addMeal },
  water: { label: 'Water', icon: 'drop', run: () => logWater() },
  workout: { label: 'Workout', icon: 'dumbbell', run: addWorkout },
  weight: { label: 'Weight', icon: 'body', run: () => logWeight() },
  sleep: { label: 'Sleep', icon: 'moon', run: () => logSleep() },
  note: { label: 'Note', icon: 'note', run: () => { go('notes'); setTimeout(newNote, 50); } },
  ...(canSpeak && { voice: { label: 'Voice note', icon: 'mic', run: () => { go('notes'); setTimeout(voiceNote, 50); } } }),
  journal: { label: 'Journal', icon: 'calendar', run: () => { go('journal'); setTimeout(() => document.getElementById('journal-body')?.focus(), 50); } },
  habit: { label: 'Habit', icon: 'flame', run: addHabit },
  book: { label: 'Book', icon: 'book', run: addBook },
  card: { label: 'Flashcard', icon: 'cards', run: addCard },
};

async function openQuickAdd() {
  let choice = null;
  await openDialog({
    title: 'What would you like to add?',
    body: html`<button type="button" class="quick-say" data-close data-choice="say">${icon(canSpeak ? 'mic' : 'edit')}<span><strong>${canSpeak ? 'Say it' : 'Type it in one go'}</strong><small class="muted">“I spent 50 on bread and slept 7 hours”</small></span></button>
      <div class="quick-grid">${Object.entries(CHOICES).map(([key, c]) => html`<button type="button" class="quick-choice" data-close data-choice="${key}">${icon(c.icon)}<span>${c.label}</span></button>`)}</div>`,
    onOpen: dialog => dialog.addEventListener('click', event => { choice = event.target.closest('[data-choice]')?.dataset.choice || null; }, true),
  });
  if (!choice) return;
  // The page behind may not show the new item, so say that it was saved.
  if (choice === 'say') { openSay(); return; }
  if ((await CHOICES[choice].run()) === 'saved') toast(`${CHOICES[choice].label} added.`);
}

export function setupQuickAdd() {
  document.getElementById('fab').addEventListener('click', openQuickAdd);
}
