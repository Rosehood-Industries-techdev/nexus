// Turns a plan, spoken or written in one go, into small tasks on their own days:
// "So Wednesday I have maths, a bag exercise and a reading of 10 pages. Then Thursday …"
// Speech comes with odd full stops and capitals, so the words count more than the punctuation.
import { addDays, dateKey, parseKey, weekStart } from '../util.js';
import { readWhen, soonAfter } from './note-tasks.js';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY = DAYS.join('|');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:january|february|march|april|may|june|july|august|september|october|november|december)';
const TH = '(?:st|nd|rd|th)';
const PART = '(?:\\s+(?:in the\\s+)?(morning|afternoon|evening|night))?';

/** Words that name a piece of work, so what stands around "and" is a task of its own: "maths and a reading", not "bread and butter". */
const WORK = /\b(?:exercises?|workouts?|training|practice|drills?|sparring|footwork|cardio|run|running|jog|walk|swim|gym|yoga|stretching|readings?|pages?|chapters?|stud(?:y|ies|ying)|revision|homework|assignments?|essays?|exams?|tests?|quiz|lectures?|class(?:es)?|lessons?|courses?|modules?|tutorials?|sessions?|meetings?|appointments?|calls?|reports?|projects?|presentations?|shifts?|cleaning|laundry|washing|shopping|cooking)\b/i;
const VERB = /^(?:to\s+)?(?:buy|call|phone|text|email|e-mail|send|pay|book|clean|wash|fix|finish|start|write|read|study|practi[sc]e|go|get|fetch|pick up|drop|take|make|do|cook|plan|prepare|pack|visit|meet|check|order|return|submit|print|sign|renew|cancel|update|review|train|run|walk|water|feed|tidy|sort|move|bring|collect|learn|revise|watch|complete|apply|register|charge)\b/i;
const FILLER = /\b(?:u+m+|u+h+|e+r+m*|you know|i mean|basically|like i said)\b,?\s*/gi;
const LEAD = /^(?:[\s,.;:–-]+|(?:and|then|so|also|plus|but|okay|ok|well|as well as|along with|in|on|with|another|an?|the)\s+|(?:it|that|there)(?:'s|’s| is| are| will be)\s+|(?:i|we)(?:'m|’m| am| are)\s+(?:going to|doing|having)\s+|(?:i|we)(?:'ll|’ll| will| need to| must| should| want to)\s+(?:be doing\s+|do\s+|have\s+)?|(?:i|we)(?:'ve| have| had)?(?: got)?(?: to)?\s+(?:do\s+)?|(?:need to|have to|must|should)\s+)/i;
/** Telling, not planning: "Monday was long". */
const STORY = /^(?:was|were|is|are|am|went|met|saw|felt|slept|missed|did|didn't|had|got|been|feel|think)\b/i;
const TAIL = /(?:[\s,.;:!?–-]+|\s(?:and|then|so|on|also|as well|with|or|but))$/i;
/** From here on it is talk about the plan, not part of it. */
const CLOSING = /(?:,?\s*\b(?:and|so)\s+)?\b(?:that|this|it)(?:'s|’s| is| was| would be| will be| should be)\s+(?:it\b|all\b|everything|the end|about it|the plan|my (?:week|plan)).*$/is;

const trimAll = (text, pattern) => { let last; do { last = text; text = text.replace(pattern, ''); } while (text !== last); return text; };
const count = text => (text.match(/[\p{L}\p{N}]+/gu) || []).length;

/** The first day of the plan's week, from "the week of 21 December" and the like, or null. "The week after the 21st" starts the day after it. */
function findWeek(text, today) {
  const patterns = [
    new RegExp(`\\bweek (after|of|from|starting|beginning)(?: on)? (?:monday,? )?(?:the )?(\\d{1,2})${TH}?(?: of)?(?: (${MONTH}))?`, 'gi'),
    new RegExp(`\\b()(\\d{1,2})${TH} week(?: (?:of|in) (${MONTH}))?`, 'gi'),
  ];
  const found = patterns.flatMap(p => [...text.matchAll(p)]).sort((a, b) => a.index - b.index);
  if (!found.length) return null;
  const name = found.map(m => m[3]).find(Boolean);
  const [, how, date] = found.at(-1);
  const now = parseKey(today);
  const month = name ? MONTHS.indexOf(name.slice(0, 3).toLowerCase()) : now.getMonth();
  const at = new Date(now.getFullYear(), month, Number(date));
  if (at.getDate() !== Number(date)) return null;
  // In December, "the week of 4 January" is next year's.
  if ((now - at) / 86_400_000 > 180) at.setFullYear(at.getFullYear() + 1);
  return weekStart(addDays(dateKey(at), how?.toLowerCase() === 'after' ? 1 : 0));
}

// Lines of a written schedule: "Reflex - 2 Jan - 19:00", "04:40 | Run", "Sat 2 January: Case study".
// The day and the time say that it is something to do, so the words themselves can be anything.
const SHORT_MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const SHORT_DAY = `(?:${DAY}|mon|tues?|wed|thurs?|thu|fri|sat|sun)`;
const DATE = `(?:${SHORT_DAY}\\.?,?\\s+)?(?:(?<d1>\\d{1,2})${TH}?(?:\\s+of)?\\s+(?<m1>${SHORT_MONTH})\\b\\.?(?:,?\\s+(?<y1>20\\d\\d))?|(?<m2>${SHORT_MONTH})\\.?\\s+(?<d2>\\d{1,2})${TH}?(?![\\d:])(?:,?\\s+(?<y2>20\\d\\d))?|(?<y3>20\\d\\d)-(?<m3>\\d\\d)-(?<d3>\\d\\d)|(?<d4>\\d{1,2})/(?<m4>\\d{1,2})(?:/(?<y4>20\\d\\d))?)`;
const CLOCK = '(?:\\d{1,2}[:h]\\d{2}(?:\\s?[ap]\\.?m\\b\\.?)?|\\d{1,2}(?:\\.\\d{2})?\\s?[ap]\\.?m\\b\\.?)';
const CLOCKS = `(?:at\\s+|from\\s+)?(?<clock>${CLOCK})(?:\\s*(?:[-–—]|to|until)\\s*${CLOCK})?`;
const MARK = '[-–—|,;:]';
const ends = token => ({
  end: new RegExp(`(?:^|(?<gap>\\s*${MARK}\\s*|\\s+))(?:on\\s+)?${token}[\\s.,;|]*$`, 'i'),
  start: new RegExp(`^[\\s|]*(?:on\\s+)?${token}(?:(?<gap>\\s*${MARK}\\s*|\\s+)|$)`, 'i'),
});
const DATE_ENDS = ends(DATE), CLOCK_ENDS = ends(CLOCKS);

function dateOf(g, today) {
  const date = Number(g.d1 || g.d2 || g.d3 || g.d4), year = Number(g.y1 || g.y2 || g.y3 || g.y4) || 0;
  const name = g.m1 || g.m2;
  const month = name ? MONTHS.indexOf(name.slice(0, 3).toLowerCase()) : Number(g.m3 || g.m4) - 1;
  const at = new Date(year || parseKey(today).getFullYear(), month, date);
  if (at.getDate() !== date || at.getMonth() !== month) return null;
  // Without a year: the nearest one, so a list written in December can run into January.
  const away = (at - parseKey(today)) / 86_400_000;
  if (!year && Math.abs(away) > 183) at.setFullYear(at.getFullYear() + (away < 0 ? 1 : -1));
  return dateKey(at);
}

/** The parts of a schedule line: { title, day, time, marked, first }, or null. `marked`: with a dash or the like. `first`: it starts with the day. */
function scheduleLine(line, now, fullClock) {
  let rest = line.replace(/\*\*/g, '').trim(), day = null, time = null, marked = false, first = false;
  for (let again = true; again;) {
    again = false;
    for (const side of ['end', 'start']) {
      const date = !day && rest.match(DATE_ENDS[side]);
      const key = date && dateOf(date.groups, dateKey(now));
      const clock = !key && !time && rest.match(CLOCK_ENDS[side]);
      const text = clock && clock.groups.clock;
      // "4:40" in a list that also says 19:00 or 05:10 is early in the morning.
      const read = text && readWhen(`x at ${fullClock && /^\d[:h]/.test(text) && !/m/i.test(text) ? `0${text}` : text}`, now).time;
      const m = key ? date : read ? clock : null;
      if (!m) continue;
      if (key) { day = key; first = side === 'start'; } else time = read;
      marked ||= new RegExp(MARK).test(m.groups.gap || '');
      rest = side === 'end' ? rest.slice(0, m.index) : rest.slice(m[0].length);
      again = true;
      break;
    }
  }
  if (!day && !time) return null;
  return { title: trimAll(rest, new RegExp(`^(?:\\s|${MARK})+|(?:\\s|${MARK})+$`)), day, time, marked, first };
}

/** Sentences, not lines of a list: "We met on 2 January at 10:00". */
const PROSE = /^(?:i|we|it|he|she|they|you|there|this|that)\b|[.!?]\s|[,;]|\band\b/i;
const isEntryLine = s => !!s && /\p{L}/u.test(s.title) && count(s.title) <= 12 && (s.marked ? !/^(?:i|we|he|she|they)\b/i.test(s.title) : !PROSE.test(s.title) && count(s.title) <= 6);
const hasFullClock = text => /(?:^|[^\d:])(?:0\d|1[3-9]|2[0-3])[:h]\d\d\b/.test(text);
const bare = raw => raw.replace(/^\s*#+\s*/, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/^\[[ x]?\]\s*/i, '');

/** The lines of a note that are plainly a schedule, with a day, a time and a dash between them: [{ line, title, due, remindAt }]. Checklist lines are not in it. */
export function scheduleLines(text, now = new Date()) {
  const full = hasFullClock(String(text || ''));
  return String(text || '').split('\n').filter(raw => !/^\s*(?:[-*]\s*)?\[[ x]?\]/i.test(raw)).flatMap(raw => {
    const s = scheduleLine(bare(raw), now, full);
    return isEntryLine(s) && s.marked && s.day && s.time ? [{ line: raw.trim(), title: capital(s.title), due: s.day, remindAt: s.time }] : [];
  });
}
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

/** Every mention of a day in a line: { index, end, day, part }. `at` remembers the last day, so days run forward through the plan. */
function findDays(line, at) {
  const lead = '(?:\\b(?:and|so|then|or)\\s+)*(?:\\b(?:on|by|for)\\s+)?';
  const pattern = new RegExp([
    `${lead}(?<!\\bevery\\s)\\b(?:(next week|the following week|the week after)(?:\\s+on)?,?\\s+|(this|next|coming)\\s+)?(${DAY})\\b(?!['’]s)${PART}(?:,?\\s+(?:the\\s+)?(\\d{1,2})${TH}(?:\\s+(?:of\\s+)?${MONTH})?)?`,
    `${lead}\\b(today|tonight|tomorrow|the day after tomorrow)\\b${PART}`,
    `${lead}(?:the\\s+)?\\b(\\d{1,2})${TH}?(?:\\s+of)?\\s+(${MONTH})\\b`,
    `${lead}\\b(${MONTH})\\s+(\\d{1,2})${TH}?\\b`,
  ].join('|'), 'gi');
  const found = [];
  for (const m of line.matchAll(pattern)) {
    const [, nextWeek, , weekday, part1, , relative, part2, date1, month1, month2, date2] = m;
    let day;
    if (weekday) {
      const n = DAYS.indexOf(weekday.toLowerCase());
      if (nextWeek) {
        const base = addDays(weekStart(at.week || at.today), 7);
        const from = at.day && weekStart(at.day) > base ? weekStart(at.day) : base;
        day = addDays(from, n);
        if (at.day && day < at.day) day = addDays(day, 7);
      } else if (at.day) day = addDays(at.day, (n - DAYS.indexOf(dayName(at.day)) + 7) % 7);
      else if (at.week) day = addDays(at.week, n);
      else day = addDays(at.today, (n - DAYS.indexOf(dayName(at.today)) + 7) % 7);
    } else if (relative) day = addDays(at.today, { today: 0, tonight: 0, tomorrow: 1 }[relative.toLowerCase()] ?? 2);
    else {
      const date = new Date(parseKey(at.today).getFullYear(), MONTHS.indexOf((month1 || month2).slice(0, 3).toLowerCase()), Number(date1 || date2));
      if (date.getDate() !== Number(date1 || date2)) continue;
      if ((parseKey(at.today) - date) / 86_400_000 > 180) date.setFullYear(date.getFullYear() + 1);
      day = dateKey(date);
    }
    at.day = day;
    const clock = line.slice(m.index + m[0].length).match(/^,?\s+(?:at|by|around)\s+\d{1,2}(?:[:.h]\d{2})?(?:\s?[ap]\.?m\b\.?)?(?!\s*[\w])|^,?\s+(?:at|by|around)\s+\d{1,2}(?:[:.h]\d{2}|(?:[:.]\d{2})?\s?[ap]\.?m\b\.?)/i)?.[0] || '';
    found.push({ index: m.index, end: m.index + m[0].length + clock.length, clock: clock.replace(/^,?\s+/, ''), day, part: (part1 || part2 || (relative?.toLowerCase() === 'tonight' ? 'night' : '')).toLowerCase() });
  }
  return found;
}
const dayName = key => DAYS[(parseKey(key).getDay() + 6) % 7];

/** Cuts the words for one day into tasks. */
function pieces(text) {
  const clean = text.replace(CLOSING, '').replace(FILLER, '').replace(/\b[a-z]{1,3}-(?=[A-Z])/g, '').replace(/\s+/g, ' ');
  const cut = clean
    .replace(/([.!?;])\s+/g, '\n')
    .replace(/,?\s+(?:as well as|along with|and then|and also|then)\s+/gi, '\n')
    .split('\n').flatMap(splitList).flatMap(splitCapitals);
  return cut.map(tidy).filter(t => t && count(t) > 0 && !STORY.test(t) && !/^(?:i|it|a|the|have|and|nothing|free|rest day|off)$/i.test(t));
}

/** "A bag exercise, maths and a reading" is three, "bread, milk and eggs" is one errand. */
function splitList(text) {
  const parts = text.split(/(\s*,\s*(?:and\s+)?|\s+(?:and|with|plus|&)\s+)/i);
  const list = [parts[0]];
  for (let i = 1; i < parts.length; i += 2) {
    const right = trimAll(parts[i + 1], LEAD);
    const left = list.at(-1);
    const own = VERB.test(right) || (WORK.test(right) && (WORK.test(left) || !/\bwith\b/i.test(parts[i])) && !VERB.test(trimAll(left, LEAD))) || !count(left);
    if (own) list.push(parts[i + 1]); else list[list.length - 1] += parts[i] + parts[i + 1];
  }
  return list;
}

/** A pause in speech often shows only as a capital: "maths studies Bag exercise". */
function splitCapitals(text) {
  const list = [];
  let start = 0;
  for (const m of text.matchAll(/(?<=[a-z0-9]) (?=[A-Z][a-z])/g)) {
    const left = text.slice(start, m.index), right = text.slice(m.index + 1);
    if (WORK.test(left) && WORK.test(right) && count(trimAll(left, LEAD))) { list.push(left); start = m.index + 1; }
  }
  return [...list, text.slice(start)];
}

function tidy(text) {
  const words = trimAll(trimAll(text, LEAD), TAIL).trim();
  // A capital in the middle that is only a pause: "Art history Studies".
  const even = words.replace(/ ([A-Z][a-z]+)\b/g, (all, word) => (WORK.test(word) ? ` ${word.toLowerCase()}` : all));
  return even.charAt(0).toUpperCase() + even.slice(1);
}

/**
 * The tasks in a plan: [{ title, due, remindAt, repeat }], in the order of the plan. `due` can be in the past when the plan says so.
 * With `loose`, lines that name no day count too if they sound like something to do.
 */
export function readPlan(text, now = new Date(), { loose = false } = {}) {
  const today = dateKey(now);
  const all = String(text || '').replace(/[’]/g, "'");
  const at = { today, week: findWeek(all, today), day: null };
  const tasks = [];
  const keep = task => { if (!tasks.some(t => t.title === task.title && t.day === task.day && t.time === task.time)) tasks.push(task); };
  const full = hasFullClock(all);
  const add = (words, day, part, clock) => {
    for (const [i, piece] of pieces(words).entries()) {
      const when = readWhen(clock && !i ? `${piece} ${clock}` : part ? `${piece} in the ${part === 'night' ? 'evening' : part}` : piece, now);
      keep({ title: when.title, day: day || when.day, time: when.time, repeat: when.repeat });
    }
  };
  let heading = null;
  for (const raw of all.split('\n')) {
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/.test(raw);
    const line = bare(raw);
    if (!line.trim()) { continue; }
    const s = scheduleLine(line, now, full);
    if (s?.day && !s.time && (s.first || !s.title) && !isPlainDate(line)) {
      // "Sat 2 Jan" above its tasks, or "2 Jan - maths, a bag exercise".
      at.day = s.day;
      heading = { day: s.day, part: '' };
      if (s.title) add(s.title, s.day, '');
      continue;
    }
    if (isEntryLine(s) && (s.day && (s.time || s.marked) || s.time && s.marked && (heading || loose))) {
      const day = s.day || heading?.day || (s.time > now.toTimeString().slice(0, 5) ? today : addDays(today, 1));
      keep({ title: capital(s.title), day, time: s.time, repeat: 'none' });
      continue;
    }
    const days = findDays(line, at);
    if (!days.length) {
      if (heading) add(line, heading.day, heading.part);
      else if (loose) for (const sentence of line.split(/(?<=[.!?])\s+/)) if (bullet || soundsLikeTask(sentence)) add(sentence, null, '');
      continue;
    }
    const before = line.slice(0, days[0].index);
    const lastWords = line.slice(days.at(-1).end);
    if (count(trimAll(lastWords, TAIL)) === 0 && count(trimAll(before, LEAD)) > 0) {
      // "Call Sam on Monday and buy milk on Tuesday": the day comes last.
      let from = 0;
      for (const d of days) { add(line.slice(from, d.index), d.day, d.part, d.clock); from = d.end; }
    } else {
      // "Buy stamps on Monday and post the letter" is all for Monday, "Call mom. On Monday …" is not.
      const said = before.split(/(?<=[.!?])\s+/);
      said.forEach((sentence, i) => {
        if (!soundsLikeTask(sentence)) return;
        const same = i === said.length - 1 && !/[.!?]\s*$/.test(sentence) ? days[0] : heading;
        add(sentence, same?.day, same?.part);
      });
      days.forEach((d, i) => add(line.slice(d.end, days[i + 1]?.index ?? line.length), d.day, d.part, d.clock));
      heading = days.at(-1);
    }
  }
  const soon = soonAfter(now);
  return tasks.map(({ title, day, time, repeat }) => ({
    title, repeat, due: day || soon.day,
    remindAt: time || (day && day !== today ? '09:00' : soon.time),
    ...(time ? { timed: true } : {}), // the plan itself says when
  }));
}

/** A full month name without a dash is read by findDays, which knows more about sentences: "On 5 January start the course". */
const isPlainDate = line => new RegExp(`\\b${MONTH}\\b`, 'i').test(line) && !new RegExp(`${MARK}`).test(line) && count(line) > 3;

const soundsLikeTask = sentence => /\b(?:i|we) (?:need|have|must|should|want|still have)(?: to)?\s/i.test(sentence) && VERB.test(trimAll(sentence, LEAD)) || VERB.test(trimAll(sentence.trim(), LEAD));

/** Whether one task is really a plan: several things, over more than one day or in a long story. */
export function isPlan(text, now = new Date()) {
  const tasks = readPlan(text, now);
  return tasks.length > 1 && (new Set(tasks.map(t => t.due)).size > 1 || text.length > 100);
}
