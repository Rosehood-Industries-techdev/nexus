// The reading goal: a number of books a year. `goal`: { books, year }, counted from that year on.
import { daysBetween } from '../util.js';

export function readingProgress(books, goal, today) {
  if (!goal?.books) return null;
  const year = Math.max(Number(today.slice(0, 4)), goal.year || 0);
  const from = `${year}-01-01`;
  const done = books.filter(b => b.status === 'finished' && String(b.finishedAt || '').startsWith(`${year}-`)).length;
  const days = daysBetween(from, `${year + 1}-01-01`);
  const passed = Math.max(0, daysBetween(from, today) + 1);
  const left = Math.max(0, goal.books - done);
  const expected = Math.floor((goal.books * Math.min(days, passed)) / days);
  // Days for each book that is left, from today on.
  return { year, done, goal: goal.books, left, started: today >= from, ahead: done - expected, pace: left ? Math.max(1, Math.floor((days - passed + 1) / left)) : null };
}
