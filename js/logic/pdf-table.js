// Turns the words of a PDF statement, with their places on the page, back into table rows.
// The result has the same shape as a parsed CSV file, so statement.js handles both alike.
import { columnsByName, parseAmount, parseDate } from './statement.js';
import { addDays, todayKey } from '../util.js';

const MONEY = ['amount', 'in', 'out', 'fee', 'balance'];
const isMoney = s => /\d[.,]\d{2}(?!\d)/.test(s) && !!parseAmount(s) && !parseDate(s);
const isMark = s => /^(cr|dr|[-+\u2013])$/i.test(s);
const FULL_DATE = /\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})(?!\d)|\d{1,2}[ -]?[A-Za-z]{3,9}[ -,]{0,2}\d{4}/g;
const LEADING_DATE = /^(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{1,2}[ -](?:jan|feb|m[aä]r|mrt|apr|may|mei|jun|jul|aug|sep|o[ck]t|nov|de[cs])[a-z]*(?:[ -]\d{4})?)\s+(\S.*)$/i;

/* ---------- Words to lines ---------- */
/** "-10.00*": the star points to a footnote and is not part of the amount. */
const withoutStar = s => { const plain = s.replace(/\s*\*+$/, ''); return plain !== s && isMoney(plain) ? plain : s; };
/** Fonts whose letters are all equally wide have wide spaces too. Maps each such font to its letter width, relative to its height. */
function evenFonts(items) {
  const fonts = new Map();
  for (const i of items) if (i.font && i.s.trim().length > 2) (fonts.get(i.font) || fonts.set(i.font, []).get(i.font)).push(i);
  const even = new Map();
  for (const [font, list] of fonts) {
    const widths = list.map(i => i.w / i.s.length / i.h);
    if (new Set(list.map(i => i.s)).size > 3 && Math.max(...widths) - Math.min(...widths) < 0.01) even.set(font, widths[0]);
  }
  return even;
}
/** An amount never shares a cell with what stands beside it, except its own sign, currency or thousands ("15 000.00"). */
function apart(before, after) {
  if (isMoney(before)) return !isMark(after);
  return isMoney(after) && !/(^|\s)([A-Z]{1,3}|[$€£]|[-+\u2013])$/.test(before) && !(/(^|\D)\d{1,3}$/.test(before) && /^\d{3}\D/.test(after));
}
/** Joins the pieces of each line into cells: small gaps are spaces, wide ones separate columns. */
function toLines(items, page, spaces = new Map()) {
  const lines = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.findLast(l => Math.abs(l.y - item.y) <= Math.min(l.h, item.h) * 0.45);
    if (line) { line.items.push(item); line.h = Math.max(line.h, item.h); } else lines.push({ page, y: item.y, h: item.h, items: [item] });
  }
  for (const line of lines) {
    const cells = [];
    for (const { s, x, w, font } of line.items.sort((a, b) => a.x - b.x).flatMap(splitWide)) {
      const last = cells.at(-1);
      const gap = last ? x - last.x1 : Infinity;
      // A word space is about a quarter of the letter height.
      if (gap > line.h * Math.max(0.42, (spaces.get(font) || 0) * 1.4) || (gap > line.h * 0.12 && apart(last.s, s))) cells.push({ s: s.trim(), x0: x, x1: x + w });
      else { last.s += (gap > line.h * 0.12 && !/\s$/.test(last.s) ? ' ' : '') + s; last.x1 = Math.max(last.x1, x + w); }
    }
    line.cells = cells.map(c => ({ ...c, s: withoutStar(c.s.replace(/\s+/g, ' ').trim()) })).filter(c => c.s).flatMap(splitDate);
    delete line.items;
  }
  return lines;
}
const part = (cell, from, to) => ({ font: cell.font, s: cell.s.slice(from, to), x: cell.x + (cell.w * from) / cell.s.length, w: (cell.w * (to - from)) / cell.s.length });
/** Some PDFs draw a whole row as one piece of text, padded with spaces. */
function splitWide(item) {
  return [...item.s.matchAll(/\S+(?:\s\S+)*/g)].map(m => part(item, m.index, m.index + m[0].length));
}
function splitDate(cell) {
  const match = cell.s.match(LEADING_DATE);
  if (!match || parseDate(cell.s)) return [cell];
  const middle = cell.x0 + ((cell.x1 - cell.x0) * match[1].length) / cell.s.length;
  return [{ s: match[1], x0: cell.x0, x1: middle }, { s: match[2], x0: middle, x1: cell.x1 }];
}

/* ---------- The table's heading ---------- */
function headingOf(cells) {
  const roles = columnsByName(cells.map(c => c.s));
  const money = ['amount', 'in', 'out'].some(r => roles[r] !== undefined);
  return roles.date !== undefined && money && Object.keys(roles).length >= 3 ? { cells, roles } : null;
}
/** Headings are sometimes stacked over two or three lines ("Money" above "Out"). */
function stack(lines) {
  const cells = [];
  for (const cell of lines.flatMap(l => l.cells)) {
    const above = cells.find(c => c.x0 < cell.x1 && cell.x0 < c.x1);
    if (above) { above.s += ` ${cell.s}`; above.x0 = Math.min(above.x0, cell.x0); above.x1 = Math.max(above.x1, cell.x1); } else cells.push({ ...cell });
  }
  return cells.sort((a, b) => a.x0 - b.x0);
}
function findHeading(lines, at) {
  const near = n => lines.slice(at, at + n).every((l, i, all) => l.page === all[0].page && (!i || l.y - all[i - 1].y < l.h * 2)) && lines.slice(at, at + n);
  // Take the reading that names the most columns; the simplest one wins a draw.
  return [1, 2, 3].map(n => { const set = near(n); const heading = set && !set.some(l => l.cells.some(c => isMoney(c.s))) && headingOf(stack(set)); return heading && { ...heading, size: n }; })
    .filter(Boolean).sort((a, b) => Object.keys(b.roles).length - Object.keys(a.roles).length || a.size - b.size)[0] || null;
}

/* ---------- Which column a cell belongs to ---------- */
function columnFor(cell, { cells: heads, roles }, h) {
  const money = MONEY.map(r => roles[r]).filter(i => i !== undefined);
  const distance = i => Math.min(Math.abs(cell.x0 - heads[i].x0), Math.abs(cell.x1 - heads[i].x1), Math.abs(cell.x0 + cell.x1 - heads[i].x0 - heads[i].x1) / 2);
  const nearest = [...money].sort((a, b) => distance(a) - distance(b))[0];
  const others = heads.map((_, i) => i).filter(i => !money.includes(i));
  const inText = others.filter(i => heads[i].x0 <= cell.x0 + h).at(-1) ?? others[0];
  if (!isMoney(cell.s) && !isMark(cell.s)) return inText;
  // An amount inside a description ("USD 12.50") sits well away from every money heading.
  const overlaps = heads[nearest].x0 - h * 2 < cell.x1 && cell.x0 < heads[nearest].x1 + h * 2;
  return overlaps || distance(nearest) < distance(inText) ? nearest : inText;
}

/** A long description can run into the next text column with only a space between them. Cuts it where that column starts. */
function cutAtColumns(cell, { cells: heads, roles }, others) {
  if (isMoney(cell.s) || cell.x1 <= cell.x0) return [cell];
  const next = heads.map((c, i) => ({ x: c.x0, i })).filter(({ x, i }) => i === roles.category && x > cell.x0 && x < cell.x1).sort((a, b) => a.x - b.x)[0];
  if (!next || others.some(o => o !== cell && Math.abs(o.x0 - next.x) < 12)) return [cell];
  const wide = (cell.x1 - cell.x0) / cell.s.length;
  const expected = (next.x - cell.x0) / wide;
  const spaces = [...cell.s.matchAll(/ /g)].map(m => m.index).sort((a, b) => Math.abs(a + 1 - expected) - Math.abs(b + 1 - expected));
  if (!spaces.length || Math.abs(spaces[0] + 1 - expected) > 4) return [cell];
  return [{ s: cell.s.slice(0, spaces[0]).trim(), x0: cell.x0, x1: next.x - wide }, { s: cell.s.slice(spaces[0]).trim(), x0: next.x, x1: cell.x1 }];
}

/* ---------- Dates without a year ---------- */
function yearFinder(lines, today) {
  const text = lines.map(l => l.cells.map(c => c.s).join(' '));
  const datesIn = s => (s.match(FULL_DATE) || []).map(d => parseDate(d.trim())).filter(d => d && d <= addDays(today, 7));
  // "25 November 2026 to 24 December 2026" says it best; otherwise the latest date in the document.
  const range = text.map(s => (/\b(to|tot|period|until)\b|\s[-\u2013]\s/i.test(s) ? datesIn(s) : [])).find(d => d.length >= 2);
  const end = range ? range.sort().at(-1) : text.flatMap(datesIn).sort().at(-1) || today;
  return (first, second, order) => {
    const [d, m] = order === 'md' ? [second, first] : [first, second];
    for (const year of [Number(end.slice(0, 4)), Number(end.slice(0, 4)) - 1]) {
      const date = parseDate(`${d} ${m} ${year}`) || parseDate(`${d}/${m}/${year}`);
      if (date && date <= addDays(end, 3)) return date;
    }
    return null;
  };
}
const SHORT = /^(\d{1,2})[-/ ]?([A-Za-z]{3,9}|(?<=[-/ ])\d{1,2})$/;

/**
 * The "available balance" printed above the payments: what can be spent, without the minimum balance the bank keeps aside.
 * It is the balance on the day of printing, so it only counts if the statement runs up to that day.
 */
export function availableBalance(pages) {
  const text = toLines(pages[0] || [], 0, evenFonts(pages.flat())).map(l => l.cells.map(c => c.s).join(' | ')).join('\n');
  const after = (label, value) => text.match(new RegExp(`\\b${label}\\b[ :|]*(${value})`, 'i'))?.[1];
  const day = label => parseDate(after(label, '\\d[\\d/.-]{7,9}') || '');
  const printed = day('print(?:ed)? date');
  if (!printed || day('to date') !== printed) return null;
  return parseAmount(after('available balance', '[^|\\n]*\\d[.,]\\d{2}(?!\\d)') || '')?.value ?? null;
}

/** Rows of cells, the first one being the heading if the statement has one. */
export function pdfRows(pages, today = todayKey()) {
  const spaces = evenFonts(pages.flat());
  const lines = pages.flatMap((items, page) => toLines(items, page, spaces));
  const withYear = yearFinder(lines, today);

  // "12 04" is month then day at some banks. The order that keeps the dates closest together is the right one.
  const shorts = lines.flatMap(l => l.cells.map(c => c.s.match(SHORT))).filter(m => m && /^\d+$/.test(m[2]));
  const spread = order => {
    const dates = shorts.map(m => withYear(m[1], m[2], order));
    if (dates.includes(null)) return Infinity;
    const sorted = dates.sort();
    return Date.parse(sorted.at(-1)) - Date.parse(sorted[0]);
  };
  const order = shorts.length && spread('md') < spread('dm') ? 'md' : 'dm';
  const readDate = s => {
    if (parseDate(s)) return s;
    const short = String(s || '').match(SHORT);
    return short ? withYear(short[1], short[2], /^\d+$/.test(short[2]) ? order : 'dm') : null;
  };

  const rows = [];
  let heading = null;
  let last = null; // the row a wrapped description would belong to
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const found = findHeading(lines, i);
    // Text just above the table is not part of its heading: wait for the line that does as well by itself.
    const count = h => Object.keys(h?.roles || {}).length;
    if (found?.size > 1 && [1, 2].some(n => n < found.size && count(findHeading(lines, i + n)) >= count(found))) continue;
    if (found && (!heading || found.cells.length === heading.cells.length)) {
      if (!heading) rows.push(found.cells.map(c => c.s));
      heading = found; // each page repeats it, perhaps in a slightly different place
      last = null;
      i += found.size - 1;
      continue;
    }
    if (!heading) continue;
    const { roles } = heading;
    const row = heading.cells.map(() => '');
    for (const cell of line.cells.flatMap(c => cutAtColumns(c, heading, line.cells))) {
      const at = columnFor(cell, heading, line.h);
      row[at] = `${row[at]} ${cell.s}`.trim();
    }
    const textAt = roles.text ?? row.findIndex((_, c) => c !== roles.date && !MONEY.some(r => roles[r] === c));
    const date = readDate(row[roles.date]);
    const hasMoney = MONEY.some(r => roles[r] !== undefined && isMoney(row[roles[r]]));
    if (hasMoney && (date || (last && !row[roles.date] && row[textAt] && !/total|balance|vat|btw/i.test(row[textAt])))) {
      // Some banks print the date only on a day's first line.
      row[roles.date] = date || last.row[roles.date];
      rows.push(row);
      last = { row, y: line.y, page: line.page };
    } else if (last && !hasMoney && !date && row[textAt] && last.page === line.page && line.y - last.y < line.h * 1.9 && row.every((c, at) => !c || at === textAt)) {
      last.row[textAt] = `${last.row[textAt]} ${row[textAt]}`.trim();
      last.y = line.y;
    } else if (line.y - (last?.y ?? 0) > line.h * 4) last = null;
  }
  if (heading) return rows;

  // No heading anywhere: take lines that start with a date and end in amounts.
  const plain = lines.map(l => l.cells.map(c => c.s)).map(cells => ({ date: readDate(cells[0]), cells })).filter(l => l.date && l.cells.length > 2 && isMoney(l.cells.at(-1)));
  const count = Math.max(0, ...plain.map(l => l.cells.length - 1 - l.cells.findLastIndex(c => !isMoney(c))));
  return plain.map(({ date, cells }) => {
    const textEnd = cells.findLastIndex(c => !isMoney(c));
    const amounts = cells.slice(textEnd + 1);
    return [date, cells.slice(1, textEnd + 1).join(' '), ...Array(count - amounts.length).fill(''), ...amounts];
  });
}
