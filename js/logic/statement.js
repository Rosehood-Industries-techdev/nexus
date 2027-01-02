// Reads the rows of a bank statement (a CSV file, or a PDF through pdf-table.js) and compares it with what was logged. Nothing here changes any data.
// Every bank lays its file out differently, so columns are found by their names, or by what is in them.
import { FROM_SAVINGS } from './money.js';
import { daysBetween } from '../util.js';

export const SKIP = 'skip'; // instead of a category: money moved between the user's own accounts
const cents = n => Math.round((Number(n) || 0) * 100);

/* ---------- File to rows ---------- */
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  const start = String.fromCharCode(...bytes.slice(0, 4));
  if (start.startsWith('PK') || start.startsWith('\xD0\xCF')) throw new Error('This is an Excel file. Open it in a spreadsheet app and save it as CSV first.');
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function splitRows(text, delimiter, quotes = true) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim().replace(/^'(.*)'$/, '$1').trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && quotes && !cell.trim()) { quoted = true; cell = ''; } else if (c === delimiter) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  // A quote that never closes swallowed the rest of the file: read it again as plain text.
  if (quoted) return splitRows(text, delimiter, false);
  endRow();
  return rows;
}

export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const sample = clean.split('\n').slice(0, 60).join('\n');
  const score = delimiter => {
    const counts = {};
    for (const row of splitRows(sample, delimiter)) if (row.length > 1) counts[row.length] = (counts[row.length] || 0) + 1;
    return Math.max(0, ...Object.entries(counts).map(([columns, times]) => times * columns));
  };
  const best = [',', ';', '\t', '|'].map(d => [score(d), d]).sort((a, b) => b[0] - a[0])[0];
  return best[0] ? splitRows(clean, best[1]) : [];
}

/* ---------- Dates and amounts ---------- */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const AFRIKAANS = { mrt: 3, mei: 5, okt: 10, des: 12 };

/** Reads a date as YYYY-MM-DD, or null. `order` says how to read 03/04/2026: 'dmy' or 'mdy'. */
export function parseDate(value, order = 'dmy') {
  const s = String(value ?? '').trim();
  let y; let m; let d; let match;
  if ((match = s.match(/^(\d{4})[-/. ]?(\d{2})[-/. ]?(\d{2})(?:[T ].*)?$/))) [, y, m, d] = match.map(Number);
  else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[T ,].*)?$/))) {
    [, d, m, y] = match.map(Number);
    if (order === 'mdy') [d, m] = [m, d];
  } else if ((match = s.match(/^(\d{1,2})[-/ .]*([A-Za-z]{3,9})[-/ .,]*(\d{4}|\d{2})(?:[T ].*)?$/))) {
    d = Number(match[1]);
    y = Number(match[3]);
    const name = match[2].slice(0, 3).toLowerCase();
    m = MONTHS.indexOf(name) + 1 || AFRIKAANS[name];
  } else return null;
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (!m || y < 1990 || y > 2100 || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Reads "R 1 234,56", "(50.00)", "50.00 Dr" and the like. `sign` is -1 or 1 only if the text itself says so. */
export function parseAmount(value) {
  let s = String(value ?? '').trim();
  if (!s) return null;
  let sign = 0;
  const side = s.match(/\s*(dr|cr|dt|kt)\.?$/i);
  if (side) { sign = /^(dr|dt)$/i.test(side[1]) ? -1 : 1; s = s.slice(0, side.index); }
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  s = s.replace(/^([-+\u2212]?)\s*(?:ZAR|R|USD|EUR|GBP|[$€£])\s*/i, '$1').replace(/[\s\u00A0\u202F']/g, '');
  if (/^[-\u2212]|[-\u2212]$/.test(s)) sign = -1;
  else if (/^\+/.test(s)) sign = 1;
  s = s.replace(/^[-+\u2212]|[-+\u2212]$/g, '');
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  // The last separator is the decimal one, unless exactly three digits follow it ("1,234").
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const decimals = last >= 0 && s.length - last - 1 !== 3 ? last : -1;
  const whole = (decimals >= 0 ? s.slice(0, decimals) : s).replace(/[.,]/g, '');
  const number = Number(`${whole || 0}.${decimals >= 0 ? s.slice(decimals + 1) || 0 : 0}`);
  return Number.isFinite(number) ? { value: number * (sign || 1), sign } : null;
}

/* ---------- Finding the columns ---------- */
export const COLUMN_ROLES = { date: 'Date', text: 'Description', amount: 'Amount', in: 'Money in', out: 'Money out', side: 'Debit or credit', fee: 'Fee', balance: 'Balance', category: 'Category' };
// Tried in order, so "Transaction Date" wins over "Posting Date".
const NAMES = {
  date: [/^transaction date$/, /^date$/, /date|datum/],
  text: [/^description$/, /description|beskrywing/, /narrative|details|particulars|memo|payee|reference/],
  side: [/^(debit ?\/ ?credit|credit ?\/ ?debit|dr ?\/ ?cr|cr ?\/ ?dr|type|transaction type)$/],
  in: [/^(money|paid) in$/, /^credits?( amount)?$/, /^deposits?$/],
  out: [/^(money|paid) out$/, /^debits?( amount)?$/, /^withdrawals?$/],
  fee: [/^fees?$/],
  balance: [/balance|saldo/],
  category: [/^category$/, /category|kategorie/],
  amount: [/^(transaction )?amount$/, /amount|bedrag|^value$/],
};
const plain = cell => String(cell).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z/ ]/g, ' ').replace(/\s+/g, ' ').trim();

export function columnsByName(cells) {
  const names = cells.map(plain);
  const columns = {};
  const used = new Set();
  for (const [role, patterns] of Object.entries(NAMES)) {
    for (const pattern of patterns) {
      const i = names.findIndex((name, at) => !used.has(at) && name.length < 40 && pattern.test(name));
      if (i < 0) continue;
      columns[role] = i;
      used.add(i);
      break;
    }
  }
  return columns;
}

function columnsByContent(rows) {
  const width = Math.max(0, ...rows.map(r => r.length));
  const stats = Array.from({ length: width }, (_, i) => {
    const cells = rows.map(r => r[i]).filter(Boolean);
    const share = test => (cells.length ? cells.filter(test).length / rows.length : 0);
    return { i, dates: share(c => parseDate(c)), money: share(c => parseAmount(c) && !parseDate(c)), decimals: share(c => /[.,]\d{1,2}\D*$/.test(c) && parseAmount(c)), letters: cells.reduce((n, c) => n + c.replace(/[^a-z]/gi, '').length, 0) };
  });
  const columns = {};
  const date = stats.filter(s => s.dates > 0.5).sort((a, b) => b.dates - a.dates)[0];
  if (date) columns.date = date.i;
  const free = stats.filter(s => s !== date);
  const decimals = free.filter(s => s.decimals > 0.3);
  const money = decimals.length ? decimals : free.filter(s => s.money > 0.5);
  if (money.length) columns.amount = money[0].i;
  if (money.length > 1) columns.balance = money.at(-1).i;
  const text = free.filter(s => !money.includes(s) && s.letters).sort((a, b) => b.letters - a.letters)[0];
  if (text) columns.text = text.i;
  return columns;
}

/** Works out the layout: { header, first (row the lines start at), columns, order }. Any of it can be corrected. */
export function findLayout(rows) {
  let header = -1;
  let columns = {};
  rows.slice(0, 40).forEach((cells, i) => {
    const found = columnsByName(cells);
    const useful = found.date !== undefined && (found.amount ?? found.in ?? found.out) !== undefined;
    if (useful && Object.keys(found).length > Object.keys(columns).length) { header = i; columns = found; }
  });
  const body = rows.slice(header + 1);
  if (header < 0) columns = columnsByContent(body.filter(r => r.some(c => parseDate(c) || parseDate(c, 'mdy'))));
  // "Debit" and "Credit" columns sometimes hold words, and "Type" columns something unrelated.
  if (columns.side !== undefined && !body.some(r => /^(d|c|dr|cr|debit|credit)$/i.test(r[columns.side] || ''))) delete columns.side;
  const reads = order => body.filter(r => parseDate(r[columns.date], order)).length;
  return { header, first: header + 1, columns, order: reads('mdy') > reads('dmy') ? 'mdy' : 'dmy', flip: false };
}

/* ---------- Rows to statement lines ---------- */
/**
 * Lines are { date, text, amount (negative is money out), fee }, oldest first.
 * `balance` says whether the bank's running balance agrees with them, so missing rows show up.
 */
export function readLines(rows, { first, columns, order, flip }) {
  const get = (row, role) => (columns[role] === undefined ? undefined : row[columns[role]]);
  const entries = [];
  const leftOut = [];
  // Some banks only mark money in ("500.00 Cr"), so an amount without a mark is money out.
  const marks = rows.slice(first).map(r => parseAmount(get(r, 'amount'))?.sign);
  const onlyIn = marks.includes(1) && !marks.includes(-1) && marks.includes(0) && rows.slice(first).some(r => /cr$|kt$/i.test(get(r, 'amount') || ''));
  let signsSeen = columns.in !== undefined || columns.out !== undefined || columns.side !== undefined;
  for (const row of rows.slice(first)) {
    const date = parseDate(get(row, 'date'), order);
    const amount = parseAmount(get(row, 'amount'));
    const moneyIn = parseAmount(get(row, 'in'));
    const moneyOut = parseAmount(get(row, 'out'));
    const fee = Math.abs(parseAmount(get(row, 'fee'))?.value || 0);
    const balance = parseAmount(get(row, 'balance'))?.value;
    let net = 0;
    if (moneyIn || moneyOut) net = Math.abs(moneyIn?.value || 0) - Math.abs(moneyOut?.value || 0);
    else if (amount) {
      net = amount.value;
      if (amount.sign) signsSeen = true;
      else if (onlyIn) net = -Math.abs(net);
      const side = String(get(row, 'side') || '');
      if (/^(d|dr|debit)$/i.test(side)) net = -Math.abs(net);
      else if (/^(c|cr|credit)$/i.test(side)) net = Math.abs(net);
    }
    if (!date || (!net && !fee) || /^(opening|closing|openings|sluitings)[- ]?(balance|saldo)|(brought|carried) forward/i.test(get(row, 'text') || '')) {
      // An opening or closing balance is not a payment, so it is not worth mentioning.
      const unread = !!date && !!get(row, 'text');
      if ((unread || !(balance !== undefined && !amount && !moneyIn && !moneyOut)) && !/balance/i.test(row.join(' '))) leftOut.push(row.filter(Boolean).join(' · '));
      continue;
    }
    entries.push({ date, text: String(get(row, 'text') || '').replace(/\s+/g, ' ').trim() || 'No description', group: String(get(row, 'category') || '').trim(), net, fee, balance });
  }
  if (entries.length > 1 && entries[0].date > entries.at(-1).date) entries.reverse();

  let noSigns = false;
  if (!signsSeen && entries.length) {
    // Every amount is written without a plus or minus. The balance going up or down tells them apart.
    const step = i => cents(entries[i].balance) - cents(entries[i - 1].balance);
    const usable = entries.length > 2 && entries.every(e => e.balance !== undefined);
    const agrees = usable ? entries.slice(1).filter((e, i) => Math.abs(step(i + 1)) === cents(e.net)).length : 0;
    if (usable && agrees >= (entries.length - 1) * 0.8) entries.forEach((e, i) => { if (!i || step(i) < 0) e.net = -Math.abs(e.net); });
    else { noSigns = true; entries.forEach(e => { e.net = -Math.abs(e.net); }); }
  }
  if (flip) entries.forEach(e => { e.net = -e.net; });

  const lines = entries.flatMap(e => [
    ...(e.net ? [{ date: e.date, text: e.text, ...(e.group ? { group: e.group } : {}), amount: cents(e.net) / 100, fee: false }] : []),
    ...(e.fee ? [{ date: e.date, text: `${e.text} (bank fee)`, amount: -cents(e.fee) / 100, fee: true }] : []),
  ]);
  return { lines, leftOut, noSigns, balance: checkBalance(entries) };
}

function checkBalance(entries) {
  const rows = entries.filter(e => e.balance !== undefined);
  if (rows.length < 2 || rows.length < entries.length) return null;
  const breaks = list => list.slice(1).filter((e, i) => cents(list[i].balance) + cents(e.net) - cents(e.fee) !== cents(e.balance)).map(e => e.date);
  // A single day's lines can be newest first even when the days are not.
  const straight = breaks(rows);
  const byDay = Object.values(Object.groupBy ? Object.groupBy(rows, e => e.date) : rows.reduce((g, e) => ({ ...g, [e.date]: [...(g[e.date] || []), e] }), {})).flatMap(day => [...day].reverse());
  const reversed = breaks(byDay);
  const inOrder = straight.length <= reversed.length;
  const last = (inOrder ? rows : byDay).at(-1);
  return { gaps: inOrder ? straight : reversed, closing: { date: last.date, amount: last.balance } };
}

/* ---------- Telling lines apart ---------- */
/** The same line gets the same key in every download, so importing a statement twice adds nothing twice. */
export function withKeys(lines, account) {
  const seen = {};
  const name = account.trim().toLowerCase().replaceAll('|', ' ');
  return lines.map(line => {
    const base = `${line.date}|${cents(line.amount)}|${line.text.toLowerCase()}`;
    seen[base] = (seen[base] || 0) + 1;
    return { ...line, key: `${name}|${base}|${seen[base]}` };
  });
}
/** The date and amount inside a key. A bank's PDF and CSV agree on these, but often word the description differently. */
const dayAndAmount = key => key.split('|').slice(1, 3).join('|');

/** The name of another account this statement was already saved under, if most of its lines are there. */
export function savedUnder(lines, transactions) {
  const tails = new Set(lines.map(l => dayAndAmount(l.key)));
  const mine = lines[0]?.key.split('|')[0];
  const counts = {};
  for (const { bank } of transactions) {
    const name = bank?.split('|')[0];
    if (bank && name !== mine && tails.has(dayAndAmount(bank))) counts[name] = (counts[name] || 0) + 1;
  }
  return Object.keys(counts).find(name => counts[name] > lines.length / 2) || null;
}

/** Keeps the answers of a slow function of one text: pages ask the same about every payment, many times over. */
export function remember(fn) {
  const known = new Map();
  return text => {
    if (known.has(text)) return known.get(text);
    if (known.size >= 20_000) known.clear();
    const result = fn(text);
    known.set(text, result);
    return result;
  };
}

const NOISE = /\b(pos|purchase|purch|card|debit|credit|order|payment|pmt|eft|to|from|at|the|pty|ltd|online|banking|app|ref|no|local|international|za|zaf|rsa|south|africa|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/g;
const words = text => String(text || '').toLowerCase().replace(/[^a-z&' ]/g, ' ').replace(/['&]/g, '').replace(NOISE, ' ').split(/\s+/).filter(w => w.length > 2);
/** "POS PURCHASE CHECKERS SANDTON 4412*1234" and "Checkers Sandton 12 Jan" are the same shop. */
export const shopKey = remember(text => words(text).slice(0, 2).join(' ') || String(text || '').toLowerCase().trim());

/* ---------- Comparing with what was logged ---------- */
const typeOf = line => (line.amount < 0 ? 'expense' : 'income');

/**
 * Sorts every statement line and every logged item in its period into:
 *   saved: already ticked off before      matched: [{ line, tx }] same amount within four days
 *   similar: [{ line, tx }] probably the same, but the amount differs
 *   missing: lines nobody logged          extra: logged, but not on the statement
 * `apart` holds "key>id" pairs the user said are different.
 */
export function compare(lines, transactions, { apart = new Set() } = {}) {
  const account = lines[0]?.key.split('|')[0];
  const keys = new Set(transactions.map(t => t.bank).filter(Boolean));
  // Saved from this same file before, or else from the other kind of file: one saved payment covers one line.
  const inThisFile = new Set(lines.map(l => l.key));
  const spare = {};
  for (const key of keys) if (key.split('|')[0] === account && !inThisFile.has(key)) spare[dayAndAmount(key)] = (spare[dayAndAmount(key)] || 0) + 1;
  const isSaved = new Set(lines.filter(l => keys.has(l.key) || (spare[dayAndAmount(l.key)] || 0) > 0 && spare[dayAndAmount(l.key)]--));
  const saved = lines.filter(l => isSaved.has(l));
  let open = lines.filter(l => !isSaved.has(l));
  let free = transactions.filter(t => !t.bank && !(t.notIn || []).includes(account));
  const shares = (line, tx) => { const a = new Set(words(line.text)); return words(`${tx.note} ${tx.category}`).some(w => a.has(w)); };

  const pair = (test, maxDays) => {
    const options = [];
    for (const line of open) {
      for (const tx of free) {
        const days = Math.abs(daysBetween(line.date, tx.date));
        if (days > maxDays || tx.type !== typeOf(line) || apart.has(`${line.key}>${tx.id}`)) continue;
        const score = test(line, tx);
        if (score !== null) options.push({ line, tx, score: score + days * 10 - (shares(line, tx) ? 15 : 0) });
      }
    }
    const pairs = [];
    const usedLines = new Set();
    const usedTx = new Set();
    for (const { line, tx } of options.sort((a, b) => a.score - b.score)) {
      if (usedLines.has(line) || usedTx.has(tx)) continue;
      usedLines.add(line);
      usedTx.add(tx);
      pairs.push({ line, tx });
    }
    open = open.filter(l => !usedLines.has(l));
    free = free.filter(t => !usedTx.has(t));
    return pairs.sort((a, b) => a.line.date.localeCompare(b.line.date));
  };

  const matched = pair((line, tx) => (cents(tx.amount) === Math.abs(cents(line.amount)) ? 0 : null), 4);
  const similar = pair((line, tx) => {
    const a = Math.abs(cents(line.amount));
    const b = cents(tx.amount);
    const gap = Math.abs(a - b);
    const rounded = (a % 100 === 0 || b % 100 === 0) && gap < 100 && a >= 2000;
    return rounded || gap <= a * 0.02 || (shares(line, tx) && gap <= Math.max(a, b) / 2) ? (gap / Math.max(a, b)) * 100 : null;
  }, 3);
  const from = lines[0]?.date;
  const to = lines.at(-1)?.date;
  const extra = free.filter(t => t.date >= from && t.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  return { saved, matched, similar, missing: open, extra };
}

/* ---------- Moves between the user's own accounts ---------- */
const MOVE_WORD = '(?:transfers?|transf|trans|trf|tfr|xfer|tf|ib payment|moved?|withdrawal|payment|pmt)';
const OWN_PLACE = '(?:my|own|cheque|chq|current|credit card|main|primary|transactional|everyday)';
const OWN_MOVE = new RegExp([
  '\\b(?:own|between|linked) (?:my )?(?:own )?acc(?:oun)?ts?\\b', '\\binter[ -]?acc(?:oun)?t?s?\\b', '\\binternal (?:transfer|trf|tfr)\\b',
  `\\b${MOVE_WORD} (?:to|from|between) (?:my )?${OWN_PLACE}(?: acc(?:oun)?t)?\\b`, `\\b(?:own|cheque|chq|current|main) acc(?:oun)?t ${MOVE_WORD}\\b`,
].join('|'));
// Money coming back out of savings was income when it was first earned. Interest on it is new money.
const POT = '(?:savings?|save ?pocket|goal ?save|money ?market|(?:notice|fixed|call) deposit|\\d+ ?day (?:notice|call)|(?:short|mid|medium|long) term)';
const OUT_OF_POT = new RegExp(`\\b${POT}\\b|\\bnotice transfer received\\b`);
const INTO_POT = new RegExp(`\\b${MOVE_WORD} to (?:my |own )?(?:[a-z]+ )?${POT}\\b|\\bround ?up (?:transfer|trf|savings?)\\b|\\binterest sweep\\b`);
const NEW_MONEY = /\b(interest|int|dividends?|bonus|reward|cash ?back|salary|salaris|wages?)\b/;
/** How to file the user's own money moving, going by its description: into savings, out of savings, or not at all. Null for other payments. */
export function ownMove(text, type) {
  const s = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  if (type === 'expense' && INTO_POT.test(s)) return 'Savings';
  if (NEW_MONEY.test(s)) return null;
  if (type === 'income' && OUT_OF_POT.test(s)) return FROM_SAVINGS;
  return OWN_MOVE.test(s) ? SKIP : null;
}
/** The other half of the move, if the other account's statement is in Nexus too. */
const otherHalf = (line, transactions) => transactions.some(t => t.bank && t.bank.split('|')[0] !== line.key.split('|')[0] && t.type !== typeOf(line)
  && cents(t.amount) === Math.abs(cents(line.amount)) && Math.abs(daysBetween(t.date, line.date)) <= 1 && /\b(transfer|trf|tfr|savings?|own|inter)/i.test(`${t.note} ${t.category} ${line.text}`));

/** Payments in Nexus that are the user's own money moving but were filed as something else, unless they chose that. */
export const misfiledMoves = (transactions, rules) => {
  const kept = new Set(rules.filter(r => r.category !== SKIP).map(r => r.key));
  return transactions.map(tx => ({ tx, as: ownMove(tx.note, tx.type) })).filter(({ tx, as }) => as && as !== tx.category && !kept.has(`${tx.type}|${shopKey(tx.note)}`));
};

/* ---------- Suggesting a category ---------- */
export const HINTS = [
  ['Bank fees', /\b(fees?|service charge|monthly charge|admin charge|bank charges?)\b/],
  // Before the shops: "ATM WITHDRAWAL SPAR" is cash, not groceries.
  ['Cash', /\b(cash withdrawals?|(atm|autobank|cash) (cash )?(withdrawals?|wdl|w\/d)|withdrawals?)\b/],
  ['Dining', /\b(uber ?eats|mr ?d( food)?|kfc|nando'?s?|steers|debonairs|mcdonald'?s?|spur|wimpy|ocean basket|roman'?s|burger|pizza|coffee|cafe|vida e|starbucks|restaurant|bootlegger|kauai)\b/],
  ['Groceries', /\b(checkers|shoprite|pick ?n ?pay|pnp|woolworths|spar|superspar|kwikspar|food lover'?s|boxer|usave|makro|sixty ?60|tesco|aldi|lidl|walmart|supermarket|butcher\w*|slaghuis)\b/],
  ['Transport', /\b(uber|bolt|engen|shell|sasol|bp|caltex|totalenergies|astron|petrol|fuel|garage|gautrain|parking|e-?toll|sanral|myciti|prasa)\b/],
  ['Utilities', /\b(eskom|prepaid elec\w*|electricity|city power|municipal\w*|water|vodacom|vodapay|mtn|telkom|cell ?c|rain|afrihost|webafrica|vumatel|airtime|data bundle|fibre)\b/],
  ['Subscriptions', /\b(netflix|showmax|spotify|dstv|multichoice|youtube|apple\.com|icloud|google one|disney|audible|amazon prime|microsoft|adobe)\b/],
  ['Health', /\b(clicks|dis-?chem|pharmacy|doctor|dr|dentist|hospital|medical|discovery health|bonitas|virgin active|planet fitness|gym)\b/],
  ['Housing', /\b(rent|bond|home loan|levy|levies)\b/],
  ['Shopping', /\b(takealot|amazon|mr ?price|pep|ackermans|truworths|foschini|edgars|h&m|zara|game|builders|leroy merlin|incredible|superbalist|shein|temu)\b/],
  ['Entertainment', /\b(ster-?kinekor|nu ?metro|steam|playstation|xbox|computicket|ticketmaster|webtickets)\b|\bliquo/],
  ['Education', /\b(school|university|unisa|college|tuition|udemy|coursera)\b/],
  ['Travel', /\b(flysafair|airlink|lift airline|saa|airbnb|booking\.com|hotel|lodge)\b/],
  ['Crypto', /\b(luno|valr|binance|coinbase|bitcoin|btc|crypto\w*)\b/],
  // Only in a payment to someone, as shops use these words too.
  ['Family', /\b(payment|pay|payshap|transfer|trf|eft|send|sent)\b.*\b(ouma|oupa|gogo|mkhulu|mom|mum|mama|mamma|dad|daddy|papa|granny|grandma|grandpa|sister|brother|family|allowance|pocket money)\b/],
  ['Savings', /\b(savings?|easy ?equities|satrix|investment|unit trust|tfsa)\b/],
];
const INCOME_HINTS = [
  ['Salary', /\b(salary|salaris|payroll|wages?)\b/],
  ['Investments', /\b(interest|dividend)\b/],
];

// The bank's own category names, in Nexus's words. Vague ones ("Transfer", "Uncategorised") are left to the shop name.
const BANK_GROUPS = [
  ['Bank fees', /fees?\b|bank charge/], ['Cash', /cash withdrawal|^cash$/], ['Crypto', /crypto/], ['Groceries', /grocer|supermarket|other food|butcher/], ['Dining', /restaurant|takeaway|take-away|eating|dining|coffee|fast food/],
  ['Transport', /fuel|petrol|transport|vehicle|car\b|taxi|parking|toll/], ['Utilities', /utilit|electric|water|cellphone|mobile|airtime|internet|telephone|communication/],
  ['Subscriptions', /subscription|streaming|software/], ['Health', /health|medical|pharmac|doctor|fitness|gym|personal care/], ['Housing', /rent\b|home loan|bond|housing|levies/],
  ['Education', /educat|school|tuition/], ['Family', /allowance|children|child ?care|dependants?/], ['Travel', /travel|holiday|accommodation|flights?/], ['Entertainment', /entertain|leisure|gambling|betting|alcohol/],
  ['Shopping', /shopping|clothing|furniture|electronics|online store|gifts?/], ['Savings', /saving|invest/],
];
const BANK_INCOME_GROUPS = [['Salary', /salary|wage/], ['Investments', /interest|dividend|invest/], ['Business', /business/], ['Freelance', /freelance/], ['Gifts', /gift/]];
const fromBank = (group, type) => {
  const name = String(group || '').toLowerCase();
  if (!name) return null;
  const list = type === 'income' ? BANK_INCOME_GROUPS : BANK_GROUPS;
  return list.find(([own]) => own.toLowerCase() === name)?.[0] || list.find(([, pattern]) => pattern.test(name))?.[0] || null;
};

/** `rules` are choices the user made before; `transactions` are past ones to learn from. */
export function categoryFinder(rules, transactions) {
  const known = new Map();
  const chosen = new Map(rules.map(r => [r.key, r.category]));
  // Newest first, so keep the first one seen for each shop. Bank fees teach nothing: a payment's own fee carries the same name.
  for (const t of transactions) {
    const key = `${t.type}|${shopKey(t.note)}`;
    if (t.note && t.category && t.category !== 'Other' && t.category !== 'Bank fees' && !known.has(key)) known.set(key, t.category);
  }
  return line => {
    const type = typeOf(line);
    if (line.fee) return 'Bank fees';
    const text = line.text.toLowerCase();
    const own = chosen.get(`line|${line.key}`) || chosen.get(ruleKey(line));
    const move = ownMove(text, type);
    // Savings coming back used to be left out; now it is taken off what was saved.
    if (own) return own === SKIP && move === FROM_SAVINGS ? move : own;
    const group = String(line.group || '').toLowerCase();
    if (line.key && otherHalf(line, transactions)) return SKIP;
    if (move || ownMove(group, type)) return move || ownMove(group, type);
    return known.get(ruleKey(line)) || fromBank(line.group, type) || (type === 'income' ? INCOME_HINTS : HINTS).find(([, pattern]) => pattern.test(text))?.[0] || 'Other';
  };
}
/**
 * Payments in Nexus under "Other" that have a better category, unless the user chose to leave them there. Also payments under
 * "Bank fees" that are not fees: version 1.1.7 filed some there.
 */
export function betterCategories(transactions, rules) {
  const find = categoryFinder(rules, transactions);
  const isFee = HINTS.find(([c]) => c === 'Bank fees')[1];
  const unsorted = t => (t.category || 'Other') === 'Other' || (t.category === 'Bank fees' && t.imported && !isFee.test(t.note.toLowerCase()));
  return transactions.filter(t => t.note && unsorted(t) && !ownMove(t.note, t.type))
    .map(tx => ({ tx, as: find({ text: tx.note, amount: tx.type === 'income' ? 1 : -1 }) })).filter(({ tx, as }) => as !== 'Other' && as !== SKIP && as !== tx.category);
}
export const ruleKey = line => `${typeOf(line)}|${shopKey(line.text)}`;
/**
 * What to remember when the user says a payment is a move between their own accounts. "MAGTAPE CREDIT" or "TRANSFER" says too
 * little: remembering the wording would hide real income later, so then only that one payment is remembered.
 */
export function moveRuleKey(type, text, bankKey) {
  const shop = shopKey(text);
  return ownMove(text, type) || shop.includes(' ') || !bankKey ? `${type}|${shop}` : `line|${bankKey}`;
}

/** The logged item a statement line becomes. */
export const toTransaction = (line, category) => ({ type: typeOf(line), amount: Math.abs(line.amount), category, note: line.text.slice(0, 120), date: line.date, bank: line.key, imported: true });
