import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableBalance, pdfRows } from '../js/logic/pdf-table.js';
import { findLayout, readLines } from '../js/logic/statement.js';

const SIZE = 9;
const wide = s => s.length * SIZE * 0.5;
/** Lays out a page: each line is a list of [text, x] with x the left edge, or [text, x, 'r'] with x the right edge. */
const page = (lines, step = 14) => lines.flatMap((cells, i) => cells.map(([s, x, side]) => ({ s, x: side ? x - wide(s) : x, y: 50 + i * step, w: wide(s), h: SIZE })));
const read = (pages, today = '2026-12-25') => { const rows = pdfRows(pages, today); return readLines(rows, findLayout(rows)); };
const short = r => r.lines.map(l => [l.date, l.text, l.amount]);

test('money in, money out and fee columns, wrapped descriptions and two pages', () => {
  const head = [['Date', 40], ['Description', 100], ['Category', 260], ['Money In', 380, 'r'], ['Money Out', 440, 'r'], ['Fee*', 480, 'r'], ['Balance', 550, 'r']];
  const r = read([
    page([[['Account statement', 40]], [['From 01/11/2026 To 30/11/2026', 40]], head,
      [['01/11/2026', 40], ['Payment Received: ACME', 100], ['Salary', 260], ['5 000.00', 380, 'r'], ['5 100.00', 550, 'r']],
      [['02/11/2026', 40], ['Checkers Sandton Main', 100], ['Groceries', 260], ['-250.50', 440, 'r'], ['4 849.50', 550, 'r']],
      [['Road Branch', 100]],
      [['* Includes VAT at 15%', 40]]]),
    page([head, [['03/11/2026', 40], ['ATM Withdrawal', 100], ['Cash', 260], ['-100.00', 440, 'r'], ['-10.00', 480, 'r'], ['4 739.50', 550, 'r']], [['Page 2 of 2', 260]]]),
  ]);
  assert.deepEqual(short(r), [['2026-11-01', 'Payment Received: ACME', 5000], ['2026-11-02', 'Checkers Sandton Main Road Branch', -250.5], ['2026-11-03', 'ATM Withdrawal', -100], ['2026-11-03', 'ATM Withdrawal (bank fee)', -10]]);
  assert.deepEqual(r.balance.gaps, []);
  assert.equal(r.lines[1].group, 'Groceries');
});

test('dates without a year across New Year, and only money in marked with Cr', () => {
  const r = read([page([[['Statement Period : 15 December 2025 to 14 January 2026', 40]],
    [['Date', 40], ['Description', 90], ['Amount', 400, 'r'], ['Balance', 480, 'r'], ['Accrued', 540, 'r']],
    [['Opening Balance', 90], ['500.00Cr', 480, 'r']],
    [['16 Dec', 40], ['POS Purchase Spar 4412*1234 14 Dec', 90], ['85.50', 400, 'r'], ['414.50Cr', 480, 'r']],
    [['25 Dec', 40], ['Magtape Credit ACME', 90], ['1,000.00Cr', 400, 'r'], ['1,414.50Cr', 480, 'r']],
    [['02 Jan', 40], ['Fuel Purchase Shell', 90], ['1,500.00', 400, 'r'], ['85.50Dr', 480, 'r'], ['3.50', 540, 'r']]])]);
  assert.deepEqual(short(r), [['2025-12-16', 'POS Purchase Spar 4412*1234 14 Dec', -85.5], ['2025-12-25', 'Magtape Credit ACME', 1000], ['2026-01-02', 'Fuel Purchase Shell', -1500]]);
  assert.deepEqual(r.balance.gaps, []);
});

test('month before day, the date in the middle and minus signs at the end', () => {
  const r = read([page([[['Statement from 01 November 2026 to 30 November 2026', 40]],
    [['Details', 40], ['Service Fee', 260, 'r'], ['Debits', 330, 'r'], ['Credits', 400, 'r'], ['Date', 430], ['Balance', 540, 'r']],
    [['BALANCE BROUGHT FORWARD', 40], ['11 01', 430], ['1,000.00', 540, 'r']],
    [['CHEQUE CARD PURCHASE', 40], ['200.00-', 330, 'r'], ['11 02', 430], ['800.00', 540, 'r']],
    [['NANDOS ROSEBANK', 40]],
    [['CREDIT TRANSFER', 40], ['50.00', 400, 'r'], ['11 05', 430], ['850.00', 540, 'r']]])]);
  assert.deepEqual(short(r), [['2026-11-02', 'CHEQUE CARD PURCHASE NANDOS ROSEBANK', -200], ['2026-11-05', 'CREDIT TRANSFER', 50]]);
  assert.deepEqual(r.balance.gaps, []);
});

test('stacked headings, a date printed once per day and amounts inside descriptions', () => {
  const r = read([page([
    [['Money', 380, 'r'], ['Money', 440, 'r']],
    [['Date', 40], ['Description', 100], ['In', 380, 'r'], ['Out', 440, 'r'], ['Balance', 540, 'r']],
    [['01 Nov 2026', 40], ['Online shop USD 12.50', 100], ['230.00', 440, 'r'], ['770.00', 540, 'r']],
    [['Coffee', 100], ['30.00', 440, 'r'], ['740.00', 540, 'r']],
    [['Total', 100], ['260.00', 440, 'r']]])]);
  assert.deepEqual(short(r), [['2026-11-01', 'Online shop USD 12.50', -230], ['2026-11-01', 'Coffee', -30]]);
  assert.deepEqual(r.balance.gaps, []);
});

test('rows drawn as one piece of text, with no headings', () => {
  const lines = ['01/11/2026   DEPOSIT              1,000.00   1,000.00', '02/11/2026   SHELL GARAGE           400.00     600.00', '03/11/2026   SPAR                    50.25     549.75'];
  const r = read([lines.map((s, i) => ({ s, x: 40, y: 50 + i * 12, w: s.length * 5.4, h: 9 }))]);
  assert.deepEqual(short(r).slice(1), [['2026-11-02', 'SHELL GARAGE', -400], ['2026-11-03', 'SPAR', -50.25]]);
  assert.deepEqual(pdfRows([page([[['Dear customer', 40]], [['Thank you', 40]]])]), []);
});

test('footnote stars after amounts, and a description that runs into the category column', () => {
  const head = [['Date', 35], ['Description', 85], ['Category', 303], ['Money In', 420, 'r'], ['Money Out', 474, 'r'], ['Fee*', 518, 'r'], ['Balance', 560, 'r']];
  const long = 'Banking App Airtime Advance Payment (ABCDEFGHIJKL) Cellphone'; // one piece of text, 85 to 355
  const r = read([page([head,
    [['01/11/2026', 34], ['Payment Received', 84], ['Salary', 302], ['500.00', 419, 'r'], ['529.44', 559, 'r']],
    [['02/11/2026', 34], ['Prepaid Purchase', 84], ['Cellphone', 302], ['-10.00', 474, 'r'], ['*', 474], ['-0.50', 517, 'r'], ['518.94', 559, 'r']],
    [['03/11/2026', 34], [long, 84], ['-5.00', 474, 'r'], ['*', 474], ['513.94', 559, 'r']],
    [['* Includes VAT at 15%', 479]]])
    .map(i => (i.s === long ? { ...i, w: (302 - 84) / long.indexOf('Cellphone') * long.length } : i))]);
  assert.deepEqual(short(r), [['2026-11-01', 'Payment Received', 500], ['2026-11-02', 'Prepaid Purchase', -10], ['2026-11-02', 'Prepaid Purchase (bank fee)', -0.5], ['2026-11-03', 'Banking App Airtime Advance Payment (ABCDEFGHIJKL)', -5]]);
  assert.equal(r.lines.at(-1).group, 'Cellphone');
  assert.deepEqual(r.balance, { gaps: [], closing: { date: '2026-11-03', amount: 513.94 } });
});

test('the available balance counts only when the statement runs up to the day it was printed', () => {
  const top = (to, amount = 'R1 170.00') => [page([
    [['From Date:', 34], ['01/11/2026', 208, 'r'], ['Opening Balance:', 220], ['R29.44', 400, 'r']],
    [['To Date:', 34], [to, 208, 'r'], ['Closing Balance:', 220], ['R1 200.00', 400, 'r']],
    [['Print Date:', 34], ['25/12/2026 18:09', 208, 'r'], ['Available Balance:', 220], [amount, 400, 'r']]])];
  assert.equal(availableBalance(top('25/12/2026')), 1170);
  assert.equal(availableBalance(top('25/12/2026', '-R12.34')), -12.34);
  assert.equal(availableBalance(top('30/11/2026')), null, 'printed later, so it is a later balance');
  assert.equal(availableBalance([page([[['Statement', 40]]])]), null);
});
