// Understands what someone says they did: "I spent 150 on petrol, drank two glasses of water and slept seven hours".
// Each part becomes an entry of its own. What is not clear stays 'unknown', so nothing is guessed behind the user's back.
import { COLLECTIONS } from '../collections.js';
import { addDays, dateKey } from '../util.js';
import { countOn, goalOf, isQuit, setCount, setDone } from './habits.js';
import { entryFor, saveEntry } from './journal.js';
import { foodNamed, portionOf } from './meals.js';
import { recipePortion } from './recipes.js';
import { categoryList } from './money.js';
import { readWhen, taskFrom, taskLines } from './note-tasks.js';
import { categoryFinder, SKIP } from './statement.js';
import { hoursBetween } from './sleep.js';
import { addWater, MOST_AT_ONCE } from './water.js';
import { completeTask } from './tasks.js';
import { exerciseName, musclesFor } from './exercises.js';

/* ---------- Numbers ---------- */
const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG = { hundred: 100, thousand: 1000 };
const NUMBER_WORD = `(?:${[...Object.keys(SMALL), ...Object.keys(BIG)].join('|')})`;
const NUM = '(\\d{1,3}(?:[ ,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d+)?)(?![\\d])';

/** "two hundred and fifty" → "250", "seven and a half" → "7.5". */
export function digits(text) {
  return text
    .replace(new RegExp(`\\b(?:an? (?=hundred|thousand))?${NUMBER_WORD}(?:(?:[ -]| and )${NUMBER_WORD})*\\b`, 'gi'), found => {
      let total = 0, part = 0;
      for (const word of found.toLowerCase().split(/[ -]+/)) {
        if (word in SMALL) part += SMALL[word];
        else if (word === 'hundred') part = (part || 1) * 100;
        else if (word === 'thousand') { total += (part || 1) * 1000; part = 0; }
      }
      return String(total + part);
    })
    .replace(/\b(\d+) and a half\b/gi, '$1.5').replace(/\b(\d+) (hours?|lit(?:er|re)s?) and a half\b/gi, '$1.5 $2')
    .replace(/\ban? hour and a half\b/gi, '1.5 hours').replace(/\bhalf an hour\b/gi, '30 minutes').replace(/\ban hour\b/gi, '1 hour').replace(/\bhalf a (lit(?:er|re)|glass|bottle|cup)\b/gi, '0.5 $1');
}
/** "1,500" and "1 500" are fifteen hundred, "45,50" is forty-five and a half. */
const value = s => (/^\d{1,3}([ ,]\d{3})+([.,]\d{1,2})?$/.test(s) ? Number(s.replace(/[ ,](?=\d{3}(?:\D|$))/g, '').replace(',', '.')) : Number(s.replace(',', '.')));

/* ---------- Days that have been ---------- */
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WHEN = new RegExp(`\\s*\\b(?:the day before yesterday|yesterday(?: (?:morning|afternoon|evening))?|last night|today|tonight|this (?:morning|afternoon|evening)|(\\d+) days? ago|(?:on|last) (${DAYS.join('|')}))\\b,?`, 'i');
/** The day something happened, and the text without it. `day` is null when none was said. */
function pastDay(text, today) {
  const m = text.match(WHEN);
  if (!m) return { day: null, rest: text, night: false };
  const said = m[0].trim().toLowerCase();
  let day = today;
  if (said.startsWith('the day before')) day = addDays(today, -2);
  else if (said.startsWith('yesterday') || said.startsWith('last night')) day = addDays(today, -1);
  else if (m[1]) day = addDays(today, -Number(m[1]));
  else if (m[2]) for (day = addDays(today, -1); DAYS[new Date(`${day}T12:00`).getDay()] !== m[2].toLowerCase();) day = addDays(day, -1);
  return { day, rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim(), night: said.startsWith('last night') };
}

/* ---------- One part at a time ---------- */
const tidy = text => { const s = text.replace(/\s+/g, ' ').replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const LEAD = /^(?:(?:okay|ok|so|well|and|then|also|um+|uh+|oh|hey|nexus|please|today|just)\b,?\s*)+/i;
const ME = /^(?:(?:i|we)(?:['’]ve| have| had)?\b\s*(?:(?:also|just|then|only|already)\s+)*)/i;
const NOT = /\b(?:did ?n['’o]?t|have ?n['’o]?t|has ?n['’o]?t|never|did not|have not|forgot)\b/i;

const TASK = /^(?:(?:i|we) (?:still )?(?:need to|have to|must|should|want to|will|(?:am|are) going to)|(?:i|we)['’](?:ve got to|ll|m going to|re going to)|i['’]?m going to|(?:add (?:a )?|new )?(?:task|to-?do)(?: to)?\b\s*:?|need to|have to|must)\s+(.+)$/i;
const DOING = /^(?:buy|call|phone|text|email|send|pay|book|clean|wash|fix|finish|start|write|study|practi[sc]e|get|fetch|pick up|drop off|take|make|cook|plan|prepare|pack|visit|meet|check|order|return|submit|print|sign|renew|cancel|update|feed|tidy|sort|bring|collect|learn|revise|apply|register|charge)\s+\S/i;

const NO_MONEY = '(?! ?(?:hours?|hrs?|minutes?|mins?|days?|weeks?|months?|km|kilomet\\w*|kg|kilos?|g|grams?|ml|l|lit(?:er|re)s?|pages?|times|glasses|bottles|cups|calories|%|percent)\\b)';
const CASH = new RegExp(`(?:\\bR ?|[$€£] ?|\\bZAR ?)${NUM}|${NUM} ?(?:rands?|bucks|dollars?|euros?|pounds?|zar)\\b(?: (?:and )?(\\d{1,2}) cents?)?`, 'i');
/** An amount of money: { amount, before, after }. A bare number counts only where `bare` says it can be one. */
function cash(text, bare) {
  let m = text.match(CASH);
  if (!m && bare) m = text.match(new RegExp(`${bare}${NUM}${NO_MONEY}`, 'i'));
  if (!m) return null;
  const amount = value(m[1] || m[2]) + (m[3] ? Number(m[3]) / 100 : 0);
  const keep = m[0].match(/^(?:for|on)\s/i) ? '' : (m.groups?.keep || '');
  return amount > 0 ? { amount: Math.round(amount * 100) / 100, before: text.slice(0, m.index) + keep, after: text.slice(m.index + m[0].length) } : null;
}
const about = text => tidy(text.replace(/\s+/g, ' ').trim().replace(/^(?:on|for|of|from|to|at|in)\s+/i, '').replace(/\s+(?:on|for|of|from|to|at|in|me)$/i, '').replace(/^(?:some|the|my|a|an)\s+/i, ''));

/** "30 on lunch" right after an expense is the next one. */
const NEXT_EXPENSE = new RegExp(`^(?:another )?(?:R ?|[$€£] ?)?${NUM}${NO_MONEY}(?: ?(?:rands?|bucks|dollars?|euros?|pounds?))? (?:on|for) \\S`, 'i');
/** The one goal or debt whose own name was said, such as "holiday" in "my holiday savings". */
function named(text, list, filler) {
  const said = new Set(stems(text));
  const fits = list.filter(x => { const words = stems(String(x.name || '').replace(filler, ' ')); return words.length && words.every(w => said.has(w)); });
  return fits.length === 1 ? fits[0] : null;
}
const goalNamed = (text, goals = []) => named(text, goals, /\b(?:savings?|goal|fund)\b/gi);
const debtNamed = (text, debts = []) => named(text, debts.filter(d => d.way !== 'owed'), /(?!)/g);
function money(text, after, goals, debts) {
  const plain = text.replace(ME, '');
  if (after?.kind === 'expense' && NEXT_EXPENSE.test(plain)) {
    const c = cash(plain, '^(?:another )?(?<keep>)');
    if (c) return { kind: 'expense', amount: c.amount, note: about(c.after), saved: !!after.saved };
  }
  if (/\b(?:owe[sd]?|lent|lend|borrow(?:ed)?|budget|worth|discount)\b/i.test(text)) return null;
  const income = plain.match(/^(?:(?:was|got|have been|been) paid|received|earned|got|made)\b\s*/i) || plain.match(/^(?=(?:my )?(?:salary|wages?|pay)\b)/i);
  if (income) {
    const said = income[0].toLowerCase().trim();
    const c = cash(plain.slice(income[0].length), said === 'got' || said === 'made' ? null : '(?<keep>)');
    return c && !(said === 'got' && /^\s*(?:for|of)\b/i.test(c.after) === false && !/\bfrom\b/i.test(c.after) && c.after.trim()) ? { kind: 'income', amount: c.amount, note: about(`${c.before} ${c.after.replace(/\b(?:came|went|is|was) (?:in|paid|through)\b/i, '')}`) } : null;
  }
  const into = plain.match(new RegExp(`^(?:put|moved|added|transferred|paid) (.*?${NUM}.*?) (?:into|in|to|towards?) (.+)$`, 'i'));
  if (into) {
    const c = cash(into[1], '(?<keep>)');
    const goal = goalNamed(into[3], goals);
    if (c && !/[\p{L}]/u.test(c.before + c.after) && (goal || (/\b(?:savings?|goal|emergency fund)\b/i.test(into[3]) && !/^paid/i.test(plain)))) return { kind: 'expense', amount: c.amount, note: about(into[3]), saved: true, ...(goal && { goal: goal.id }) };
  }
  const saved = plain.match(/^(?:saved|put away|put aside|invested)\b\s*/i);
  const spent = saved || plain.match(/^(?:had to pay|spent|paid|paying|bought|got)\b\s*/i);
  if (spent) {
    const word = spent[0].trim().toLowerCase();
    const c = cash(plain.slice(spent[0].length), word === 'bought' || word === 'got' ? '\\bfor (?<keep>)' : '(?<keep>)');
    if (!c) return null;
    const what = `${c.before.replace(/\bfor $/i, '')} ${c.after}`.trim();
    const debt = !saved && word !== 'bought' && word !== 'got' && debtNamed(what, debts);
    const goal = saved && goalNamed(what, goals);
    return { kind: 'expense', amount: c.amount, note: about(debt ? what.replace(/^(?:off|towards?|onto|into)\s+/i, '') : what) || (saved ? 'Savings' : ''), saved: !!saved, ...(goal && { goal: goal.id }), ...(debt && { debt: debt.id }) };
  }
  const cost = plain.match(/^(.+?) costs? (?:me |us )?/i);
  const c = cost ? cash(plain.slice(cost[0].length), '^(?<keep>)') : cash(plain) || (/^\d[\d ,.]* (?:on|for) (?!breakfast|lunch|dinner)/i.test(plain) ? cash(plain, '^(?<keep>)') : null);
  return c ? { kind: 'expense', amount: c.amount, note: about(`${cost ? cost[1] : c.before} ${c.after}`) } : null;
}

function sleep(text) {
  if (!/\b(?:slept|sleep|asleep)\b/i.test(text)) return null;
  const rested = /\b(?:great|amazing|very well|like a baby)\b/i.test(text) ? 5 : /\b(?:badly|bad|poorly|terribl[ey])\b/i.test(text) ? 2 : /\b(?:well|good)\b/i.test(text) ? 4 : null;
  const span = text.match(/\bfrom (?:about )?(\d{1,2})(?::(\d\d))? ?(am|pm)? (?:to|till|until) (?:about )?(\d{1,2})(?::(\d\d))? ?(am|pm)?\b/i);
  if (span) {
    const time = (h, m, half, evening) => { let hour = Number(h) % 24; if (half) hour = (hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0); else if (evening && hour >= 6 && hour < 12) hour += 12; else if (evening && hour === 12) hour = 0; return `${String(hour).padStart(2, '0')}:${m || '00'}`; };
    const bed = time(span[1], span[2], span[3], true), up = time(span[4], span[5], span[6], false);
    const hours = hoursBetween(bed, up);
    return hours ? { kind: 'sleep', bed, up, hours, rested } : null;
  }
  const m = text.match(new RegExp(`${NUM} ?(?:hours?|hrs?)\\b(?: (?:and )?(\\d{1,2}) ?(?:minutes?|mins?))?`, 'i'));
  const hours = m && Math.round((value(m[1]) + Number(m[2] || 0) / 60) * 100) / 100;
  return hours > 0 && hours <= 24 ? { kind: 'sleep', bed: '', up: '', hours, rested } : null;
}

function weight(text, unit) {
  const m = text.match(new RegExp(`(?:\\b(?:weigh(?:ed)?(?: in at)?|my weight (?:is|was)|weight (?:is|was)))(?: (?:now|about|today|at))* ${NUM} ?(kg|kgs|kilos?|kilograms?|lbs?|pounds?)?\\b`, 'i'));
  if (!m) return null;
  const said = !m[2] ? unit : /^k/i.test(m[2]) ? 'kg' : 'lb';
  const amount = value(m[1]) * (said === unit ? 1 : said === 'kg' ? 2.20462 : 1 / 2.20462);
  return { kind: 'weight', weight: Math.round(amount * 10) / 10 };
}

function water(text, glass) {
  if (/\bsome water\b|^(?:drank|had) water\b/i.test(text) && /\b(?:drank|had)\b/i.test(text)) return { kind: 'water', ml: glass };
  const m = text.match(new RegExp(`^(?:(?:drank|had|drink)\\s+)?(?:about |another |a |an )*(?:${NUM} ?)?(?:(?:big|small|full|more|tall|large) )*(glass(?:es)?|cups?|bottles?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?)\\b(?: of (?:\\w+ )?water\\b| water\\b|(?=\\s*$))`, 'i'));
  if (!m || !(m[1] || /glass|cup|bottle|lit(?:er|re)$/i.test(m[2]))) return null;
  if (!/water/i.test(m[0]) && !/^dr[ai]nk/i.test(text)) return null;
  const size = /^g/i.test(m[2]) || /^c/i.test(m[2]) ? glass : /^b/i.test(m[2]) ? 500 : /^m/i.test(m[2]) ? 1 : 1000;
  const ml = Math.round((m[1] ? value(m[1]) : 1) * size);
  return ml > 0 && ml <= MOST_AT_ONCE ? { kind: 'water', ml } : null;
}

const MEALS = { breakfast: 'breakfast', brunch: 'breakfast', lunch: 'lunch', dinner: 'dinner', supper: 'dinner', 'a snack': 'snack', snack: 'snack' };
function meal(text, foods, hour, after, recipes = []) {
  let rest = text;
  let type = null;
  let calories = null;
  rest = rest.replace(/,?\s*\b(?:for|as) (?:my )?(breakfast|brunch|lunch|dinner|supper|a snack)\b/i, (_, word) => { type = MEALS[word.toLowerCase()]; return ''; });
  rest = rest.replace(/^(?:for|at) (breakfast|brunch|lunch|dinner|supper),? /i, (_, word) => { type = MEALS[word.toLowerCase()]; return ''; });
  rest = rest.replace(new RegExp(`,?\\s*(?:\\b(?:with|of|about) )?${NUM} ?(?:calories|kcal)\\b`, 'i'), (_, n) => { calories = value(n); return ''; });
  const verb = rest.replace(LEAD, '').match(/^(?:(?:i|we)(?:['’]ve| have)?\s+(?:just |also )?)?(ate|eaten|had)\s+/i);
  if (!verb && !(type && after?.said)) return null;
  let name = rest.replace(LEAD, '').slice(verb ? verb[0].length : 0).trim();
  let grams = null;
  name = name.replace(new RegExp(`^${NUM} ?(?:g|grams?) (?:of )?`, 'i'), (_, n) => { grams = value(n); return ''; });
  let servings = 1;
  const counted = name.match(new RegExp(`^(?:${NUM}|an?) ?(?:servings?|portions?|plates?|bowls?|helpings?) of (?:the |my )?(.+)$`, 'i'));
  const recipe = foodNamed(recipes, tidy(counted ? counted[2] : name.replace(/^(?:some|the|my|a|an)\s+/i, '')));
  if (recipe && counted?.[1]) servings = value(counted[1]);
  name = recipe ? recipe.name : tidy(name.replace(/^(?:some|the|my|a|an)\s+/i, ''));
  if (!name || name.length > 80) return null;
  const known = foodNamed(foods, name);
  // "I had a long day" is not food: "had" needs the meal, the calories or a food Nexus knows.
  if (verb && /had/i.test(verb[1]) && !type && !calories && !known && !recipe) return null;
  const said = !!type;
  type ||= hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 21 ? 'dinner' : 'snack';
  const portion = recipe && !calories && (!grams || recipe.cooked) ? recipePortion(recipe, foods, grams ? { grams } : { servings })
    : known?.per100 && grams ? { ...portionOf(known.per100, grams), grams, per100: known.per100 } : { calories, protein: null, carbs: null, fat: null, grams: null, per100: null };
  return { kind: 'meal', name: known?.name || name, type, said, ...portion };
}

const UNIT = /^(?:\d+|minutes?|mins?|hours?|pages?|times?|km|glass(?:es)?|the|a|an|my|for|to|of|and|every|day|daily|per|in|at|before|after|some|do|go|go for)$/i;
const stem = word => word.toLowerCase().replace(/(?:ing|ed|es|e|s|d)$/, '').replace(/(.)\1$/, '$1');
const stems = text => (text.match(/[\p{L}\p{N}]+/gu) || []).filter(w => !UNIT.test(w)).map(stem).filter(Boolean);
const MEASURE = /\b\d+(?:[.,]\d+)? ?(pages?|chapters?|minutes?|mins?|hours?|hrs?|km|kilomet(?:er|re)s?|glass(?:es)?|lit(?:er|re)s?|ml|times|steps|reps)\b/i;
const measure = unit => (/^(?:m(?:in|l?$)|h)/i.test(unit) && !/^ml/i.test(unit) ? 'time' : /^k/i.test(unit) ? 'km' : /^(?:gl|lit|ml)/i.test(unit) ? 'drink' : unit.toLowerCase().replace(/s$/, ''));
function habit(text, habits) {
  const said = new Set(stems(text));
  const found = habits.filter(h => !isQuit(h)).map(h => ({ h, words: stems(h.name) })).filter(({ words }) => words.length && words.every(w => said.has(w))).sort((a, b) => b.words.length - a.words.length)[0];
  if (!found) return null;
  // "Read for 30 minutes" does not say that "Read 20 pages" is done.
  const wants = found.h.name.match(MEASURE)?.[1], got = text.match(MEASURE)?.[1];
  if (wants && got && measure(wants) !== measure(got)) return null;
  // Nor do 10 pages when the habit is 20.
  const least = value(found.h.name.match(new RegExp(NUM))?.[1] || '0'), did = value(text.match(MEASURE)?.[0].match(new RegExp(NUM))?.[1] || '0');
  if (wants && got && goalOf(found.h) <= 1 && did < least) return null;
  const amount = goalOf(found.h) > 1 ? value(text.match(new RegExp(NUM))?.[1] || '1') : 1;
  return { kind: 'habit', id: found.h.id, name: found.h.name, amount };
}

const SPORTS = [['Run', /\b(?:ran|run|jog|jogged)\b/i, true], ['Walk', /\b(?:walk|walked)\b/i, true], ['Swim', /\b(?:swam|swim)\b/i, true], ['Bike ride', /\b(?:cycled|cycle|cycling|bike ride|biked)\b/i, true], ['Hike', /\b(?:hike|hiked)\b/i, true],
  ['Boxing', /\b(?:boxing|boxed|sparring|sparred)\b/i], ['Yoga', /\byoga\b/i], ['Soccer', /\b(?:soccer|football)\b/i], ['Rugby', /\brugby\b/i], ['Tennis', /\btennis\b/i], ['Gym', /\bgym\b/i], ['Workout', /\b(?:workout|worked out|trained|training|exercised)\b/i]];
function workout(text) {
  const plain = text.replace(ME, '');
  const sport = SPORTS.find(([, pattern]) => pattern.test(plain));
  if (!sport) return null;
  const time = plain.match(new RegExp(`${NUM}[ -]?(minutes?|mins?|hours?|hrs?)\\b`, 'i'));
  const far = plain.match(new RegExp(`${NUM} ?(?:km|kilomet(?:er|re)s?|k)\\b`, 'i'));
  // "Ran out of milk" and "walked to the shop" are not workouts.
  if (sport[2] && !time && !far && !/^(?:went for|did|went on) (?:a|an|my)\b/i.test(plain)) return null;
  if (!time && !far && !/^(?:went|did|had|boxed|sparred|played|worked out|trained|exercised)\b/i.test(plain)) return null;
  const minutes = time && Math.round(value(time[1]) * (/^h/i.test(time[2]) ? 60 : 1));
  return { kind: 'workout', name: sport[0], duration: minutes || null, notes: far ? `${value(far[1])} km` : '' };
}

/* Sets and weights: "bench press 3 sets of 10 at 60 kg", "squats 80 kilos 3x8". */
const KG = '(?:kg|kgs|kilos?|kilograms?)', LB = '(?:lbs?|pounds?)';
const TIMES = new RegExp('\\b(\\d{1,2}) ?(?:sets?(?: of)? ?|x ?|by ?)(\\d{1,3})\\b(?: ?(?:reps?|times))?', 'i');
const LOAD = new RegExp(`(?:\\b(?:at|with|of|on) )?${NUM} ?(${KG}|${LB})\\b`, 'i');
function lift(text, unit) {
  const plain = text.replace(ME, '').replace(/^(?:did|do|done|finished|lifted|managed)\s+/i, '');
  const sets = plain.match(TIMES);
  if (!sets || !Number(sets[1]) || !Number(sets[2])) return null;
  let rest = plain.replace(sets[0], ' ');
  const load = rest.match(LOAD);
  if (load) rest = rest.replace(load[0], ' ');
  const bare = !load && rest.match(new RegExp(`\\b(?:at|with) ${NUM}\\s*$`, 'i'));
  if (bare) rest = rest.replace(bare[0], ' ');
  const name = about(rest.replace(/\b(?:each|per side)\b/gi, ' '));
  // More numbers, or a whole story, is not the name of an exercise.
  if (!name || /\d/.test(name) || name.split(' ').length > 5) return null;
  if (!load && !/\b(?:sets?|reps?)\b/i.test(sets[0]) && !musclesFor(name).length) return null; // "3 x 2 meetings"
  const said = load?.[2] ? (/^k/i.test(load[2]) ? 'kg' : 'lb') : unit;
  const amount = load || bare ? value((load || bare)[1]) * (said === unit ? 1 : said === 'kg' ? 2.20462 : 1 / 2.20462) : 0;
  return { kind: 'lift', name: exerciseName(name) || name, sets: Number(sets[1]), reps: Number(sets[2]), weight: Math.round(amount * 10) / 10 };
}

/* Time spent: "studied biology for two hours", "read for 30 minutes". */
const LEARN = /\b(?:homework|assignments?|maths?|revision|essays?|exams?|tests?|biology|physics|chemistry|history|geography|accounting|english|afrikaans|science|lectures?|class(?:es)?|course|school ?work|study(?:ing)?|studies)\b/i;
function focus(text) {
  const plain = text.replace(ME, '');
  const time = plain.match(new RegExp(`${NUM}[ -]?(minutes?|mins?|hours?|hrs?)\\b(?: (?:and )?(\\d{1,2}) ?(?:minutes?|mins?)\\b)?`, 'i'));
  if (!time) return null;
  const activity = /^(?:studied|revised|was studying|been studying)\b/i.test(plain) || (/^(?:spent|did|worked)\b/i.test(plain) && LEARN.test(plain)) ? 'study'
    : /^(?:read|was reading|been reading)\b/i.test(plain) || (/^spent\b/i.test(plain) && /\breading\b/i.test(plain)) ? 'reading'
      : /^(?:worked on|was working on|been working on)\b/i.test(plain) ? 'work' : null;
  const minutes = Math.round(value(time[1]) * (/^h/i.test(time[2]) ? 60 : 1)) + Number(time[3] || 0);
  return activity && minutes > 0 && minutes <= 960 ? { kind: 'focus', activity, minutes } : null;
}

/* Books the user is reading: "read 20 pages of Deep Work", "I'm on page 120 of Deep Work". */
function book(text, books = [], { byName = false } = {}) {
  const on = text.match(/\b(?:on|at|to|reached) page (\d{1,4})\b/i);
  const read = !on && text.replace(ME, '').match(/^read (?:another )?(\d{1,4}) (?:more )?pages?\b/i);
  if (!on && !read) return null;
  const said = new Set(stems(text));
  const reading = books.filter(b => b.status === 'reading');
  const named = reading.filter(b => { const words = stems(b.title.split(/[:(–]/)[0]); return words.length && words.every(w => said.has(w)); });
  const loose = /\b(?:of|in|from) (?!my book|the book)\S/i.test(text.replace(/page \d+/i, ''));
  const found = named.length === 1 ? named[0] : !byName && !loose && reading.length === 1 && !named.length ? reading[0] : null;
  if (!found) return null;
  const last = Number(found.pages) || Infinity;
  const page = on ? Number(on[1]) : (Number(found.pagesRead) || 0) + Number(read[1]);
  return page > 0 && (!on || page <= last) ? { kind: 'book', id: found.id, name: found.title, page: Math.min(page, last), ...(read && { more: Number(read[1]) }) } : null;
}

/* Something on the list that is done now: "I called the dentist", "finished the report". */
const PAST = { bought: 'buy', paid: 'pay', sent: 'send', wrote: 'write', written: 'write', made: 'make', took: 'take', taken: 'take', got: 'get', met: 'meet', brought: 'bring', went: 'go', did: 'do', fed: 'feed', built: 'build', found: 'find', sold: 'sell', spoke: 'speak', gave: 'give', swept: 'sweep', hung: 'hang', rang: 'ring', chose: 'choose' };
const DONE = /^(?:(?:have )?(?:finished|completed|done(?: with)?|ticked off|crossed off|mark(?:ed)?|tick(?:ed)?(?: off)?)\b\s*)/i;
const taskStems = text => stems(text.replace(/[\p{L}]+/gu, w => PAST[w.toLowerCase()] || w));
function doneTask(text, tasks = []) {
  const plain = text.replace(ME, '');
  const told = DONE.test(plain) || /\b(?:is|are) (?:done|finished)$/i.test(plain);
  const first = plain.match(/^[\p{L}]+/u)?.[0].toLowerCase() || '';
  if (!told && !PAST[first] && !/ed$/.test(first)) return null;
  const said = taskStems(plain.replace(DONE, '').replace(/\s+(?:as|is|are) (?:done|finished)$/i, ''));
  const fits = tasks.filter(t => t.status !== 'done').filter(t => {
    const words = taskStems(told ? t.title.replace(/^(?:finish|complete|do)\s+(?=\S)/i, '') : t.title);
    // Every word of the task was said, and hardly anything else. A task of one word needs "done" to go with it.
    return words.length && (words.length > 1 || told) && words.every(w => said.includes(w)) && said.length <= words.length + 1;
  });
  const names = new Set(fits.map(t => t.title.toLowerCase()));
  if (names.size !== 1) return null; // none, or more than one it could be
  const [found] = [...fits].sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
  return { kind: 'done', id: found.id, name: found.title };
}

const FEELINGS = [[2, 'not (?:so |too |very |that )?(?:good|great|well|happy)'], [5, 'great|amazing|awesome|fantastic|wonderful|excellent|brilliant'], [4, 'good|happy|nice|lekker|calm'], [3, 'ok|okay|fine|alright|all right|so-so|meh|average'], [1, 'awful|terrible|horrible|depressed|miserable'], [2, 'low|sad|down|tired|stressed|bad|anxious|exhausted|upset|sick']];
const VERY = /^(?:(?:really|very|so|a bit|a little|pretty|quite|super|kind of)\s+)+/i;
function mood(text) {
  const m = text.trim().replace(LEAD, '').match(/^(?:(?:i|i am|i['’]m|im|i was|i['’]ve been)\s+)?(?:feel|feeling|felt)\s+(.+)$/i) || text.trim().match(/^(?:my day|the day|today|it)(?: (?:is|was|has been)|['’]s been) (?:a (?=.+ day\b))?(.+)$/i)
    || text.trim().replace(LEAD, '').match(/^(?:i(?:['’]ve| have)? )?(?:had|having) an? (.+?) (?:day|morning|afternoon|evening)\b(?: (?:today|so far|at work|at school))?$/i);
  if (!m) {
    const am = text.trim().replace(LEAD, '').match(/^(?:i am|i['’]?m|i was|i['’]ve been) (.+?)(?: (?:now|today|tonight))?$/i);
    const words = am?.[1].replace(VERY, '');
    const found = words && FEELINGS.find(([, list]) => new RegExp(`^(?:${list})$`, 'i').test(words));
    return found ? { kind: 'mood', mood: found[0] } : null;
  }
  if (/^like\b/i.test(m[1])) return null;
  const words = m[1].replace(VERY, '');
  const found = FEELINGS.find(([, list]) => new RegExp(`^(?:a )?(?:${list})\\b`, 'i').test(words));
  return found ? { kind: 'mood', mood: found[0] } : null;
}

function task(text, now) {
  const said = taskLines(text)[0]?.line || text.match(TASK)?.[1];
  return said ? { kind: 'task', ...taskFrom(said, now) } : null;
}
function plainTask(text, now) {
  const { day, time, title } = readWhen(text, now);
  const ahead = (day && day > dateKey(now)) || (day === dateKey(now) && time);
  return title && (DOING.test(text) || (ahead && !/\b(?:yesterday|last)\b/i.test(text) && !ME.test(text))) ? { kind: 'task', ...taskFrom(text, now) } : null;
}

const CLOCK = '(?:at |around |about |by )*(\\d{1,2}(?::\\d\\d)? ?(?:am|pm)?)(?: o[\'’]?clock)?';
const NIGHT = new RegExp(`\\b(?:went to (?:bed|sleep)|fell asleep|got to bed|was asleep|was in bed) ${CLOCK}(?: last night| yesterday)?,? (?:and |then |but )*(?:i )?(?:woke(?: up)?|got up|was up|was awake) ${CLOCK}(?= |[,.!?]|$)`, 'gi');
/** Puts what is said in two breaths into words the rest understands. */
function prepare(text) {
  const plain = digits(text);
  const ready = plain
  // "Went to bed at 22:30 and woke up at 6" is one night.
  .replace(NIGHT, (all, bed, up) => `slept from ${bed.trim()} to ${up.trim()}${/last night/i.test(all) ? ' last night' : ''}`)
  // "Spent 50 on bread 20 on milk" are two expenses.
  .replace(/\b(?:spent|paid)\b[^.!?\n]*/gi, line => line.replace(new RegExp(`( (?:on|for) (?:[\\p{L}'’-]+ ){1,4})(?=(?:R ?)?\\d+(?:[.,]\\d+)?${NO_MONEY}(?: (?:rands?|bucks))? (?:on|for) \\p{L})`, 'giu'), (all, what) => (/ and $/i.test(what) ? all : `${what.trimEnd()}, `)));
  return ready === plain ? text : ready; // otherwise the user's own words stay as they are
}

/** What one part of the text says, or { kind: 'unknown' }. */
function readPart(said, about, carried, after) {
  const { now, state } = about;
  const today = dateKey(now);
  const text = said.replace(LEAD, '').trim();
  const asked = task(text, now);
  if (asked) return { ...asked, text: said };
  if (NOT.test(text)) return { kind: 'unknown', text: said };
  const { day, rest, night } = pastDay(digits(text), today);
  const s = state.settings;
  const found = lift(rest, s.weightUnit) || sleep(rest) || weight(rest, s.weightUnit) || water(rest.replace(ME, m => (/had/i.test(m) ? 'had ' : '')), s.waterGlass) || money(rest, after, state.goals, state.debts)
    || meal(rest, state.foods, now.getHours(), after, state.recipes) || habit(rest, state.habits) || book(rest, state.books) || focus(rest) || workout(rest) || mood(said) || mood(rest) || doneTask(rest, state.tasks);
  // A night belongs to the day you wake up.
  if (found) return { ...found, day: found.kind === 'sleep' && night ? today : day || carried || today, text: said, dayless: !day };
  return { ...(plainTask(text, now) || { kind: 'unknown' }), text: said };
}

const OWN = /^(?:(?:dear diary|journal|(?:write |put )?in my journal|journal entry)\b[\s,:]*(?:that )?|(?:note|make a note|take a note|new note|note to self)\b[\s,:]*(?:that )?)/i;
const BREAK = /([.!?;]+(?=\s|$)\s*|\n+)/;
const JOIN = /(,\s+(?:and then |and |then )?|\s+(?:and then|and|then|plus)\s+)/i;
/** "… and I went home" is a thought of its own, also when Nexus does not know what to do with it. */
const OWN_THOUGHT = /^(?:i|we|he|she|they|my|it)\b|^forgot\b/i;

/**
 * Splits `input` into entries. `state` is the store's: it holds the habits, foods and settings to go by.
 * Every entry has a `kind`, the `text` it came from and, unless it is a task, a `day`.
 */
export function readSpoken(input, state, now = new Date()) {
  const text = String(input || '').replace(/\b([ap])\.m\.?/gi, '$1m').trim();
  const entries = [];
  const about = { state, now };
  const push = entry => {
    if (!/[\p{L}\p{N}]/u.test(entry.text.replace(LEAD, ''))) return;
    entries.push({ ...entry, text: tidy(entry.text) });
    // "Read 20 pages of Deep Work" is the habit, and the book too.
    const read = entry.kind === 'habit' && book(digits(entry.text.replace(LEAD, '')), state.books, { byName: true });
    if (read) entries.push({ ...read, day: entry.day, text: `${tidy(entry.text)} (book)` });
  };
  const sentences = text.split(BREAK);
  for (let i = 0; i < sentences.length; i += 2) {
    const sentence = sentences[i].trim();
    if (!sentence) continue;
    const own = sentence.replace(LEAD, '').match(OWN);
    if (own) {
      // From here on it is all one piece of writing.
      const body = tidy(`${sentence.replace(LEAD, '').slice(own[0].length)}${sentences.slice(i + 1).join('')}`.replace(/\n/g, '\u0000')).replace(/\u0000/g, '\n');
      const kind = /diary|journal/i.test(own[0]) ? 'journal' : 'note';
      if (body) entries.push({ kind, body: `${body}${sentences[i + 1]?.trim() ? '.' : ''}`.replace(/([.!?])\.$/, '$1'), day: dateKey(now), text: body });
      break;
    }
    const parts = prepare(sentence).split(JOIN);
    let current = parts[0];
    let read = readPart(current, about);
    let carried = read.dayless === false ? read.day : null;
    const next = () => { push(read); carried = read.dayless === false ? read.day : carried; };
    for (let p = 1; p < parts.length; p += 2) {
      const [gap, part] = [parts[p], parts[p + 1]];
      // "Two hundred and fifty rand" is one number.
      const number = new RegExp(`(?:hundred|thousand)$`, 'i').test(current) && new RegExp(`^${NUMBER_WORD}\\b`, 'i').test(part);
      const own = !number && part && readPart(part, about, carried, ['meal', 'expense'].includes(read.kind) ? read : null);
      // "Paid the rent, R5 500": an amount alone belongs to what came before it.
      const loose = own?.kind === 'expense' && !own.note && read.kind === 'unknown';
      if (own && !loose && (own.kind !== 'unknown' || (read.kind !== 'unknown' && OWN_THOUGHT.test(part)))) { next(); current = part; read = own; continue; }
      current += gap + part;
      const longer = readPart(current, about, carried);
      // More words must not make something clear unclear again.
      if (longer.kind !== 'unknown' || read.kind === 'unknown') read = longer;
      else read = { ...read, text: current };
    }
    push(read);
  }
  return entries;
}

/* ---------- Categories ---------- */
const SPOKEN = [['Cash', /\b(?:withdrew|withdrawn|atm)\b/i], ['Groceries', /\b(?:groceries|bread|milk|eggs|meat|chicken|vegetables|veggies|fruit|food)\b/i], ['Dining', /\b(?:breakfast|lunch|dinner|supper|take-?aways?|take-?out|drinks?|snacks?)\b/i], ['Transport', /\b(?:taxi|bus|train|gas|diesel|ride|car wash|tyres?)\b/i], ['Shopping', /\b(?:clothes|shoes|shirt|jeans|present|gift)\b/i], ['Entertainment', /\b(?:movies?|cinema|concert|games?)\b/i], ['Health', /\b(?:medicine|haircut|barber|meds|pills)\b/i], ['Education', /\b(?:books?|course|stationery|studies)\b/i], ['Utilities', /\b(?:data|internet|wi-?fi|phone)\b/i]];
/** The user's own categories by name, then what they chose before, then words that give it away. */
export function spokenCategory(state, entry) {
  if (entry.saved) return 'Savings';
  const type = entry.kind;
  const note = entry.note || '';
  const list = categoryList(type, state.money.categories);
  const named = list.find(c => c !== 'Other' && new RegExp(`(?:^|\\W)${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\W|$)`, 'i').test(note));
  if (named) return named;
  const learned = note && categoryFinder([], state.transactions)({ text: note, amount: type === 'income' ? entry.amount : -entry.amount });
  if (learned && learned !== 'Other' && learned !== SKIP && list.includes(learned)) return learned;
  return (type === 'expense' && SPOKEN.find(([, pattern]) => pattern.test(note))?.[0]) || 'Other';
}

/* ---------- Saving ---------- */
/** Saves the entries and returns what takes them all back out. */
export function saveSpoken(store, entries) {
  const before = store.state;
  const quiet = { silent: true };
  const lifts = new Map(); // the exercises of one day are one workout
  for (const e of entries) {
    const s = store.state;
    if (e.kind === 'task') store.add('tasks', { title: e.title, due: e.due, remindAt: e.remindAt, repeat: e.repeat, priority: 'medium', status: 'todo', subtasks: [], notes: '' }, quiet);
    else if (e.kind === 'expense' || e.kind === 'income') store.add('transactions', { type: e.kind, amount: e.amount, category: e.category, note: e.note, date: e.day, photos: [], ...(e.goal && e.category === 'Savings' && { goal: e.goal }), ...(e.debt && { debt: e.debt }) }, quiet);
    else if (e.kind === 'lift') {
      const exercise = { name: e.name, muscles: musclesFor(e.name), sets: e.sets, reps: e.reps, weight: e.weight };
      const id = lifts.get(e.day);
      if (id) store.update('workouts', id, w => ({ exercises: [...w.exercises, exercise] }), quiet);
      else lifts.set(e.day, store.add('workouts', { name: 'Workout', date: e.day, duration: null, notes: '', exercises: [exercise] }, quiet).id);
    } else if (e.kind === 'focus') store.add('sessions', { activity: e.activity, minutes: e.minutes, date: e.day }, quiet);
    else if (e.kind === 'book') store.update('books', e.id, b => ({ pagesRead: e.page, ...(b.pages && e.page >= b.pages && { status: 'finished', finishedAt: e.day }) }), quiet);
    else if (e.kind === 'done') { if (store.find('tasks', e.id)?.status !== 'done') completeTask(store, e.id, e.day && e.day !== dateKey(new Date()) ? { at: new Date(`${e.day}T12:00`), day: e.day } : {}); }
    else if (e.kind === 'water') addWater(store, e.day, e.ml);
    else if (e.kind === 'weight') store.add('weights', { date: e.day, weight: e.weight, bodyFat: null, note: '' }, quiet);
    else if (e.kind === 'meal') store.add('meals', { name: e.name, type: e.type, date: e.day, calories: e.calories, protein: e.protein, carbs: e.carbs, fat: e.fat, grams: e.grams, per100: e.per100, ...(e.servings && { servings: e.servings }) }, quiet);
    else if (e.kind === 'workout') store.add('workouts', { name: e.name, date: e.day, duration: e.duration, notes: e.notes, exercises: [] }, quiet);
    else if (e.kind === 'note') store.add('notes', { title: '', body: e.body, tags: [], pinned: false }, quiet);
    else if (e.kind === 'mood') saveEntry(store, e.day, { mood: e.mood }, quiet);
    else if (e.kind === 'journal') { const old = entryFor(s.notes, e.day)?.body?.trimEnd(); saveEntry(store, e.day, { body: old ? `${old}\n\n${e.body}` : e.body }, quiet); }
    else if (e.kind === 'sleep') {
      const night = s.sleeps.find(x => x.date === e.day);
      const record = { date: e.day, hours: e.hours, bed: e.bed, up: e.up, rested: e.rested || night?.rested || null };
      night ? store.update('sleeps', night.id, record, quiet) : store.add('sleeps', { ...record, note: '' }, quiet);
    } else if (e.kind === 'habit') store.update('habits', e.id, h => (goalOf(h) > 1 ? setCount(h, e.day, countOn(h, e.day) + e.amount) : setDone(h, e.day, true)), quiet);
  }
  store.setSettings({}); // everything above was silent: now tell the pages, reminders and widgets once
  const after = store.state;
  return () => {
    for (const name of COLLECTIONS) {
      if (before[name] === after[name]) continue;
      const old = new Map(before[name].map((item, index) => [item.id, { item, index }]));
      for (const item of after[name]) {
        const was = old.get(item.id);
        if (was?.item === item) continue;
        store.remove(name, item.id, quiet);
        if (was) store.restore({ name, ...was });
      }
    }
    store.setSettings({});
  };
}
