// Leveling turns what you have recorded into experience points (XP).
// XP is always worked out from your data, so editing or deleting an item keeps levels honest.
import { sum, monthKey, todayKey } from '../util.js';
import { goalProgress } from './goals.js';
import { currentStreak, bestStreak } from './habits.js';
import { workoutSets } from './fitness.js';
import { monthTotals } from './money.js';

export const AREAS = {
  mind: { label: 'Mind', hint: 'Books, skills, languages, flashcards, certificates and study time' },
  journal: { label: 'Journal', hint: 'Journal, notes, finished tasks and habit check-ins' },
  health: { label: 'Health', hint: 'Workouts, meals, water, sleep, weigh-ins and records' },
  wealth: { label: 'Wealth', hint: 'Tracking money, budgets, savings goals and positive months' },
};

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const n = v => Number(v) || 0;
const focusMinutes = (sessions, kinds) => sum(sessions.filter(s => kinds.includes(s.activity)), s => s.minutes);

/** XP per area plus an itemised list of where it came from. */
export function computeXP(state) {
  const sources = [];
  const add = (area, label, xp) => { if (xp > 0) sources.push({ area, label, xp: Math.round(xp) }); };

  const finished = state.books.filter(b => b.status === 'finished');
  add('mind', `${finished.length} books finished`, finished.length * 100);
  add('mind', 'Pages read', sum(state.books, b => (b.status === 'finished' ? n(b.pages) : n(b.pagesRead))) / 10);
  add('mind', 'Skill levels and practice', sum(state.skills, s => n(s.level) * 40 + n(s.hours) * 2));
  add('mind', 'Language progress', sum(state.languages, l => (CEFR.indexOf(l.level) + 1) * 60 + n(l.minutes) / 30));
  add('mind', `${state.certificates.length} certificates`, state.certificates.length * 120);
  add('mind', 'Study and reading time', focusMinutes(state.sessions, ['study', 'reading']) / 5);

  add('mind', 'Flashcards gone through', sum(state.cards, c => c.reviews));

  const entries = state.notes.filter(n => n.journalDate);
  add('journal', `${state.notes.length - entries.length} notes`, (state.notes.length - entries.length) * 10);
  add('journal', 'Journal and moods', sum(entries, e => (String(e.body || '').trim() ? 10 : 0) + (e.mood ? 2 : 0)));
  const done = state.tasks.filter(t => t.status === 'done');
  add('journal', `${done.length} tasks finished`, done.length * 15);
  add('journal', 'Habit check-ins', sum(state.habits, h => (h.completions || []).length) * 8);

  add('health', `${state.workouts.length} workouts`, sum(state.workouts, w => 30 + workoutSets(w)));
  add('health', 'Meals logged', state.meals.length * 3);
  add('health', 'Nights logged', state.sleeps.length * 3);
  add('health', 'Water logged', state.waters.length * 2);
  add('health', 'Weigh-ins', state.weights.length * 5);
  add('health', 'Personal records', state.records.length * 20);
  add('health', 'Workout timer', focusMinutes(state.sessions, ['workout']) / 5);

  add('wealth', 'Transactions tracked', state.transactions.filter(t => !t.imported).length * 3); // imported ones took no logging
  add('wealth', 'Budgets set', state.budgets.length * 15);
  const reached = state.goals.filter(g => goalProgress(g, state.goals, state.transactions, todayKey()).done).length;
  add('wealth', `${reached} savings goals reached`, reached * 100);
  const months = [...new Set(state.transactions.map(t => monthKey(t.date)))].filter(m => m < monthKey());
  const positive = months.filter(m => monthTotals(state.transactions, m).net > 0).length;
  add('wealth', `${positive} months in the green`, positive * 50);

  const areas = Object.fromEntries(Object.keys(AREAS).map(a => [a, sum(sources.filter(s => s.area === a), s => s.xp)]));
  return { total: sum(Object.values(areas)), areas, sources: sources.sort((a, b) => b.xp - a.xp) };
}

/** XP needed to go from `level` to the next one. Each level asks a little more. */
export const xpForNext = level => 100 + (level - 1) * 75;

export function levelInfo(xp) {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  while (remaining >= xpForNext(level)) {
    remaining -= xpForNext(level);
    level += 1;
  }
  const needed = xpForNext(level);
  return { level, current: remaining, needed, progress: Math.round((remaining / needed) * 100) };
}

export const TITLES = ['Newcomer', 'Explorer', 'Apprentice', 'Builder', 'Achiever', 'Specialist', 'Expert', 'Master', 'Sage', 'Legend'];
export const levelTitle = level => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 3))];

/** Badges you unlock along the way. Each reports progress toward its goal. */
export const ACHIEVEMENTS = [
  { id: 'first-book', area: 'mind', name: 'First chapter', desc: 'Finish your first book', goal: 1, value: s => s.books.filter(b => b.status === 'finished').length },
  { id: 'bookworm', area: 'mind', name: 'Bookworm', desc: 'Finish 10 books', goal: 10, value: s => s.books.filter(b => b.status === 'finished').length },
  { id: 'polyglot', area: 'mind', name: 'Polyglot', desc: 'Learn 3 languages', goal: 3, value: s => s.languages.length },
  { id: 'memory', area: 'mind', name: 'Good memory', desc: 'Know 50 flashcards well', goal: 50, value: s => s.cards.filter(c => c.interval >= 21).length },
  { id: 'certified', area: 'mind', name: 'Certified', desc: 'Earn a certificate', goal: 1, value: s => s.certificates.length },
  { id: 'deep-focus', area: 'mind', name: 'Deep focus', desc: 'Track 10 hours with the focus timer', goal: 600, value: s => sum(s.sessions, x => x.minutes) },
  { id: 'writer', area: 'journal', name: 'Writer', desc: 'Write 25 notes', goal: 25, value: s => s.notes.length },
  { id: 'diarist', area: 'journal', name: 'Dear diary', desc: 'Write in your journal on 30 days', goal: 30, value: s => s.notes.filter(n => n.journalDate && String(n.body || '').trim()).length },
  { id: 'closer', area: 'journal', name: 'Closer', desc: 'Finish 50 tasks', goal: 50, value: s => s.tasks.filter(t => t.status === 'done').length },
  { id: 'week-streak', area: 'journal', name: 'On a roll', desc: 'Keep any daily habit going 7 days', goal: 7, value: s => Math.max(0, ...s.habits.map(h => Math.max(currentStreak(h), bestStreak(h)))) },
  { id: 'month-streak', area: 'journal', name: 'Unstoppable', desc: 'Keep any daily habit going 30 days', goal: 30, value: s => Math.max(0, ...s.habits.map(h => Math.max(currentStreak(h), bestStreak(h)))) },
  { id: 'first-workout', area: 'health', name: 'Warmed up', desc: 'Log your first workout', goal: 1, value: s => s.workouts.length },
  { id: 'iron', area: 'health', name: 'Iron habit', desc: 'Log 25 workouts', goal: 25, value: s => s.workouts.length },
  { id: 'fuel', area: 'health', name: 'Fuel tracker', desc: 'Log 50 meals', goal: 50, value: s => s.meals.length },
  { id: 'rested', area: 'health', name: 'Well rested', desc: 'Log 30 nights of sleep', goal: 30, value: s => s.sleeps.length },
  { id: 'saver', area: 'wealth', name: 'Goal getter', desc: 'Reach a savings goal', goal: 1, value: s => s.goals.filter(g => goalProgress(g, s.goals, s.transactions, todayKey()).done).length },
  { id: 'budgeter', area: 'wealth', name: 'Budgeter', desc: 'Set 3 budgets', goal: 3, value: s => s.budgets.length },
  { id: 'ledger', area: 'wealth', name: 'Ledger', desc: 'Track 100 transactions', goal: 100, value: s => s.transactions.filter(t => !t.imported).length },
];

export function achievementStatus(state) {
  return ACHIEVEMENTS.map(a => {
    const value = Math.min(a.goal, Math.max(0, a.value(state)));
    return { ...a, value, unlocked: value >= a.goal, progress: Math.round((value / a.goal) * 100) };
  });
}
