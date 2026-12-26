// Example data so people can explore Nexus before entering their own. Dates are relative to today.
import { uid, todayKey, addDays, monthKey, addMonths, weekStart } from './util.js';
import { blankState } from './store.js';

/** Small seeded random generator so the example data looks the same every time. */
function random(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function sampleData(today = todayKey()) {
  const rnd = random();
  const day = n => addDays(today, n);
  const stamp = n => new Date(`${day(n)}T09:00:00`).toISOString();
  const s = blankState();
  const id = () => uid() + Math.floor(rnd() * 1e6).toString(36);

  s.books = [
    { title: 'Deep Work', author: 'Cal Newport', genre: 'Productivity', status: 'reading', pages: 296, pagesRead: 182, rating: 0, startedAt: day(-12) },
    { title: 'Atomic Habits', author: 'James Clear', genre: 'Self-improvement', status: 'finished', pages: 320, pagesRead: 320, rating: 5, finishedAt: day(-30) },
    { title: 'The Psychology of Money', author: 'Morgan Housel', genre: 'Finance', status: 'finished', pages: 256, pagesRead: 256, rating: 4, finishedAt: day(-75) },
    { title: 'Thinking, Fast and Slow', author: 'Daniel Kahneman', genre: 'Psychology', status: 'want', pages: 499, pagesRead: 0, rating: 0 },
  ];
  s.skills = [
    { name: 'JavaScript', category: 'Programming', level: 3, target: 5, hours: 140 },
    { name: 'Public speaking', category: 'Communication', level: 2, target: 4, hours: 18 },
    { name: 'Guitar', category: 'Music', level: 2, target: 3, hours: 46 },
  ];
  s.languages = [
    { name: 'Spanish', level: 'B1', goal: 'B2', minutes: 2840, method: 'App and weekly tutor' },
    { name: 'Japanese', level: 'A1', goal: 'A2', minutes: 420, method: 'Textbook' },
  ];
  s.certificates = [
    { name: 'Google Data Analytics', issuer: 'Coursera', issued: day(-200), expires: '', credentialId: 'GDA-48213' },
    { name: 'First Aid at Work', issuer: 'Red Cross', issued: day(-700), expires: day(40) },
  ];
  s.notes = [
    { title: 'Ideas for the side project', body: '## Features\n- Weekly review screen\n- [x] Dark mode\n- [ ] Export to PDF\n\n**Remember:** keep it simple.', tags: ['projects'], pinned: true },
    { title: 'Deep Work takeaways', body: 'Schedule *every minute* of the day.\n\n> Clarity about what matters provides clarity about what does not.', tags: ['books'] },
    { title: 'Spanish phrases', body: '- ¿Qué tal? — How are you?\n- Me da igual — I don’t mind\n- Vale — OK', tags: ['spanish'] },
    { title: `Journal · ${new Date(`${day(-1)}T00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`, body: '## Grateful for\n- A long walk in the sun\n\n## Today I will\n- [x] Finish the report\n- [x] Gym\n', tags: ['journal'], journalDate: day(-1) },
  ];
  s.tasks = [
    { title: 'Finish quarterly report', due: today, priority: 'high', project: 'Work', status: 'todo', repeat: 'none', subtasks: [{ id: id(), title: 'Collect numbers', done: true }, { id: id(), title: 'Write summary', done: false }, { id: id(), title: 'Send to team', done: false }] },
    { title: 'Call the dentist', due: day(-1), priority: 'medium', project: 'Personal', status: 'todo', repeat: 'none', subtasks: [] },
    { title: 'Review budget', due: today, priority: 'medium', project: 'Money', status: 'todo', repeat: 'monthly', subtasks: [] },
    { title: 'Plan weekend hike', due: day(2), priority: 'low', project: 'Personal', status: 'todo', repeat: 'none', subtasks: [] },
    { title: 'Prepare presentation slides', due: day(4), priority: 'high', project: 'Work', status: 'todo', repeat: 'none', subtasks: [] },
    { title: 'Read about index funds', due: '', priority: 'low', project: 'Money', status: 'todo', repeat: 'none', subtasks: [] },
    { title: 'Water the plants', due: day(-1), priority: 'low', project: 'Home', status: 'done', completedAt: stamp(-1), repeat: 'none', subtasks: [] },
    { title: 'Book flights', due: day(-3), priority: 'medium', project: 'Personal', status: 'done', completedAt: stamp(-3), repeat: 'none', subtasks: [] },
  ];
  const completions = (rate, days = 70, skipToday = false) => {
    const out = [];
    for (let i = skipToday ? 1 : 0; i < days; i += 1) if (i < 9 || rnd() < rate) out.push(day(-i));
    return out.sort();
  };
  s.habits = [
    { name: 'Read 20 pages', category: 'Mind', color: 'violet', frequency: 'daily', target: 1, completions: completions(0.8, 70, true) },
    { name: 'Morning walk', category: 'Health', color: 'emerald', frequency: 'daily', target: 1, completions: completions(0.7), rests: [day(-10), day(-11)] },
    { name: 'Drink water', category: 'Health', color: 'blue', frequency: 'daily', target: 1, goal: 8, unit: 'glasses', completions: completions(0.6, 30, true), counts: { [today]: 3 } },
    { name: 'No takeaways', category: 'Wealth', color: 'rose', frequency: 'quit', since: day(-19), slips: [day(-12)], completions: [] },
    { name: 'Meditate', category: 'Mind', color: 'blue', frequency: 'daily', target: 1, completions: completions(0.5, 40, true).filter(d => d < day(-3)) },
    { name: 'Gym', category: 'Health', color: 'amber', frequency: 'weekly', target: 3, completions: [] },
  ];

  const plans = [
    { name: 'Upper body', duration: 55, exercises: [['Bench press', 'chest', 4, 8, 70], ['Barbell row', 'lats', 4, 8, 60], ['Overhead press', 'shoulders', 3, 10, 40], ['Barbell curl', 'biceps', 3, 12, 25], ['Triceps pushdown', 'triceps', 3, 12, 30]] },
    { name: 'Lower body', duration: 60, exercises: [['Squat', 'quads', 4, 6, 95], ['Romanian deadlift', 'hamstrings', 3, 10, 80], ['Hip thrust', 'glutes', 3, 10, 90], ['Calf raise', 'calves', 4, 15, 60], ['Plank', 'abs', 3, 1, 0]] },
    { name: 'Pull and core', duration: 45, exercises: [['Pull-up', 'lats', 4, 8, 0], ['Deadlift', 'lowerBack', 3, 5, 120], ['Face pull', 'shoulders', 3, 15, 20], ['Hanging leg raise', 'abs', 3, 12, 0]] },
  ];
  const gymDays = [];
  for (let w = 5; w >= 0; w -= 1) {
    const start = addDays(weekStart(today), -7 * w);
    [0, 2, 4].forEach((offset, i) => {
      const date = addDays(start, offset);
      if (date > today) return;
      const plan = plans[(w + i) % plans.length];
      const growth = (5 - w) * 2.5;
      gymDays.push(date);
      s.workouts.push({ name: plan.name, date, duration: plan.duration, feeling: 'good', exercises: plan.exercises.map(([name, muscle, sets, reps, weight]) => ({ name, muscle, sets, reps, weight: weight ? weight + growth : 0 })) });
    });
  }
  s.workouts.reverse();
  s.habits.find(h => h.name === 'Gym').completions = gymDays.sort();

  [['Oats with berries', 'breakfast', 420, 18, 62, 10], ['Chicken rice bowl', 'lunch', 680, 48, 72, 18], ['Greek yogurt', 'snack', 180, 17, 12, 5], ['Salmon and vegetables', 'dinner', 610, 42, 30, 32]].forEach(([name, type, calories, protein, carbs, fat], i) => {
    for (let d = 0; d < 7; d += 1) {
      if (d === 0 && i === 3) continue; // dinner not eaten yet today
      s.meals.push({ name, type, date: day(-d), calories: calories + Math.round((rnd() - 0.5) * 80), protein, carbs, fat });
    }
  });
  for (let i = 0; i < 7; i += 1) s.waters.push({ date: day(-i), drinks: i ? Array.from({ length: 5 + ((i * 3) % 4) }, () => 250) : [250, 500] });
  for (let i = 0; i < 12; i += 1) s.weights.push({ date: day(-i * 5), weight: Math.round((78.6 - i * -0.25 - rnd() * 0.4) * 10) / 10 });
  s.weights.reverse();
  s.foods = [['Chicken breast', 165, 31, 0, 3.6], ['Rice, dry', 360, 7, 79, 0.6], ['Coconut milk', 197, 2, 3, 20], ['Onion', 40, 1.1, 9, 0.1]].map(([name, calories, protein, carbs, fat]) => ({ name, per100: { calories, protein, carbs, fat } }));
  s.recipes = [{ name: 'Chicken curry', servings: 4, cooked: null, steps: 'Fry the onion, brown the chicken, add the coconut milk and simmer for 20 minutes.\nServe with the rice.', items: [['Chicken breast', 600], ['Rice, dry', 300], ['Coconut milk', 400], ['Onion', 150]].map(([name, grams]) => ({ name, grams, per100: s.foods.find(f => f.name === name).per100 })) }];
  s.records = [
    { name: '5 km run', value: '24:10', unit: 'min', date: day(-20) },
    { name: 'Plank hold', value: '3:05', unit: 'min', date: day(-8) },
  ];

  const month = monthKey(today);
  for (let m = 2; m >= 0; m -= 1) {
    const mk = addMonths(month, -m);
    const lastDay = m === 0 ? Number(today.slice(8, 10)) : 28;
    const at = d => `${mk}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
    s.transactions.push(
      { type: 'income', amount: 3200, category: 'Salary', date: at(1), note: 'Monthly salary' },
      { type: 'expense', amount: 1200, category: 'Housing', date: at(1), note: 'Rent' },
      { type: 'expense', amount: 64.99, category: 'Utilities', date: at(3), note: 'Electricity' },
      { type: 'expense', amount: 15.99, category: 'Subscriptions', date: at(5), note: 'Music streaming' },
      { type: 'expense', amount: 300, category: 'Savings', date: at(2), note: 'Transfer to savings' },
    );
    if (m > 0) s.transactions.push({ type: 'income', amount: 450, category: 'Freelance', date: at(18), note: 'Website project' });
    for (let d = 2; d <= lastDay; d += 4) {
      s.transactions.push({ type: 'expense', amount: Math.round((55 + rnd() * 45) * 100) / 100, category: 'Groceries', date: at(d), note: 'Groceries' });
      if (rnd() < 0.6) s.transactions.push({ type: 'expense', amount: Math.round((12 + rnd() * 30) * 100) / 100, category: rnd() < 0.5 ? 'Dining' : 'Transport', date: at(d + 1), note: rnd() < 0.5 ? 'Lunch out' : 'Train ticket' });
    }
  }
  s.debts = [
    { name: 'Car loan', way: 'owe', balance: 6400, first: 9000, from: day(-40), at: `${day(-40)}T08:00:00Z`, rate: 9.5, payment: 280, match: null, matchName: null, adds: [{ id: 'carpay1', date: day(-12), amount: 280, at: `${day(-12)}T08:00:00Z` }] },
    { name: 'Store card', way: 'owe', balance: 750, first: 1100, from: day(-20), at: `${day(-20)}T08:00:00Z`, rate: 19, payment: 60, match: null, matchName: null, adds: [] },
  ];
  s.budgets = [
    { category: 'Groceries', limit: 450, kind: 'need' },
    { category: 'Dining', limit: 120, kind: 'want' },
    { category: 'Housing', limit: 1250, kind: 'need' },
    { category: 'Savings', limit: 300, kind: 'saving' },
  ];
  for (let i = 0; i < 10; i += 1) s.sessions.push({ activity: ['study', 'reading', 'work'][i % 3], minutes: 25 + Math.round(rnd() * 50), date: day(-i), startedAt: Date.parse(`${day(-i)}T10:00:00`) });

  // Sleep, moods and a journal for the last weeks. Better nights and gym days go with a better mood, as they often do.
  for (let i = 0; i < 45; i += 1) {
    const hours = Math.round((6 + rnd() * 2.75) * 4) / 4;
    s.sleeps.push({ date: day(-i), hours, rested: Math.min(5, Math.max(1, Math.round(hours - 3.8 + rnd()))), note: '' });
    const mood = Math.min(5, Math.max(1, Math.round((hours - 6) * 0.9 + 2 + (gymDays.includes(day(-i)) ? 0.7 : 0) + rnd() * 0.8)));
    const entry = s.notes.find(n => n.journalDate === day(-i));
    if (entry) entry.mood = mood;
    else if (i && i % 9) s.notes.push({ title: '', body: { 2: 'Slow start, but the walk after lunch helped.', 5: 'Finished the hard part of the project. Proud of that.', 30: 'Called an old friend. We should do that more often.' }[i] || '', tags: ['journal'], pinned: false, journalDate: day(-i), mood });
  }
  s.plans = plans.slice(0, 2).map(p => ({ name: p.name, rest: 90, exercises: p.exercises.map(([name, muscle, sets, reps, weight]) => ({ name, muscle, sets, reps, weight })) }));
  s.cards = [['perro', 'dog'], ['gracias', 'thank you'], ['¿Qué tal?', 'How are you?'], ['mañana', 'tomorrow; morning'], ['Me da igual', 'I don’t mind'], ['ayer', 'yesterday']]
    .map(([front, back], i) => ({ deck: 'Spanish', front, back, due: day([0, 0, -1, 3, 9, 0][i]), interval: [0, 0, 2, 5, 13, 0][i], ease: 2.5, reviews: [0, 0, 1, 2, 3, 0][i], lapses: 0 }));
  s.goals = [{ name: 'Summer holiday', target: 2400, by: addDays(today, 200), start: 600, from: day(-60), auto: true, adds: [{ id: 'example', date: day(-20), amount: 80 }] }];
  s.settings.readingGoal = { books: 12, year: Number(today.slice(0, 4)) };

  // Give every record an id and a creation time.
  for (const key of Object.keys(s)) {
    if (!Array.isArray(s[key])) continue;
    s[key] = s[key].map((item, i) => ({ id: id(), createdAt: stamp(-i), ...item }));
  }
  return s;
}
