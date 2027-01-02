// Makes sure every value in a document has the kind the pages expect, so a damaged or hand-edited backup cannot stop a page from opening.
// Everything that is right stays exactly as it is, also fields this file does not know.
import { dateKey, todayKey, uid } from '../util.js';

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const words = v => (typeof v === 'number' ? String(v) : '');

// Each rule takes a wrong value (and its item) and gives back one that works. Empty values are fine, except for the "must" rules.
const empty = v => v === undefined || v === null || v === '';
const may = (test, fix = () => null) => v => (empty(v) || test(v) ? v : fix(v));
const text = may(v => typeof v === 'string', words);
const day = may(isDay);
const time = may(isTime, () => '');
const number = may(v => Number.isFinite(Number(v)) && typeof v !== 'object' && typeof v !== 'boolean');
const mustText = v => (typeof v === 'string' ? v : words(v));
const mustDay = (v, item) => (isDay(v) ? v : Number.isNaN(Date.parse(item.createdAt || '')) ? todayKey() : dateKey(new Date(item.createdAt)));
const oneOf = (first, ...rest) => v => ([first, ...rest].includes(v) ? v : first);
/** Like oneOf, but an empty value may stay empty. */
const known = (first, ...rest) => may(v => [first, ...rest].includes(v), () => first);
const object = may(isObject);
const mustObject = v => (isObject(v) ? v : {});
/** A list where every entry passes `test`. A missing list stays missing unless it must be there. */
const list = (test, must = false) => v => (v === undefined || v === null ? (must ? [] : v) : !Array.isArray(v) ? [] : v.every(test) ? v : v.filter(test));
const texts = list(v => typeof v === 'string');
const days = list(isDay);
const numbers = list(v => Number.isFinite(v));
/** A list of smaller items with rules of their own. */
const items = (rules, must = false) => v => {
  const good = list(isObject, must)(v);
  if (!good) return good;
  const fixed = good.map(x => apply(x, rules));
  return fixed.some((x, i) => x !== good[i]) ? fixed : good;
};

/** Returns the same object when nothing was wrong. */
function apply(item, rules) {
  let out = item;
  for (const [key, rule] of Object.entries(rules)) {
    const value = rule(item[key], item);
    if (value !== item[key]) { if (out === item) out = { ...item }; out[key] = value; }
  }
  return out;
}

const exercise = { name: mustText, muscle: text, muscles: texts, sets: number, reps: number, weight: number };
const payment = { id: v => (typeof v === 'string' && v ? v : uid()), date: mustDay, amount: number };
const level = oneOf('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
const RULES = {
  books: { title: mustText, author: text, genre: text, status: text, pages: number, pagesRead: number, rating: number, startedAt: text, finishedAt: text, notes: text },
  skills: { name: mustText, category: text, level: number, target: number, hours: number, notes: text },
  languages: { name: mustText, level, goal: v => level(v || 'C2'), minutes: number, method: text, notes: text },
  certificates: { name: mustText, issuer: text, issued: day, expires: day, credentialId: text, url: text },
  cards: { deck: mustText, front: mustText, back: mustText, due: day, interval: number, ease: number, reviews: number, lapses: number },
  notes: { title: text, body: text, tags: texts, journalDate: day, mood: number, photos: texts, taskLinks: list(isObject), scheduleSeen: texts },
  tasks: { title: mustText, due: day, priority: known('medium', 'high', 'low'), project: text, status: known('todo', 'done'), repeat: known('none', 'daily', 'weekly', 'monthly'), remindAt: time, notes: text, completedAt: text, monthDay: number, subtasks: items({ title: mustText }) },
  habits: { name: mustText, category: text, color: text, frequency: oneOf('daily', 'weekly', 'quit'), target: number, goal: number, unit: text, why: text, remindAt: time, since: day, completions: days, rests: days, slips: days, counts: object },
  workouts: { name: mustText, date: mustDay, duration: number, feeling: text, notes: text, exercises: items(exercise) },
  plans: { name: mustText, rest: number, exercises: items(exercise, true) },
  meals: { name: mustText, type: text, date: mustDay, calories: number, protein: number, carbs: number, fat: number, per100: object },
  foods: { name: mustText, per100: mustObject },
  recipes: { name: mustText, servings: number, cooked: number, steps: text, items: items({ name: mustText, grams: number, per100: object }, true) },
  records: { name: mustText, value: text, unit: text, date: day },
  weights: { date: mustDay, weight: number },
  sleeps: { date: mustDay, hours: number, rested: number, bed: time, up: time, note: text },
  waters: { date: mustDay, drinks: numbers },
  transactions: { type: oneOf('expense', 'income'), amount: number, category: text, note: text, date: mustDay, photos: texts, bank: text, notIn: texts },
  budgets: { category: mustText, limit: number, kind: text },
  bankRules: { key: mustText, category: mustText },
  goals: { name: mustText, target: number, by: day, start: number, from: mustDay, adds: items(payment) },
  debts: { name: mustText, way: oneOf('owe', 'owed'), balance: number, first: number, from: mustDay, rate: number, payment: number, match: text, matchName: text, adds: items(payment) },
  sessions: { activity: mustText, minutes: number, date: mustDay },
};

/** Every item needs an id of its own: changing one must never change another. */
function withIds(all) {
  const seen = new Set();
  let changed = false;
  const fixed = all.map(item => {
    const ok = typeof item.id === 'string' && item.id && !seen.has(item.id);
    const id = ok ? item.id : uid();
    seen.add(id);
    if (ok) return item;
    changed = true;
    return { ...item, id };
  });
  return changed ? fixed : all;
}

const ACTIVITIES = ['study', 'reading', 'workout', 'work'];
/** The workout or the focus timer that was going on; one that cannot be read is let go. */
const timerOf = t => (isObject(t) && ACTIVITIES.includes(t.activity) && Number.isFinite(t.startedAt) ? t : null);
const trainingOf = t => (isObject(t) && Number.isFinite(t.startedAt) && Array.isArray(t.exercises) && t.exercises.length > 0
  && t.exercises.every(e => isObject(e) && typeof e.name === 'string' && Array.isArray(e.sets) && e.sets.length > 0 && e.sets.every(isObject) && (!e.last || Array.isArray(e.last.groups)))
  && (!t.round || (Number.isInteger(t.round.x) && Number.isInteger(t.round.i) && Number.isFinite(t.round.until))) ? t : null);

/** `state` has every list and setting already (see normalize in store.js); `blank` is a new document, with the usual settings. */
export function repair(state, blank) {
  const next = { ...state, timer: timerOf(state.timer), training: trainingOf(state.training) };
  for (const [name, rules] of Object.entries(RULES)) next[name] = withIds(items(rules)(state[name]));
  next.profile = { ...state.profile, name: mustText(state.profile.name) };
  // A setting of the wrong kind goes back to the usual one. Settings that start empty have no kind to check.
  next.settings = Object.fromEntries(Object.entries(state.settings).map(([key, v]) => {
    const usual = blank.settings[key];
    return [key, usual === undefined || usual === null || (typeof v === typeof usual && Array.isArray(v) === Array.isArray(usual) && v !== null) ? v : usual];
  }));
  for (const key of ['waterFrom', 'waterUntil', 'checkInAt', 'moneyRemindAt']) if (!isTime(next.settings[key])) next.settings[key] = blank.settings[key];
  const { cash } = state.money;
  if (!isObject(cash) || !isDay(cash.date) || !Number.isFinite(cash.amount)) next.money = { ...state.money, cash: null };
  return next;
}
