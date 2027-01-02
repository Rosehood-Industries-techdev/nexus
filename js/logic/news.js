// What is new in each version, newest first, in words for the people who use Nexus.
// Every release needs an entry here: the build stops without one (scripts/release-notes.js).
import { isNewer } from './updates.js';

export const NEWS = [
  { version: '1.1.27', items: [
    'Safer data: if your phone has no storage left for the app, Nexus no longer opens empty, and your newest changes are kept.',
    'A monthly task on the 31st stays at the end of the month, also after February.',
    'A damaged backup can no longer stop a page from opening.',
    'Nexus open in two browser tabs: what you save in one is no longer lost in the other.',
    'Nexus is faster when you have years of data.',
    'The cursor stays where you put it when you change a word in the middle of a search or a note.',
    'Spending exactly your budget no longer leaves tiny differences.',
    'Your workout history uses the full width of a phone, and the dates under the chart are readable.',
  ] },
  { version: '1.1.26', items: [
    'Lists in your notes work: write lines such as "Run - 4 Jan - 04:40" and Nexus finds every one, whatever the task is called.',
    'When you leave a note with a list like that, Nexus shows the tasks and asks if you want to add them, each with its own time.',
    'Find tasks shows the time of each task, and a time you wrote for today is kept.',
    'Tasks for the same day are in order of their time.',
  ] },
  { version: '1.1.25', items: [
    'Search now finds settings too. Try "backup", "dark mode" or "PIN".',
    'Settings is a short list. Tap a part to open it.',
    'Home is shorter: one notice at a time, and Focus timer, Reading and This month open with a tap.',
    'Tell Nexus understands sets, such as "bench press 3 sets of 10 at 60 kg", and time, such as "studied for two hours".',
    'Say "I called the dentist" and Nexus ticks off that task. "Read 20 pages of" a book moves your page on.',
    'Say "put 500 into my holiday savings" and it counts for your goal with that name.',
    'Grey text is easier to read, and small buttons are easier to tap.',
    'The Journal button at the bottom is now called My day: your tasks, notes, journal, review and check-in.',
  ] },
  { version: '1.1.24', items: [
    'Restoring a backup is safer: Nexus first shows how much is in the file, and refuses one that is damaged and has nothing to restore.',
    'A double tap on Save no longer opens another page by accident.',
  ] },
  { version: '1.1.23', items: [
    'Amounts with a comma work: type 12,50 or 12.50, both are twelve and a half. Before, some phones dropped the comma.',
    'Check amounts you typed with a comma before this update. They may be saved too high.',
    'If Nexus stays open overnight, it now shows the new day in the morning.',
    'The first tap after typing in Settings is no longer lost.',
    'Nexus asks before it closes a form you have filled in, so a tap beside it no longer loses your work.',
    'Tell Nexus understands "spent 45 on taxi and 30 on lunch" and "went to bed at 22:30 and woke up at 6".',
    'The Start buttons on Home open the form straight away, and the tab of the open page is always in sight.',
    'New users start with the currency of their own country. Yours stays as it is.',
    'Numbers look the same on every page, and large text fits better.',
  ] },
  { version: '1.1.22', items: [
    'Nexus is getting ready for the Google Play Store. That version is updated by Google Play and has no internet access at all.',
    'The privacy policy and terms now explain both versions. Nothing changes in how your data is kept.',
  ] },
  { version: '1.1.21', items: [
    'Nexus now has Terms of Use and a Privacy Policy. Please read them in Settings: by using Nexus you agree to the terms.',
    'In short: your data stays on your device, keep your own backups, and Nexus does not give financial or medical advice.',
  ] },
  { version: '1.1.20', items: [
    'Debts, under Wealth: see what is left of a loan or a store card, and when it will be paid off. Payments from your statements can count by themselves.',
    'Compare ways to pay debts off: smallest first or highest interest first, and what a little extra each month does.',
    'Keep track of people who owe you money too.',
    'Find payments: search everything you ever logged by shop, category, amount or date, and see what it adds up to.',
    'Your year in review: every month, where your money went, and how it compares with last year. Under Wealth, Overview, Year.',
    'The What is new card is shorter and easier to read.',
    'Updates keep working if the project on GitHub gets another name.',
  ] },
  { version: '1.1.19', items: [
    'Tell Nexus: tap + on any page and say "I spent 50 on bread and slept seven hours". Nexus makes separate entries, and you check them before they are saved.',
    'It works for money, meals, water, sleep, weight, workouts, habits, your mood, tasks, notes and your journal. You can type it too.',
    'Evening check-in: close your day in about a minute with your mood, habits, tasks and a few words. Unfinished tasks move to tomorrow with one tap.',
    'Water reminders that stay quiet while you keep up. Turn them on under Meals or in Settings.',
    'Photos in your journal: take one or pick it from your gallery. They come back in "On this day" and are part of your backups.',
    'Flashcards from your book notes: Nexus suggests them, and you check each one before it is added.',
    'A whole year of a habit on one screen. Tap the calendar next to a habit.',
    'Recipes, under Meals: add the ingredients once, and Nexus works out one serving. Log it with a tap, or say "I had a bowl of chicken curry".',
    'Workout progress: tap an exercise under Workouts or Records to see its chart, your best and how far you have come.',
    'Health week: sleep, workouts, food, water and weight of a week on one page, next to the week before.',
  ] },
  { version: '1.1.18', items: [
    'Say or write a whole plan in a note, like "Wednesday maths and a workout, Thursday a reading". Nexus splits it into small tasks on the right days.',
    'You see the list first, and can change the words, the day and the reminder time before anything is added.',
    'Find tasks: a new button in every note. A long task you already have can be split too.',
  ] },
  { version: '1.1.17', items: [
    'Voice typing keeps listening while you pause, and starts again by itself if your phone interrupts it.',
    'Fixed: the last words you said could disappear from a note.',
    'The screen stays on while you speak.',
  ] },
  { version: '1.1.16', items: [
    'Voice typing: tap Speak in a note or your journal. Your phone turns it into text itself, so nothing you say goes online.',
    'Tasks in notes: tap "Add a task", or write "Remind me to call Sam at 5pm". It lands in Tasks, with a reminder.',
    'Water: add a glass with one tap on Home or under Meals, and see how close you are to your goal.',
    'Boxing: punches, bag work, pads and sparring, in rounds. Start a round and Nexus times it, then your rest.',
    'Ready-made plans: a directory by workout and sport, from home and gym to boxing, running, soccer and rugby.',
    'Habits: ideas for small, good habits. Tap one to add it.',
    'Nothing on your list today? Nexus suggests a few simple tasks.',
  ] },
  { version: '1.1.14', items: [
    'Workouts: type an exercise or paste a link to one, and Nexus fills in the muscles. An exercise can now train more than one.',
    'Photos of slips are now part of the automatic backups.',
    'Fixed: importing a backup could do nothing after you chose the file.',
    'After an update, Home shows what is new. You can read it again in Settings, under Updates.',
    'From the next update on, you can also see what a new version brings before you install it.',
  ] },
  { version: '1.1.13', items: [
    'Budget warnings: a heads-up before a budget runs out, with what is left per day.',
    'Payday plan: share out your pay between bills, savings goals and daily life.',
    'Month in review: your money for a whole month on one page.',
    'Photos of slips: add a picture of the slip to a payment.',
  ] },
  { version: '1.1.12', items: [
    'A daily journal with moods, a calendar and "On this day".',
    'Habits can have days off, count up to a goal, or be something you want to stop.',
    'Meals per 100 g, a sleep log, and workout plans with a rest timer.',
    'Flashcards that come back when it is time, and a reading goal.',
    'Savings goals, and a weekly review.',
    'Share a bank statement from another app straight to Nexus.',
  ] },
  { version: '1.1.11', items: ['A focus timer widget for your home screen.', 'The Today widget can stay visible with the app lock on.'] },
  { version: '1.1.10', items: ['A home screen widget with today\'s habits and tasks.'] },
  { version: '1.1.9', items: ['Nexus tells you about new versions and can update itself.'] },
  { version: '1.1.8', items: ['Automatic backups on your phone, and a copy in a place you choose.', 'New categories (Family, Cash, Crypto), and your own ones.'] },
  { version: '1.1.7', items: ['The balance matches your bank more closely, and savings are kept apart from income and spending.'] },
  { version: '1.1.6', items: ['Upcoming bills, suggested budgets and money reminders.', 'Moving money between your own accounts no longer counts as income.'] },
  { version: '1.1.5', items: ['Read bank statements (CSV or PDF) and compare them with what you logged.', 'Spending insights: regular payments, biggest shops and bank fees.', 'Tabs at the top, so every page is easy to reach.'] },
  { version: '1.1.4', items: ['Menus stay clear of the phone\'s own navigation buttons.'] },
  { version: '1.1.3', items: ['An app lock with a PIN, fingerprint or face.', 'Reminders to make a backup.'] },
  { version: '1.1.2', items: ['A + button on every page, and shorter forms.', 'Reminders for tasks and habits.'] },
  { version: '1.1.1', items: ['The first version of the Nexus app.'] },
];

/** The entries for versions after `from`, up to and including `to`, newest first. */
export const newsBetween = (from, to, news = NEWS) => news.filter(n => isNewer(n.version, from) && !isNewer(n.version, to));

/**
 * What to show after an update, or [] for nothing. `seen` is the version whose news was read last.
 * Without it, someone who already used Nexus gets the newest entry, and a new user gets none.
 */
export function newsToShow(seen, current, used, news = NEWS) {
  if (!current) return [];
  return seen ? newsBetween(seen, current, news) : used ? newsBetween('0', current, news).slice(0, 1) : [];
}

/** The release notes on GitHub, and back again: a list with "- " in front of each line. Anything else there is left out. */
export const toNotes = entries => entries.flatMap(n => n.items).map(item => `- ${item}`).join('\n');
export const fromNotes = text => String(text || '').split(/\r?\n/).filter(line => line.startsWith('- ')).map(line => line.slice(2).trim().slice(0, 200)).filter(Boolean).slice(0, 12);
