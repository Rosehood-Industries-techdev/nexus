// Flashcards with spaced repetition: the better a card is known, the longer until it comes back.
// A card: { deck, front, back, due, interval (days), ease, reviews, lapses, reviewedAt }
import { addDays } from '../util.js';

export const GRADES = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
export const KNOWN_DAYS = 21; // a card that comes back this late counts as known
const LONGEST = 365;
const START_EASE = 2.5;

export const isDue = (card, today) => !card.due || card.due <= today;

/** Days until the card comes back after this answer; 0 means again in this round. */
export function nextInterval(card, grade) {
  const now = Number(card.interval) || 0;
  const ease = Number(card.ease) || START_EASE;
  if (grade === 'again') return 0;
  if (!now) return { hard: 1, good: 2, easy: 5 }[grade];
  const hard = Math.max(now + 1, Math.round(now * 1.2));
  const good = Math.max(hard, Math.round(now * ease));
  return Math.min(LONGEST, { hard, good, easy: Math.max(good + 1, Math.round(now * ease * 1.3)) }[grade]);
}

/** The change to a card after an answer. */
export function answer(card, grade, today, at = new Date()) {
  const interval = nextInterval(card, grade);
  const ease = Number(card.ease) || START_EASE;
  return {
    interval, due: addDays(today, interval), reviewedAt: at.toISOString(),
    ease: Math.round(Math.max(1.3, ease + { again: -0.2, hard: -0.15, good: 0, easy: 0.15 }[grade]) * 100) / 100,
    reviews: (Number(card.reviews) || 0) + 1,
    lapses: (Number(card.lapses) || 0) + (grade === 'again' && card.interval ? 1 : 0),
  };
}

/** The cards to go through now: those waiting longest first, and new ones after them. */
export const dueCards = (cards, today, deck = null) => cards.filter(c => (deck === null || c.deck === deck) && isDue(c, today))
  .sort((a, b) => !a.reviews - !b.reviews || String(a.due || '').localeCompare(String(b.due || '')) || String(a.createdAt).localeCompare(String(b.createdAt)));

/** Decks by name, with what is waiting in each. */
export function decks(cards, today) {
  const map = new Map();
  for (const c of cards) {
    const d = map.get(c.deck) || { name: c.deck, count: 0, due: 0, known: 0 };
    d.count += 1;
    if (isDue(c, today)) d.due += 1;
    if (c.interval >= KNOWN_DAYS) d.known += 1;
    map.set(c.deck, d);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Many cards at once, one per line: "front = back". Also reads a tab, or a dash with spaces around it. */
export function readMany(text) {
  const cards = [];
  const left = [];
  for (const line of String(text).split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^(.+?)(?:\t+|\s*=\s*|\s+[-–—]\s+)(.+)$/.exec(line);
    if (m) cards.push({ front: m[1].trim(), back: m[2].trim() });
    else left.push(line);
  }
  return { cards, left };
}
