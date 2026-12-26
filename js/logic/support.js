// Supporting the developer. The button in Settings and the question on the Wealth page only exist once there is a link here.
import { dateKey, daysBetween } from '../util.js';
import { monthsAfter } from './insights.js';

/** The donation pages, https only. One left empty is hidden; with all of them empty there is no button and no question. */
export const SUPPORT = [
  { label: 'Tip in rand', note: 'South African cards and bank payments, through Paystack.', url: '' },
  { label: 'Tip from overseas', note: 'PayPal, through Ko-fi.', url: '' },
];

export const EVERY = 2; // months between two questions
const FIRST = 14; // days of using Wealth before the first one

export const links = (list = SUPPORT) => list.filter(l => /^https:\/\//.test(l.url));

/** Whether to ask now: not to someone new, at most once in two months, and never again after "Don't ask again". */
export function askNow({ settings, transactions }, today, list = SUPPORT) {
  if (!links(list).length || settings.supportAsked === 'never') return false;
  if (settings.supportAsked) return today >= monthsAfter(settings.supportAsked, EVERY);
  const first = transactions.reduce((min, t) => (t.createdAt && t.createdAt < min ? t.createdAt : min), '9999');
  return first !== '9999' && daysBetween(dateKey(new Date(first)), today) >= FIRST;
}
