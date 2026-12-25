import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, decodeText, parseCsv, parseDate, parseAmount, findLayout, readLines, withKeys, savedUnder, shopKey, compare, categoryFinder, misfiledMoves, betterCategories, ruleKey, moveRuleKey, toTransaction } from '../js/logic/statement.js';

const read = (text, change = {}) => { const rows = parseCsv(text); return readLines(rows, { ...findLayout(rows), ...change }); };
const short = r => r.lines.map(l => [l.date, l.text, l.amount]);

test('dates and amounts in the ways banks write them', () => {
  for (const s of ['2026-12-05', '20261205', '2026/12/05', '05/12/2026', '5-12-26', '05 Dec 2026', '05Dec2026', '5 Desember 2026', '2026-12-05T10:11:12', '05/12/2026 10:11']) assert.equal(parseDate(s), '2026-12-05', s);
  assert.equal(parseDate('12/25/2026', 'mdy'), '2026-12-25');
  for (const s of ['', '31/02/2026', '12345678', 'Total', '4412', null]) assert.equal(parseDate(s), null, String(s));
  const amounts = { '-50.00': -50, '1,234.56': 1234.56, '1 234,56': 1234.56, 'R 1 234.56': 1234.56, '-R50': -50, 'R-50.10': -50.1, '(50.00)': -50, '50.00-': -50, '50.00 Dr': -50, '50.00Cr': 50, '1,234': 1234, '0,5': 0.5, '1.234.567,89': 1234567.89, '.50': 0.5 };
  for (const [s, n] of Object.entries(amounts)) assert.equal(parseAmount(s)?.value, n, s);
  for (const s of ['', 'abc', '12 Jan', '4412*1234', '--']) assert.equal(parseAmount(s), null, s);
});

test('a statement with separate in, out and fee columns', () => {
  const r = read(`Nr,Account,Posting Date,Transaction Date,Description,Category,Money In,Money Out,Fee,Balance
1,123,2026-12-02,2026-12-01,"Checkers, Sandton",Groceries,,-250.50,,749.50
2,123,2026-12-03,2026-12-03,Cash withdrawal,Cash,,-100.00,-10.00,639.50
3,123,2026-12-04,2026-12-04,Monthly account fee,Fees,,,-5.00,634.50
4,123,2026-12-25,2026-12-25,Salary ACME,Income,5000.00,,,5634.50`);
  assert.deepEqual(short(r), [['2026-12-01', 'Checkers, Sandton', -250.5], ['2026-12-03', 'Cash withdrawal', -100], ['2026-12-03', 'Cash withdrawal (bank fee)', -10], ['2026-12-04', 'Monthly account fee (bank fee)', -5], ['2026-12-25', 'Salary ACME', 5000]]);
  assert.deepEqual(r.balance.gaps, []);
  assert.deepEqual(r.leftOut, []);
});

test('details above the table, semicolons, decimal commas and newest first', () => {
  const r = read(`Account name;My Account\nAccount number;'62000000000'\n\nDate;Amount;Balance;Description\n05/12/2026;-85,50;914,50;NANDOS ROSEBANK\n01/12/2026;1 000,00;1 000,00;DEPOSIT`);
  assert.deepEqual(short(r), [['2026-12-01', 'DEPOSIT', 1000], ['2026-12-05', 'NANDOS ROSEBANK', -85.5]]);
  assert.deepEqual(r.balance.gaps, []);
});

test('no column names at all', () => {
  assert.deepEqual(short(read('20261201,DEPOSIT,1000.00,1000.00\n20261202,SHELL GARAGE,-400.00,600.00\n20261203,SPAR,-50.25,549.75')), [['2026-12-01', 'DEPOSIT', 1000], ['2026-12-02', 'SHELL GARAGE', -400], ['2026-12-03', 'SPAR', -50.25]]);
  assert.deepEqual(short(read('HIST,20261201,,-50.00,PURCHASE,SPAR SANDTON 4412,9999,0\nHIST,20261202,,75.00,CREDIT,REFUND FROM SHOP,9999,0')).map(l => l[2]), [-50, 75]);
});

test('amounts without signs: use the balance, a debit/credit column, or say so', () => {
  const byBalance = read('Date,Description,Amount,Balance\n2026-12-01,Shop,50.00,950.00\n2026-12-02,Refund,20.00,970.00\n2026-12-03,Shop,70.00,900.00');
  assert.deepEqual(byBalance.lines.map(l => l.amount), [-50, 20, -70]);
  assert.equal(byBalance.noSigns, false);
  assert.deepEqual(read('Date,Description,Type,Amount\n2026-12-01,Shop,Debit,50.00\n2026-12-02,Pay,Credit,90.00').lines.map(l => l.amount), [-50, 90]);
  const unknown = read('Date,Description,Amount\n2026-12-01,Shop,50.00\n2026-12-02,Shop,20.00');
  assert.equal(unknown.noSigns, true);
  assert.deepEqual(unknown.lines.map(l => l.amount), [-50, -20]);
  assert.deepEqual(read('Date,Description,Amount\n2026-12-01,Shop,50.00\n2026-12-02,Paid,-20.00', { flip: true }).lines.map(l => l.amount), [-50, 20]);
});

test('a missing row shows up in the balance, and unreadable rows are listed', () => {
  const r = read('Date,Description,Amount,Balance\n2026-12-01,Opening balance,,1000.00\n2026-12-02,Shop,-50.00,950.00\n2026-12-04,Shop,-10.00,900.00\nsoon,Pending,-5.00,\nTotal,,-65.00,');
  assert.deepEqual(r.balance.gaps, ['2026-12-04']);
  assert.equal(r.leftOut.length, 2);
  assert.equal(r.lines.length, 2);
});

test('US dates, tabs, unclosed quotes and files that are not CSV', () => {
  assert.equal(read('Date\tDescription\tAmount\n12/25/2026\tGift\t-10.00\n12/03/2026\tShop\t-5.00').lines[0].date, '2026-12-03');
  assert.equal(read('Date,Description,Amount\n2026-12-01,"Shop,-5.00\n2026-12-02,Shop,-6.00').lines.length, 2);
  assert.deepEqual(parseCsv('just some words'), []);
  const bytes = s => new TextEncoder().encode(s).buffer;
  assert.throws(() => decodeText(bytes('PK\x03\x04')), /Excel/);
  assert.equal(decodeText(new Uint8Array([67, 97, 102, 0xE9]).buffer), 'Café');
});

const tx = (id, date, amount, note = '', more = {}) => ({ id, date, amount, note, type: 'expense', category: 'Other', ...more });
const line = (date, text, amount) => ({ date, text, amount, fee: false });

test('the bank\'s own category column', () => {
  const r = read('Date,Description,Category,Amount\n2026-11-30,Shop A,Groceries,-50.00\n2026-12-01,Shop B,Fuel & Transport,-20.00\n2026-12-02,UBER EATS,Uncategorised,-30.00\n2026-12-03,Shop A,Eating out,-5.00\n2026-12-04,ACME,Salary,900.00');
  const find = categoryFinder([], []);
  assert.deepEqual(r.lines.map(find), ['Groceries', 'Transport', 'Dining', 'Dining', 'Salary']);
  const own = categoryFinder([{ key: `expense|${shopKey('Shop A')}`, category: 'Shopping' }], []);
  assert.equal(own(r.lines[0]), 'Shopping', 'the user\'s own choice wins');
  assert.equal(toTransaction(r.lines[0], 'Groceries').date, '2026-11-30');
});

test('comparing a statement with what was logged', () => {
  const lines = withKeys([line('2026-12-01', 'CHECKERS SANDTON', -250.5), line('2026-12-03', 'SHELL GARAGE', -400), line('2026-12-05', 'NANDOS ROSEBANK', -85.5), line('2026-12-10', 'NETFLIX', -199), line('2026-12-20', 'SALARY', 5000)], 'Main');
  const logged = [tx('a', '2026-12-02', 250.5, 'Food'), tx('b', '2026-12-03', 400, 'Petrol'), tx('c', '2026-12-05', 85, 'Lunch'), tx('d', '2026-12-08', 60, 'Haircut'), tx('e', '2026-11-20', 60, 'Before'), tx('f', '2026-12-20', 5000, 'Wrong way round')];
  const r = compare(lines, logged);
  assert.deepEqual(r.matched.map(p => p.tx.id), ['a', 'b']);
  assert.deepEqual(r.similar.map(p => p.tx.id), ['c']);
  assert.deepEqual(r.missing.map(l => l.text), ['NETFLIX', 'SALARY']);
  assert.deepEqual(r.extra.map(t => t.id), ['d', 'f']);
  const apart = compare(lines, logged, { apart: new Set([`${lines[2].key}>c`]) });
  assert.equal(apart.similar.length, 0);
  assert.deepEqual(apart.extra.map(t => t.id), ['c', 'd', 'f']);
  const elsewhere = compare(lines, [tx('d', '2026-12-08', 60, '', { notIn: ['main'] })]);
  assert.deepEqual(elsewhere.extra, []);
});

test('two equal payments need two logged items, each going to its nearest date', () => {
  const lines = withKeys([line('2026-12-01', 'Taxi', -20), line('2026-12-03', 'Taxi', -20), line('2026-12-03', 'Taxi', -20)], 'Main');
  assert.equal(new Set(lines.map(l => l.key)).size, 3);
  const r = compare(lines, [tx('late', '2026-12-03', 20), tx('early', '2026-12-01', 20)]);
  assert.deepEqual(r.matched.map(p => [p.line.date, p.tx.id]), [['2026-12-01', 'early'], ['2026-12-03', 'late']]);
  assert.equal(r.missing.length, 1);
});

test('importing the same statement again adds nothing, even under another account name', () => {
  const lines = withKeys([line('2026-12-01', 'Taxi', -20), line('2026-12-01', 'Taxi', -20), line('2026-12-09', 'Shop', -5)], 'Main');
  const added = lines.map((l, i) => ({ id: String(i), ...toTransaction(l, 'Transport') }));
  const again = compare(withKeys(lines, ' MAIN '), added);
  assert.equal(again.saved.length, 3);
  assert.deepEqual([again.missing, again.extra, again.matched], [[], [], []]);
  assert.equal(savedUnder(withKeys(lines, 'Other'), added), 'main');
  assert.equal(savedUnder(withKeys(lines, 'Main'), added), null);
});

test('categories: earlier choices first, then past items, then known shops', () => {
  assert.equal(shopKey('POS PURCHASE CHECKERS SANDTON 4412*1234'), shopKey('Checkers Sandton 12 Jan'));
  const find = categoryFinder([{ key: `expense|${shopKey('Corner Cafe')}`, category: 'Groceries' }], [tx('a', '2026-11-01', 5, 'BARBER JOE', { category: 'Health' })]);
  const of = (text, amount = -10) => find(line('2026-12-01', text, amount));
  assert.equal(of('CORNER CAFE 123'), 'Groceries');
  assert.equal(of('Barber Joe'), 'Health');
  assert.equal(of('UBER EATS JHB'), 'Dining');
  assert.equal(of('UBER TRIP'), 'Transport');
  assert.equal(of('Transfer to savings'), 'Savings', 'counts towards the 50/30/20 check');
  assert.equal(of('Transfer from savings', 500), 'From savings');
  assert.equal(of('Transfer to credit card'), SKIP);
  assert.equal(of('ACME SALARY', 900), 'Salary');
  assert.equal(of('Mystery'), 'Other');
  assert.equal(find({ ...line('2026-12-01', 'Checkers (bank fee)', -1), fee: true }), 'Bank fees');
});

test('the same month as a PDF and as a CSV is only counted once', () => {
  const pdf = withKeys([line('2026-12-01', 'Checkers Sandton', -20), line('2026-12-01', 'Taxi', -20), line('2026-12-02', 'Shell', -400)], 'Main');
  const added = pdf.map(l => toTransaction(l, 'Other', 'Main'));
  const csv = withKeys([line('2026-12-01', 'POS CHECKERS 4412', -20), line('2026-12-01', 'POS TAXI', -20), line('2026-12-01', 'POS KIOSK', -20), line('2026-12-02', 'POS SHELL', -400), line('2026-12-02', 'REFUND SHELL', 400)], 'Main');
  const r = compare(csv, added);
  assert.equal(r.saved.length, 3);
  assert.deepEqual(r.missing.map(l => l.text), ['POS KIOSK', 'REFUND SHELL'], 'a third payment and a refund are still new');
  assert.equal(compare(withKeys(csv, 'Other bank'), added).saved.length, 0, 'another account is separate');
  // A newer file with the same wording: the new payment is not mistaken for the saved one.
  assert.deepEqual(compare(withKeys([line('2026-12-02', 'Shell', -400), line('2026-12-02', 'Engen', -400)], 'Main'), added).missing.map(l => l.text), ['Engen']);
});

test('money moved between own accounts is not income', () => {
  const of = (text, amount = 500, group = '') => categoryFinder([], [])({ text, amount, group, date: '2026-12-01' });
  for (const text of ['TRANSFER FROM SAVINGS', 'SAVINGS TRANSFER', 'Savings Pocket Withdrawal', 'IB TRANSFER FROM SAVINGS ACC 1234', 'Immediate Notice Transfer Received', 'Transfer Received from Savings Account: Transfer Groceries', 'Transfer from Mid Term', 'FNB APP TRANSFER FROM MONEY MARKET', '32 DAY NOTICE WITHDRAWAL', 'GOALSAVE WITHDRAWAL']) assert.equal(of(text), 'From savings', text);
  for (const text of ['Banking App Transfer to Savings Account: Transfer Petrol', 'Transfer to Mid Term: Transfer Car', 'Transfer to Long Term', 'Live Better Round-up Transfer', 'Live Better Interest Sweep', 'IB TRANSFER TO 32 DAY NOTICE']) assert.equal(of(text, -500, 'Transfer'), 'Savings', text);
  assert.equal(of('Payment to Woolworths', -5), 'Groceries');
  for (const text of ['INTER-ACC TRANSFER', 'INTERACC TRF 0012', 'TRF FROM MY CHEQUE ACC', 'Transfer between own accounts', 'OWN ACCOUNT TRANSFER']) assert.equal(of(text), SKIP, text);
  assert.equal(of('MOBILE APP CREDIT', 500, 'Savings'), 'From savings', "the bank's own category says so");
  for (const [text, category] of [['ACME SALARY', 'Salary'], ['INTEREST ON SAVINGS', 'Investments'], ['TRANSFER FROM J SMITH', 'Other'], ['PAYMENT FROM MAINTENANCE CO', 'Other'], ['EFT CREDIT INV 204', 'Other']]) assert.equal(of(text), category, text);
  assert.equal(of('TRANSFER TO SAVINGS', -500), 'Savings', 'putting money away still counts as saving');
  assert.equal(of('TRANSFER TO MY CREDIT CARD', -500), SKIP);

  // Whatever was guessed in the past does not win from a clear description, but the user's own choice does.
  const past = [{ type: 'income', note: 'Savings transfer', category: 'Gifts', date: '2026-11-01', amount: 5 }];
  assert.equal(categoryFinder([], past)({ text: 'SAVINGS TRANSFER', amount: 5 }), 'From savings');
  assert.equal(categoryFinder([{ key: 'income|savings transfer', category: SKIP }], [])({ text: 'SAVINGS TRANSFER', amount: 5 }), 'From savings', 'version 1.1.6 left these out');
  assert.equal(categoryFinder([{ key: 'income|savings transfer', category: 'Gifts' }], [])({ text: 'SAVINGS TRANSFER', amount: 5 }), 'Gifts');

  assert.equal(moveRuleKey('income', 'MAGTAPE CREDIT 7', 'main|x'), 'line|main|x', 'too vague to remember by its wording');
  assert.equal(moveRuleKey('income', 'SAVINGS TRANSFER', 'main|x'), 'income|savings transfer');
  assert.equal(moveRuleKey('income', 'POCKET BLUE', 'main|x'), 'income|pocket blue');
  const two = withKeys([line('2026-12-01', 'MAGTAPE CREDIT 7', 300), line('2026-12-09', 'MAGTAPE CREDIT 9', 800)], 'Main');
  assert.deepEqual(two.map(categoryFinder([{ key: `line|${two[0].key}`, category: SKIP }], [])), [SKIP, 'Other']);

  // Both statements are in Nexus: the other half gives it away, however it is worded.
  const [out] = withKeys([line('2026-12-01', 'TRANSFER 0091', -750)], 'Savings account');
  const saved = [{ id: 'o', ...toTransaction(out, 'Other') }];
  const [into] = withKeys([line('2026-12-02', 'MAGTAPE CREDIT', 750)], 'Main');
  assert.equal(categoryFinder([], saved)(into), SKIP);
  assert.equal(categoryFinder([], saved)({ ...into, amount: 751 }), 'Other');
});

test('own money already saved as something else is found, unless the user chose that', () => {
  const list = [{ id: 'a', type: 'income', note: 'SAVINGS TRANSFER', category: 'Other' }, { id: 'b', type: 'income', note: 'ACME SALARY', category: 'Salary' }, { id: 'c', type: 'expense', note: 'Transfer to Mid Term', category: 'Transport' }, { id: 'd', type: 'income', note: '', category: 'Salary' }, { id: 'e', type: 'expense', note: 'Transfer to savings', category: 'Savings' }, { id: 'f', type: 'income', note: 'Inter-account transfer', category: 'Other' }];
  assert.deepEqual(misfiledMoves(list, []).map(m => [m.tx.id, m.as]), [['a', 'From savings'], ['c', 'Savings'], ['f', SKIP]]);
  assert.deepEqual(misfiledMoves(list.slice(0, 2), [{ key: 'income|savings transfer', category: 'Gifts' }]), []);
});

test('family, cash and crypto, and sorting what was saved under Other', () => {
  const find = categoryFinder([], []);
  const of = (text, group) => find({ text, amount: -50, group });
  for (const text of ['ATM Cash Withdrawal: Main Road', 'Cash Withdrawal: Spar Main Road', 'AUTOBANK WITHDRAWAL 123']) assert.equal(of(text), 'Cash', text);
  for (const text of ['Immediate Payment: Ouma', 'PayShap Payment: Mama']) assert.equal(of(text), 'Family', text);
  assert.equal(of('Capitec Pay Payment: Luno (ABC)'), 'Crypto');
  assert.equal(of('Immediate Payment: J Smith', 'Allowance'), 'Family');
  assert.equal(of('Payment to J Smith', 'Crypto Currencies'), 'Crypto');
  assert.equal(of('Mama Mia Pizza'), 'Dining');
  assert.equal(of('Mama Fashion Store'), 'Other');
  const tx = (id, note, category, type = 'expense') => ({ id, note, category, type, amount: 5 });
  const list = [tx('a', 'Payment: Ouma', 'Other'), tx('b', 'Payment: J Smith', 'Other'), tx('c', 'Luno', 'Shopping'), tx('d', '', 'Other'), tx('e', 'Transfer to savings', 'Other')];
  assert.deepEqual(betterCategories(list, []).map(s => [s.tx.id, s.as]), [['a', 'Family']]);
  assert.deepEqual(betterCategories([tx('f', 'Payment: J Smith', 'Pets'), ...list], []).map(s => [s.tx.id, s.as]), [['a', 'Family'], ['b', 'Pets']], 'learns from what the user changed');
  assert.deepEqual(betterCategories(list, [{ key: ruleKey({ text: 'Payment: Ouma', amount: -5 }), category: 'Other' }]), []);
});

test('the fee of a payment does not make the payment itself a bank fee', () => {
  const past = [{ id: 'a', type: 'expense', note: 'Prepaid Purchase: Vodacom (bank fee)', category: 'Bank fees', imported: true }];
  assert.equal(categoryFinder([], past)({ text: 'Prepaid Purchase: Vodacom', amount: -10 }), 'Utilities');
  const wrong = { id: 'b', type: 'expense', note: 'Prepaid Purchase: Vodacom', category: 'Bank fees', imported: true };
  const real = { id: 'c', type: 'expense', note: 'MONTHLY ACCOUNT FEE', category: 'Bank fees', imported: true };
  assert.deepEqual(betterCategories([...past, wrong, real], []).map(s => [s.tx.id, s.as]), [['b', 'Utilities']]);
});
