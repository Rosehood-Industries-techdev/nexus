// Ideas for someone who does not know where to start: small habits and simple tasks.
import { dateKey, daysBetween, todayKey } from '../util.js';
import { completionRate, isQuit, isRest } from './habits.js';

const daily = (name, tip, category, color) => ({ name, tip, category, color, frequency: 'daily', target: 1 });
const weekly = (name, tip, category, color, target) => ({ name, tip, category, color, frequency: 'weekly', target });
const quit = (name, tip, category, color) => ({ name, tip, category, color, frequency: 'quit', target: 1 });

export const HABIT_IDEAS = [
  { group: 'Tiny: a minute or two', items: [
    daily('Make my bed', 'Right after you get up. One thing done already.', 'Home', 'violet'),
    daily('Drink a glass of water when I wake up', 'Put the glass next to your bed tonight.', 'Health', 'cyan'),
    daily('Take three slow breaths', 'While the kettle boils.', 'Mind', 'blue'),
    daily('Write down one good thing', 'One line is enough.', 'Mind', 'amber'),
    daily('Put out my clothes for tomorrow', 'Makes the morning easier.', 'Home', 'rose'),
  ] },
  { group: 'Body', items: [
    daily('Walk for 10 minutes', 'Hard day? Just to the corner and back counts.', 'Health', 'emerald'),
    daily('Stretch for 5 minutes', 'Before your shower.', 'Health', 'cyan'),
    daily('Eat a fruit or vegetable', 'With a meal you already have.', 'Health', 'emerald'),
    weekly('Exercise', 'Start with two days. More can come later.', 'Health', 'amber', 2),
  ] },
  { group: 'Mind', items: [
    daily('Read 2 pages', 'Two pages is easy to start. You may read on.', 'Mind', 'violet'),
    daily('Learn something new for 5 minutes', 'A language, a skill, a short video.', 'Mind', 'blue'),
    daily('No phone for 10 minutes after waking', 'Charge it away from your bed.', 'Mind', 'rose'),
  ] },
  { group: 'Rest', items: [
    daily('Phone away 30 minutes before bed', 'Set an alarm as a sign.', 'Sleep', 'blue'),
    daily('Go to bed on time', 'Pick a time you can keep on most days.', 'Sleep', 'violet'),
  ] },
  { group: 'Home, money and people', items: [
    daily('Tidy up for 5 minutes', 'Set a timer and stop when it rings.', 'Home', 'emerald'),
    daily('Write down what I spent', 'In Nexus, with the + button.', 'Money', 'amber'),
    weekly('Message someone I care about', 'A short hello is enough.', 'People', 'rose', 2),
  ] },
  { group: 'To leave behind', items: [
    quit('No sugary drinks', 'Nexus counts the days you are free of it.', 'Health', 'cyan'),
    quit('No takeaways', 'Good for your body and your money.', 'Money', 'amber'),
    quit('No snooze button', 'Put your alarm across the room.', 'Sleep', 'violet'),
  ] },
];

export const TASK_IDEAS = [
  { group: 'Two minutes', items: ['Drink a glass of water', 'Open a window for fresh air', 'Take out the rubbish', 'Clear one table or shelf', 'Delete 10 photos you do not need', 'Wipe your phone screen clean'] },
  { group: 'Around the house', items: ['Wash the dishes', 'Put on a load of washing', 'Tidy one drawer', 'Change your bed sheets', 'Clean the bathroom mirror and basin', 'Throw out old food in the fridge'] },
  { group: 'For you', items: ['Go for a 10-minute walk', 'Take a proper shower and put on fresh clothes', 'Listen to an album you love', 'Cook something simple', 'Sit outside for 10 minutes', 'Write down what is on your mind'] },
  { group: 'With others', items: ['Message a friend you have not spoken to in a while', 'Call someone in your family', 'Thank someone for something', 'Offer to help someone at home'] },
  { group: 'Get ahead', items: ['Write tomorrow’s to-do list', 'Plan three meals for this week', 'Unsubscribe from five emails you never read', 'Check when your next bill is due', 'Update your CV with one line', 'Pick one thing you want to learn'] },
];

const key = text => String(text || '').trim().toLowerCase();
const dayNumber = day => Math.abs(daysBetween('2024-01-01', day));

/** Three simple tasks for today, each of another kind. `turn` shows the next ones. Leaves out what is open or was done this week. */
export function tasksForNow(tasks, today = todayKey(), turn = 0) {
  const taken = new Set(tasks.filter(t => t.status !== 'done' || (t.completedAt && daysBetween(dateKey(new Date(t.completedAt)), today) < 7)).map(t => key(t.title)));
  const step = dayNumber(today) + turn;
  return TASK_IDEAS.map((_, i) => TASK_IDEAS[(i + step) % TASK_IDEAS.length]).flatMap(({ items }) => {
    const free = items.filter(title => !taken.has(key(title)));
    return free.length ? [free[step % free.length]] : [];
  }).slice(0, 3);
}

export const hasNamed = (list, name) => list.some(x => key(x.name ?? x.title) === key(name));
/** A habit made from an idea. */
export const habitFrom = ({ tip, ...idea }, today = todayKey()) => ({ ...idea, ...(isQuit(idea) && { since: today }), completions: [] });

/** A habit that has not worked out lately, to suggest making it smaller. Never a new one, or one already mentioned this month. */
export function hardHabit(habits, today = todayKey()) {
  return habits.find(h => !isQuit(h) && !isRest(h, today) && h.createdAt && daysBetween(dateKey(new Date(h.createdAt)), today) >= 14
    && !(h.hintedAt && daysBetween(h.hintedAt, today) < 30) && completionRate(h, 14, today) < 35) || null;
}
