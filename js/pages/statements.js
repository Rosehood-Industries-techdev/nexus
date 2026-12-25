// Check a bank statement: read the file, compare it with what was logged, and save only what the user agrees to.
// The file is read on this device and never kept; only the lines that are saved stay in Nexus.
import { store } from '../store.js';
import { html, raw, icon, toast, openForm } from '../ui.js';
import { isPdf, readPdf } from '../pdf.js';
import { isNative } from '../native.js';
import { availableBalance, pdfRows } from '../logic/pdf-table.js';
import { uid, fmtDate, fmtMoney, parseKey, monthKey, plural, sum } from '../util.js';
import { NEW, askCategory, categoryOptions, optionTags } from './categories.js';
import { SKIP, COLUMN_ROLES, decodeText, parseCsv, findLayout, readLines, withKeys, savedUnder, compare, categoryFinder, ruleKey, moveRuleKey, toTransaction } from '../logic/statement.js';
import { refresh } from '../app.js';
import { pageHeader, panel, stat } from './common.js';
import { editTx } from './wealth.js';

// The open statement. It lives in memory only, until another is chosen or Nexus closes.
let file = null;      // { name, rows, layout }
let account = '';
let chosen = new Map(); // line key -> category picked for that line
let taught = new Map(); // shop -> category picked, used for its other lines and remembered on saving
let left = new Set();   // line keys the user unticked
let apart = new Set();  // "key>id" pairs that are not the same payment
let opened = new Set(); // which fold-out sections are open

const money = v => fmtMoney(v, store.state.settings.currency);
const signed = v => `${v < 0 ? '−' : '+'}${money(Math.abs(v))}`;

/** Many banks lock statements, often with an ID number. It is used once and not kept. */
function askPassword(wrong) {
  let password = null;
  return openForm({
    title: 'This statement is locked',
    fields: [{ name: 'password', label: 'PDF password', type: 'password', required: true, hint: `${wrong ? 'That password did not work. ' : ''}Your bank's email or app says what it is; often it is your ID number. Nexus uses it once and does not keep it.` }],
    submitLabel: 'Open',
    onSubmit: data => { password = data.password; },
  }).then(() => password);
}

function start(name, rows, pdf, available = null) {
  file = { name, rows, pdf, available, layout: findLayout(rows) };
  chosen = new Map(); taught = new Map(); left = new Set(); apart = new Set(); opened = new Set();
  account ||= store.state.transactions.find(t => t.bankAccount)?.bankAccount || 'My account';
}

/** Reads a CSV or PDF and shows it on the page. Throws a readable error if it is not a statement. */
export async function openStatement(name, buffer) {
  let rows;
  let available = null;
  const pdf = isPdf(buffer);
  if (pdf) {
    toast('Reading the PDF…', { timeout: 2000 });
    const pages = await readPdf(buffer, askPassword);
    if (!pages) return;
    rows = pdfRows(pages);
    available = availableBalance(pages);
    if (!rows.length) throw new Error('Nexus could not find a list of payments in this PDF. If your bank offers a CSV file, use that instead.');
  } else {
    rows = parseCsv(decodeText(buffer));
    if (!rows.length) throw new Error('That file is not a CSV or PDF statement.');
  }
  start(name, rows, pdf, available);
  refresh();
  window.scrollTo(0, 0);
}

/** Everything the page shows, worked out afresh so it always fits the current data. */
function review() {
  const { transactions, bankRules } = store.state;
  const read = readLines(file.rows, file.layout);
  const lines = withKeys(read.lines, account);
  const result = compare(lines, transactions, { apart });
  const suggest = categoryFinder(bankRules, transactions);
  const ownPick = line => chosen.get(line.key) ?? (line.fee ? undefined : taught.get(ruleKey(line)));
  const categoryOf = line => ownPick(line) ?? suggest(line);
  // Lines Nexus itself set aside are folded away; ones the user just picked stay where they are.
  const aside = result.missing.filter(l => categoryOf(l) === SKIP && ownPick(l) === undefined);
  const missing = result.missing.filter(l => !aside.includes(l));
  const adding = missing.filter(l => !left.has(l.key) && categoryOf(l) !== SKIP);
  return { ...read, ...result, lines, missing, aside, adding, categoryOf };
}

/** The statement's last balance, if it is newer than the one Nexus has. Another account's statement does not replace it. */
function newBalance({ balance }) {
  const last = balance?.closing;
  const { cash } = store.state.money;
  // Some banks keep a minimum balance that cannot be spent. A file that does not show it, such as a CSV, keeps the amount already known.
  // More available than the balance would be an overdraft, which is not the user's money.
  const known = cash?.account === account ? cash.held || 0 : 0;
  const held = !last ? 0 : file.available === null ? known : Math.max(0, Math.round((last.amount - file.available) * 100) / 100);
  const closing = last && (held ? { ...last, amount: Math.round((last.amount - held) * 100) / 100, held } : last);
  if (!closing) return null;
  if (!cash) return closing;
  if (cash.account ? cash.account !== account : cash.date >= closing.date) return null;
  return closing.date > cash.date || (closing.date === cash.date && closing.amount !== cash.amount) ? closing : null;
}

const categorySelect = (line, current) => {
  const options = categoryOptions(line.amount < 0 ? 'expense' : 'income', current, [{ value: SKIP, label: "Between my accounts (don't count)" }]);
  return html`<select data-change="category" data-key="${line.key}" data-focus-key="cat-${line.key}" aria-label="Category for ${line.text}">
    ${optionTags(options, current)}
  </select>`;
};
const what = (title, date, extra = '') => html`<div class="st-what"><strong>${title}</strong><span class="muted small">${fmtDate(date)}${extra ? ` · ${extra}` : ''}</span></div>`;
const amountOf = v => html`<span class="st-amount ${v > 0 ? 'good-text' : ''}">${signed(v)}</span>`;
const fold = (id, title, body) => html`<details class="more" data-fold="${id}" ${opened.has(id) ? raw('open') : ''}><summary>${icon('right')} ${title}</summary>${body}</details>`;

function fixPanel() {
  const { rows, layout } = file;
  const width = Math.max(0, ...rows.slice(0, 200).map(r => r.length));
  const names = Array.from({ length: width }, (_, i) => (layout.header >= 0 && rows[layout.header][i]) || `Column ${i + 1}: ${rows.slice(layout.first).find(r => r[i])?.[i]?.slice(0, 24) || 'empty'}`);
  return html`<p class="muted small">Pick which column of your file holds what. Banks use either one Amount column, or Money in and Money out.</p>
    <div class="form-grid">
      ${Object.entries(COLUMN_ROLES).map(([role, label]) => html`<div class="field half"><label for="col-${role}">${label}</label>
        <select id="col-${role}" data-change="column" data-role="${role}" data-focus-key="col-${role}"><option value="">Not in this file</option>${names.map((n, i) => html`<option value="${i}" ${layout.columns[role] === i ? raw('selected') : ''}>${n}</option>`)}</select></div>`)}
      <div class="field half"><label for="col-order">Dates like 03/04 mean</label>
        <select id="col-order" data-change="order" data-focus-key="col-order"><option value="dmy">Day first (3 April)</option><option value="mdy" ${layout.order === 'mdy' ? raw('selected') : ''}>Month first (March 4)</option></select></div>
      <label class="check-field"><input type="checkbox" data-change="flip" data-focus-key="flip" ${layout.flip ? raw('checked') : ''}> <span>Swap money in and money out</span></label>
    </div>`;
}

const chooseButton = (label, primary = true) => html`<label class="btn ${primary ? 'primary' : ''} file-btn">${icon('up')} ${label}<input type="file" data-change="file" class="sr-only"></label>`;

export default {
  title: 'Statements',
  render() {
    const header = actions => pageHeader({ eyebrow: 'Progress', title: 'Statements', subtitle: 'Check your bank statement against what you logged.', actions });
    if (!file) {
      return html`${header()}
        ${panel('Check a bank statement', html`
          <ol class="st-steps">
            <li>In your bank's app or website, download your statement as a <strong>CSV</strong> or <strong>PDF</strong> file. CSV is the most exact, if your bank offers it.</li>
            <li>Choose that file here. Nexus compares every line with what you logged.</li>
            <li>Check the result, then save. Nothing changes before that.</li>
          </ol>
          ${isNative ? html`<p class="small">${icon('spark')} Quicker: open the statement in your bank's app or email, tap <strong>Share</strong> and pick <strong>Nexus</strong>.</p>` : ''}
          ${chooseButton('Choose statement')}
          <p class="muted small st-note">${icon('lock')} The file is read on this device. It is not sent anywhere, and Nexus does not keep a copy.</p>`)}`;
    }

    const r = review();
    const { columns } = file.layout;
    const unreadable = !r.lines.length;
    if (unreadable) {
      return html`${header(chooseButton('Choose another file', false))}
        ${panel(file.name, html`<p>Nexus could not find any payments in this file${columns.date === undefined ? ', because it is not clear which column has the dates' : ''}. Check the columns below, or choose another file.</p>${fixPanel()}`)}`;
    }

    const months = [...new Set(r.lines.map(l => monthKey(l.date)))];
    const other = savedUnder(r.lines, store.state.transactions);
    const newRules = [...taught].filter(([, c]) => c === SKIP).length;
    const closing = newBalance(r);
    const canSave = r.adding.length + r.matched.length + newRules > 0 || !!closing;
    const allDone = !r.missing.length && !r.similar.length && !r.matched.length;
    const parts = [r.adding.length && `add ${plural(r.adding.length, 'item')}`, r.matched.length && `tick off ${plural(r.matched.length, 'match', 'matches')}`, closing && `set your account to ${money(closing.amount)} on ${fmtDate(closing.date)}`].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');

    return html`
      ${header(chooseButton('Choose another file', false))}
      ${panel(file.name, html`
        <div class="field"><label for="st-account">Which account is this?</label><input id="st-account" value="${account}" maxlength="40" autocomplete="off" data-change="account" data-focus-key="account">
          <small class="hint">Use the same name each time, so Nexus knows what it has already seen.</small></div>
        ${other ? html`<p class="st-warn">This statement was already saved under the account “${other}”. Use that name, or its payments will be added twice.</p>` : ''}
        ${r.noSigns ? html`<p class="st-warn">This file does not say which payments are money in or money out, so all are shown as spending. Choose the right columns under “Not reading it right?”.</p>` : ''}
        ${r.balance ? (r.balance.gaps.length
          ? html`<p class="st-warn">The bank's balance does not add up at ${plural(r.balance.gaps.length, 'place')}, first on ${fmtDate(r.balance.gaps[0])}. A payment may be missing from the file, or a column is wrong.</p>`
          : html`<p class="good-text small">${icon('tick')} The bank's running balance adds up, so no lines are missing between the first and the last.</p>`) : file.pdf ? html`<p class="st-warn">This PDF has no running balance that Nexus could check its reading against. Compare the totals below with your statement before saving.</p>` : ''}
        <div class="table-wrap"><table class="table st-months">
          <thead><tr><th>Month</th><th class="num">Lines</th><th class="num">In</th><th class="num">Out</th></tr></thead>
          <tbody>${months.map(m => { const list = r.lines.filter(l => monthKey(l.date) === m); return html`<tr><td>${parseKey(`${m}-01`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</td><td class="num">${list.length}</td><td class="num good-text">${money(sum(list, l => Math.max(0, l.amount)))}</td><td class="num">${money(sum(list, l => Math.max(0, -l.amount)))}</td></tr>`; })}</tbody>
        </table></div>
        ${fold('fix', 'Not reading it right?', html`${fixPanel()}${r.leftOut.length ? html`<p class="muted small">${plural(r.leftOut.length, 'row')} without a readable date and amount left out:</p><ul class="st-left small muted">${r.leftOut.slice(0, 8).map(t => html`<li>${t}</li>`)}</ul>` : ''}`)}`)}
      <div class="stats st-stats">
        ${stat('Logged right', r.matched.length + r.saved.length, 'match the bank', 'good')}
        ${stat('Not logged', r.missing.length, r.missing.length ? 'on the statement only' : 'nothing missed')}
        ${stat('Amount differs', r.similar.length, r.similar.length ? 'check these' : '')}
        ${stat('Not at the bank', r.extra.length, r.extra.length ? 'only in Nexus' : '')}
      </div>
      ${allDone ? panel('', html`<p class="st-done">${icon('check')} <span>Everything on this statement is in Nexus${r.extra.length ? ', apart from the items below that the bank does not show' : ''}.</span></p>`) : ''}
      ${r.similar.length ? panel('Amount differs', html`<ul class="st-list">${r.similar.map(({ line, tx }) => html`<li>
          ${what(tx.note || tx.category, tx.date, `you logged ${money(tx.amount)}`)}
          <span class="st-amount">${money(Math.abs(line.amount))}</span>
          <p class="muted small st-wide">Bank: ${line.text}, ${fmtDate(line.date)}</p>
          <div class="st-buttons"><button class="btn sm primary" data-action="use-bank" data-key="${line.key}" data-id="${tx.id}">Use ${money(Math.abs(line.amount))}</button><button class="btn sm" data-action="apart" data-key="${line.key}" data-id="${tx.id}">Not the same</button></div>
        </li>`)}</ul>`, { sub: 'These look like the same payment. Which amount is right?' }) : ''}
      ${r.missing.length ? panel('Not logged yet', html`<ul class="st-list">${r.missing.map(l => { const c = r.categoryOf(l); return html`<li class="${left.has(l.key) || c === SKIP ? 'st-off' : ''}">
          <label class="st-tick"><input type="checkbox" data-change="tick" data-key="${l.key}" data-focus-key="tick-${l.key}" ${left.has(l.key) || c === SKIP ? '' : raw('checked')} ${c === SKIP ? raw('disabled') : ''} aria-label="Add ${l.text}">${what(l.text, l.date)}</label>
          ${amountOf(l.amount)}
          ${categorySelect(l, c)}
        </li>`; })}</ul>`, { sub: 'Ticked lines are added on the bank\'s date. Changing a category also changes the same shop\'s other lines, and Nexus remembers it.' }) : ''}
      ${r.extra.length ? panel('Logged, but not on this statement', html`<ul class="st-list">${r.extra.map(t => html`<li>
          ${what(t.note || t.category, t.date, t.category)}
          ${amountOf(t.type === 'income' ? t.amount : -t.amount)}
          <div class="st-buttons"><button class="btn sm" data-action="elsewhere" data-id="${t.id}">Cash or other account</button><button class="btn sm" data-action="edit" data-id="${t.id}">${icon('edit')} Edit</button></div>
        </li>`)}</ul>`, { sub: 'Paid in cash or from another account? Or a mistake, a duplicate, or too recent for the bank?' }) : ''}
      ${r.matched.length || r.aside.length ? panel('', html`
        ${r.matched.length ? fold('matched', `${plural(r.matched.length, 'match', 'matches')} to tick off`, html`<ul class="st-list">${r.matched.map(({ line, tx }) => html`<li>${what(tx.note || tx.category, tx.date, `bank: ${line.text}, ${fmtDate(line.date)}`)}${amountOf(line.amount)}<div class="st-buttons"><button class="btn sm" data-action="apart" data-key="${line.key}" data-id="${tx.id}">Not the same</button></div></li>`)}</ul>`) : ''}
        ${r.aside.length ? fold('aside', `${plural(r.aside.length, 'move')} between your accounts, not counted`, html`<ul class="st-list">${r.aside.map(l => html`<li>${what(l.text, l.date)}${amountOf(l.amount)}${categorySelect(l, SKIP)}</li>`)}</ul>`) : ''}`) : ''}
      ${canSave ? html`<section class="panel st-save"><p>${parts ? `Saving will ${parts}.` : 'Saving will remember your choices.'}</p><button class="btn primary" data-action="save">${icon('check')} Save</button></section>` : ''}`;
  },
  mount(root) {
    root.querySelectorAll('[data-fold]').forEach(el => el.addEventListener('toggle', () => (el.open ? opened.add(el.dataset.fold) : opened.delete(el.dataset.fold))));
  },
  actions: {
    file: async el => {
      const picked = el.files?.[0];
      el.value = '';
      if (!picked) return;
      try {
        if (picked.size > 10e6) throw new Error('That file is too big to be a statement.');
        await openStatement(picked.name, await picked.arrayBuffer());
      } catch (error) {
        toast(error.message, { timeout: 7000 });
      }
    },
    account: el => { account = el.value.trim() || 'My account'; refresh(); },
    column: el => { file.layout.columns = { ...file.layout.columns, [el.dataset.role]: el.value === '' ? undefined : Number(el.value) }; refresh(); },
    order: el => { file.layout.order = el.value; refresh(); },
    flip: el => { file.layout.flip = el.checked; refresh(); },
    tick: el => { el.checked ? left.delete(el.dataset.key) : left.add(el.dataset.key); refresh(); },
    category: async el => {
      const line = review().lines.find(l => l.key === el.dataset.key);
      if (!line) return;
      const picked = el.value === NEW ? await askCategory(line.amount < 0 ? 'expense' : 'income') : el.value;
      if (!picked) { refresh(); return; }
      chosen.set(line.key, picked);
      if (!line.fee) taught.set(ruleKey(line), picked);
      refresh();
    },
    apart: el => { apart.add(`${el.dataset.key}>${el.dataset.id}`); refresh(); },
    'use-bank': el => {
      const line = review().lines.find(l => l.key === el.dataset.key);
      if (line) store.update('transactions', el.dataset.id, { amount: Math.abs(line.amount), bank: line.key, bankAccount: account });
    },
    elsewhere: el => { store.update('transactions', el.dataset.id, t => ({ notIn: [...(t.notIn || []), account.trim().toLowerCase().replaceAll('|', ' ')] })); },
    edit: el => editTx(store.find('transactions', el.dataset.id)),
    save: () => {
      const checked = review();
      const { adding, matched, missing, categoryOf } = checked;
      const closing = newBalance(checked);
      const now = new Date().toISOString();
      const added = adding.map(l => ({ id: uid(), createdAt: now, ...toTransaction(l, categoryOf(l)), bankAccount: account }));
      const ticked = new Map(matched.map(({ line, tx }) => [tx.id, line.key]));
      const { state } = store;
      const moves = missing.filter(l => categoryOf(l) === SKIP).map(l => [moveRuleKey(l.amount < 0 ? 'expense' : 'income', l.text, l.key), SKIP]);
      const learned = new Map([...[...taught].filter(([, c]) => c !== SKIP), ...moves]);
      store.replace({
        ...state,
        money: closing ? { ...state.money, cash: { ...closing, at: now, account } } : state.money,
        transactions: [...added, ...state.transactions.map(t => (ticked.has(t.id) ? { ...t, bank: ticked.get(t.id), bankAccount: account } : t))],
        bankRules: [...[...learned].map(([key, category]) => ({ id: uid(), createdAt: now, key, category })), ...state.bankRules.filter(r => !learned.has(r.key))],
      });
      taught = new Map();
      window.scrollTo(0, 0);
      const ids = new Set(added.map(t => t.id));
      toast(added.length ? `${plural(added.length, 'item')} added.` : 'Statement checked.', {
        timeout: 10000,
        actionLabel: 'Undo',
        onAction: () => store.replace({
          ...store.state,
          money: { ...store.state.money, cash: state.money.cash },
          transactions: store.state.transactions.filter(t => !ids.has(t.id)).map(t => { if (!ticked.has(t.id)) return t; const { bank, bankAccount, ...rest } = t; return rest; }),
        }),
      });
    },
  },
};
