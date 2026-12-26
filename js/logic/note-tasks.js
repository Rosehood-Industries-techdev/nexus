// Tasks written in a note: which lines are tasks, when they are for, and how they stay linked to the task list.
import { addDays, dateKey, parseKey } from '../util.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = DAYS.join('|');
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const PARTS = { morning: '09:00', afternoon: '14:00', evening: '18:00', night: '20:00' };
const MORNING = '09:00'; // for a task with a day but no time

const two = n => String(n).padStart(2, '0');
const clock = at => `${two(at.getHours())}:${two(at.getMinutes())}`;

/** Takes the day and the time out of a line: "Call Sam tomorrow at 5pm" gives { title: 'Call Sam', day, time }. `at` is a moment such as "in 2 hours". */
export function readWhen(text, now = new Date()) {
  const today = dateKey(now);
  let rest = ` ${text} `;
  let day = null, time = null, part = null, repeat = 'none', bare = false;
  /** Runs `use` on the first match and cuts it out, unless `use` returns false. */
  const take = (pattern, use) => {
    const m = rest.match(pattern);
    if (!m || use(m) === false) return false;
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    return true;
  };

  let at = null;
  take(/\s(?:in|after) (an?|one|two|three|\d{1,3}) (minutes?|mins?|hours?|hrs?)\b(?: from now)?/i, m => {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3 }[m[1].toLowerCase()] ?? Number(m[1]);
    at = new Date(now.getTime() + n * (/^m/i.test(m[2]) ? 60_000 : 3_600_000));
  });
  if (at) return { title: tidy(rest, text), day: dateKey(at), time: clock(at), repeat };

  const lead = '\\s(?:(?:at|by|before|around|@) ?)?';
  const setTime = (h, m, half) => {
    h = Number(h); m = Number(m || 0);
    if (half) { if (h < 1 || h > 12) return false; h = (h % 12) + (/^p/i.test(half) ? 12 : 0); }
    if (h > 23 || m > 59) return false;
    time = `${two(h)}:${two(m)}`;
    return true;
  };
  take(new RegExp(`${lead}(\\d{1,2})(?:[:.](\\d{2}))? ?([ap])\\.?m\\b\\.?`, 'i'), m => setTime(m[1], m[2], m[3]))
    || take(new RegExp(`${lead}([01]?\\d|2[0-3])[:h]([0-5]\\d)\\b`, 'i'), m => { bare = m[1].length === 1 && Number(m[1]) > 0; return setTime(m[1], m[2]); })
    || take(new RegExp(`${lead}(noon|midday)\\b`, 'i'), () => setTime(12))
    // "at 5" alone, but not "at 5 Main Road".
    || take(new RegExp(`\\s(?:at|by|before|around) (\\d{1,2})(?: o.?clock)?(?=\\s*(?:[,.!?;]|$)|\\s+(?:on|today|tonight|tomorrow|this|next|in the|every|${DAY})\\b)`, 'i'), m => { bare = Number(m[1]) < 13; return setTime(m[1]); });

  take(/\severy ?day\b|\sdaily\b/i, () => { repeat = 'daily'; });
  const weekday = name => { day = addDays(today, (DAYS.indexOf(name.toLowerCase()) - now.getDay() + 7) % 7); };
  take(new RegExp(`\\severy (${DAY})\\b`, 'i'), m => { repeat = 'weekly'; weekday(m[1]); });
  day
    || take(/\s(?:by |for )?(?:the )?day after tomorrow\b/i, () => { day = addDays(today, 2); })
    || take(/\s(?:by |before |for )?tomorrow\b/i, () => { day = addDays(today, 1); })
    || take(/\s(?:by |for )?tonight\b/i, () => { day = today; part = 'night'; })
    || take(/\s(?:by |for )?today\b/i, () => { day = today; })
    || take(/\sin (\d{1,3}|a|two|three) (days?|weeks?)\b/i, m => { day = addDays(today, ({ a: 1, two: 2, three: 3 }[m[1].toLowerCase()] ?? Number(m[1])) * (/^w/i.test(m[2]) ? 7 : 1)); })
    || take(/\snext week\b/i, () => { day = addDays(today, 7); })
    || take(/\s(?:on |by |before |for )?(20\d\d-\d\d-\d\d)\b/, m => setDate(m[1].slice(0, 4), m[1].slice(5, 7), m[1].slice(8)))
    || take(new RegExp(`\\s(?:on |by |before |for )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b\\.?(?: (20\\d\\d)\\b)?`, 'i'), m => setDate(m[3], monthOf(m[2]), m[1]))
    || take(new RegExp(`\\s(?:on |by |before |for )?(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (20\\d\\d)\\b)?`, 'i'), m => setDate(m[3], monthOf(m[1]), m[2]))
    || take(/\s(?:on|by|before|for) (\d{1,2})\/(\d{1,2})(?:\/(20\d\d))?(?!\d)/, m => setDate(m[3], m[2], m[1]))
    || take(new RegExp(`\\s(?:on|by|before|for|this|next) (${DAY})\\b|\\s(${DAY})(?=\\s*(?:[,.!?;]|$)|\\s+(?:morning|afternoon|evening|night)\\b)`, 'i'), m => { weekday(m[1] || m[2]); });
  take(/\s(?:this |in the |at )(morning|afternoon|evening|night)\b/i, m => { part = m[1].toLowerCase(); }) || (day && take(/\s(morning|afternoon|evening|night)\b/i, m => { part = m[1].toLowerCase(); }));

  function monthOf(name) { return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1; }
  /** Without a year: this year, or next year once the day has passed. */
  function setDate(year, month, date) {
    let key = `${year || now.getFullYear()}-${two(month)}-${two(date)}`;
    if (dateKey(parseKey(key)) !== key) return false;
    if (!year && key < today) key = `${now.getFullYear() + 1}${key.slice(4)}`;
    day = key;
    return true;
  }

  if (time && bare) {
    const hour = Number(time.slice(0, 2));
    // "at 5" is the afternoon and "at 9" the morning, unless the line or the clock says otherwise.
    const later = part ? part !== 'morning' && hour < 12 : hour < 7 && hour > 0 || ((!day || day === today) && hour < 12 && time <= clock(now));
    if (later) time = `${two(hour + 12)}${time.slice(2)}`;
  }
  if (!time && part) time = PARTS[part];
  if (time && !day) day = time > clock(now) ? today : addDays(today, 1);
  // "On Monday at 8", said on a Monday at 9, is next week.
  if (time && day === today && time <= clock(now) && new RegExp(`\\b(?:${DAY})\\b`, 'i').test(text)) day = addDays(day, 7);
  if (repeat === 'daily' && !day) day = today;
  return { title: tidy(rest, text), day, time, repeat };
}

function tidy(rest, whole) {
  const title = rest.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '');
  const text = title || whole.trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const BOX = /^\s*(?:[-*]\s*)?\[( |x)?\]\s+(.+)$/i;
const LABEL = /^\s*(?:[-*]\s+)?(?:tasks?|to-?do|to do|reminder)\s*[:–-]\s*(.+)$/i;
const SAID = /^(?:please )?(?:remind me(?:,? (.{1,40}?))?,? to|remember to|(?:don.?t|do not) forget to)\s+(.+)$/i;

/** The words that are the task in a sentence such as "Remind me tomorrow to call Sam", or null. */
function saidTask(sentence) {
  const m = sentence.trim().match(SAID);
  if (!m) return null;
  if (!m[1]) return m[2];
  // "Remind me at five to …" but not "Remind me how to …".
  const when = readWhen(m[1]);
  return (when.day || when.time) && !/[a-z]/i.test(when.title.toLowerCase() === m[1].toLowerCase() ? '' : when.title) ? `${m[2].replace(/[.!?]+$/, '')} ${m[1]}` : null;
}

/** The tasks in a note: checklist lines, "Task: …", and sentences such as "Remind me to …". */
export function taskLines(body) {
  const found = [];
  for (const line of String(body || '').split('\n')) {
    const box = line.match(BOX);
    const label = !box && line.match(LABEL);
    if (box) found.push({ line: box[2].trim(), done: !!(box[1] || '').trim() });
    else if (label) found.push({ line: label[1].trim(), done: false });
    else for (const sentence of line.replace(/^\s*[-*]\s+/, '').split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      const said = saidTask(sentence);
      if (said) found.push({ line: said.trim(), done: false });
    }
  }
  return found;
}

/** Lines that were in a note before Nexus looked at it: they are left alone. */
export const oldLinks = body => taskLines(body).map(l => ({ ...l, id: null }));

/** One to one and a half hours from now, on the half hour. In the small hours it waits until seven. */
export function soonAfter(now = new Date()) {
  const step = 30 * 60_000;
  const at = new Date(Math.ceil((now.getTime() + 2 * step) / step) * step);
  if (at.getHours() < 6) at.setHours(7, 0, 0, 0);
  return { day: dateKey(at), time: clock(at) };
}

/** The day and reminder time for a line. Without a time: soon, or in the morning when it is for another day. */
export function taskFrom(line, now = new Date()) {
  const { title, day, time, repeat } = readWhen(line, now);
  if (time) return { title, due: day, remindAt: time, repeat };
  if (day && day !== dateKey(now)) return { title, due: day, remindAt: MORNING, repeat };
  const soon = soonAfter(now);
  return { title, due: soon.day, remindAt: soon.time, repeat };
}

const words = text => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
/** Whether one line looks like an edited version of the other. */
function alike(a, b) {
  const one = words(a), other = words(b);
  const shared = [...one].filter(w => other.has(w)).length;
  return shared > 0 && (shared / new Set([...one, ...other]).size >= 0.5 || shared === Math.min(one.size, other.size));
}

/**
 * What to do after a note changed. `links` are the lines seen before: { line, id, done }, with the id of their task.
 * Returns { links, add, change, finish, reopen }. A link in `add` gets its id once the task exists.
 * A line that is gone leaves its task alone, and a task deleted from the list does not come back.
 */
export function compareNote(links, body, now = new Date()) {
  const left = [...links];
  const lines = taskLines(body);
  const pick = test => { const i = left.findIndex(test); return i < 0 ? null : left.splice(i, 1)[0]; };
  const matched = lines.map(l => pick(old => old.line === l.line));
  lines.forEach((l, i) => { matched[i] ||= pick(old => alike(old.line, l.line)); });
  const result = { links: [], add: [], change: [], finish: [], reopen: [] };
  lines.forEach((l, i) => {
    const old = matched[i];
    const link = { ...l, id: old?.id ?? null };
    result.links.push(link);
    if (!old) { if (!l.done) result.add.push({ link, task: taskFrom(l.line, now) }); return; }
    if (!link.id) return;
    if (old.line !== l.line) {
      const { day, time } = readWhen(l.line, now);
      const { title, due, remindAt } = taskFrom(l.line, now);
      result.change.push({ id: link.id, patch: day || time ? { title, due, remindAt } : { title } });
    }
    if (old.done !== l.done) result[l.done ? 'finish' : 'reopen'].push(link.id);
  });
  return result;
}

/** Ticks the checklist lines whose task was finished, or opened again, in the task list. Returns { body, links }. */
export function tickLines(body, links, tasks) {
  const left = links.map(link => ({ ...link }));
  const next = String(body || '').split('\n').map(line => {
    const box = line.match(BOX);
    const link = box && left.find(l => !l.used && l.line === box[2].trim());
    if (!link) return line;
    link.used = true;
    const task = link.id && tasks.find(t => t.id === link.id);
    if (!task) return line;
    const done = task.status === 'done';
    if (done === link.done) return line;
    link.done = done;
    return line.replace(/\[[ x]?\]/i, done ? '[x]' : '[ ]');
  }).join('\n');
  return { body: next, links: left.map(({ used, ...link }) => link) };
}
