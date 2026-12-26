import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError, toast } from '../ui.js';
import { fmtDate, matches, plural, relDay, todayKey, uid } from '../util.js';
import { GRADES, KNOWN_DAYS, answer, decks, dueCards, nextInterval, readMany } from '../logic/cards.js';
import { refresh } from '../app.js';
import { pickBook } from './book-cards.js';
import { openFromParams, pageHeader, panel, primaryButton, removeWithUndo, stat } from './common.js';

let round = null; // the cards being gone through: { deck, queue: [ids], shown, total, done }
let open = null;  // the deck whose cards are listed
let query = '';

/** Deck names to pick from: the ones there are, and what the user is learning or reading. */
function deckNames() {
  const { cards, languages, skills, books } = store.state;
  return [...new Set([...cards.map(c => c.deck), ...languages.map(l => l.name), ...skills.map(s => s.name), ...books.filter(b => b.status === 'reading').map(b => b.title)])];
}
function addList(names) {
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  const list = document.createElement('datalist');
  list.id = 'deck-list';
  names.forEach(name => list.append(new Option('', name)));
  dialog.append(list);
}
const deckField = { name: 'deck', label: 'Deck', required: true, list: 'deck-list', placeholder: 'e.g. Spanish' };
/** Writing "spanish" adds to the deck "Spanish". */
const deckName = name => store.state.cards.find(c => c.deck.toLowerCase() === name.toLowerCase())?.deck || name;
const lastDeck = () => open || store.state.cards[0]?.deck || store.state.languages[0]?.name || '';

function edit(card) {
  const result = openForm({
    title: card ? 'Edit card' : 'New card',
    fields: [
      { name: 'front', label: 'Front', type: 'textarea', rows: 2, required: true, placeholder: 'A word or a question' },
      { name: 'back', label: 'Back', type: 'textarea', rows: 3, required: true, placeholder: 'What it means, or the answer' },
      deckField,
    ],
    values: card || { deck: lastDeck() },
    submitLabel: card ? 'Save' : 'Add card',
    onSubmit: data => {
      const record = { ...data, deck: deckName(data.deck) };
      card ? store.update('cards', card.id, record) : store.add('cards', { ...record, due: todayKey(), interval: 0, reviews: 0 });
    },
    onDelete: card ? () => { if (round) round.queue = round.queue.filter(id => id !== card.id); removeWithUndo('cards', card.id, 'Card'); } : null,
  });
  addList(deckNames());
  return result;
}
export const addCard = () => edit();

function addMany() {
  openForm({
    title: 'Add many cards',
    fields: [
      deckField,
      { name: 'text', label: 'One card per line', type: 'textarea', rows: 9, required: true, placeholder: 'perro = dog\ngato = cat', hint: 'Write the front, then =, then the back.' },
    ],
    values: { deck: lastDeck() },
    submitLabel: 'Add cards',
    onSubmit: ({ deck, text }, form) => {
      const { cards, left } = readMany(text);
      if (left.length) return fieldError(form, 'text', `This line has no = in it: ${left[0].slice(0, 40)}`);
      const createdAt = new Date().toISOString();
      const added = cards.map(c => ({ id: uid(), createdAt, ...c, deck: deckName(deck), due: todayKey(), interval: 0, reviews: 0 }));
      store.replace({ ...store.state, cards: [...added, ...store.state.cards] });
      const ids = new Set(added.map(c => c.id));
      toast(`${plural(added.length, 'card')} added.`, { timeout: 8000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, cards: store.state.cards.filter(c => !ids.has(c.id)) }) });
    },
  });
  addList(deckNames());
}

const until = days => (days === 0 ? 'soon' : days < 30 ? plural(days, 'day') : days < 365 ? plural(Math.round(days / 30), 'month') : 'a year');

function roundView() {
  const card = store.find('cards', round.queue[0]);
  const { total, done, shown } = round;
  if (!card) {
    return html`${pageHeader({ eyebrow: 'Mind', title: 'Flashcards' })}
      <section class="panel center round-done"><div class="empty-icon">${icon('check')}</div><h2>All done for now</h2><p class="muted">You went through ${plural(done, 'card')}. Nexus brings each one back when it is time.</p><button class="btn primary" data-action="stop">Back to your decks</button></section>`;
  }
  return html`<div class="round">
    <div class="round-top"><button class="icon-btn" data-action="stop" aria-label="Stop">${icon('x')}</button>${bar((done / total) * 100, { label: `${done} of ${total} cards` })}<span class="small muted">${done} / ${total}</span><button class="icon-btn" data-action="edit" data-id="${card.id}" aria-label="Edit this card">${icon('edit')}</button></div>
    <button class="flash ${shown ? 'shown' : ''}" data-action="flip" aria-live="polite">
      <span class="small muted">${card.deck}</span>
      <strong>${card.front}</strong>
      ${shown ? html`<span class="flash-back">${card.back}</span>` : html`<span class="muted small">Think of the answer, then tap</span>`}
    </button>
    ${shown ? html`<div class="grades">${Object.entries(GRADES).map(([key, label]) => html`<button class="btn grade ${key}" data-action="grade" data-value="${key}"><strong>${label}</strong><small>${until(nextInterval(card, key))}</small></button>`)}</div><p class="muted small center">How well did you know it? Under each answer is when the card comes back.</p>`
      : html`<button class="btn primary round-show" data-action="flip">Show answer</button>`}
  </div>`;
}

function start(deck) {
  const queue = dueCards(store.state.cards, todayKey(), deck).map(c => c.id);
  if (!queue.length) return;
  round = { deck, queue, shown: false, total: queue.length, done: 0 };
  refresh();
  window.scrollTo(0, 0);
}

export default {
  title: 'Flashcards',
  leave() { round = null; open = null; query = ''; },
  render({ state }) {
    if (round) return roundView();
    const today = todayKey();
    const { cards } = state;
    if (!cards.length) {
      return html`${pageHeader({ eyebrow: 'Mind', title: 'Flashcards', subtitle: 'Learn anything, a few minutes a day.' })}
        ${empty({ iconName: 'cards', title: 'Make your first card', text: 'A word in a new language, a fact from a book, a step of a skill. Nexus brings each card back just before you would forget it.', action: { id: 'add', label: 'New card' } })}
        <div class="center"><button class="btn" data-action="many">Add many at once</button> <button class="btn" data-action="from-book">${icon('book')} From my book notes</button></div>`;
    }
    const due = dueCards(cards, today).length;
    const next = cards.map(c => c.due).filter(d => d > today).sort()[0];
    const listed = open === null ? [] : cards.filter(c => c.deck === open && matches(query, c.front, c.back)).sort((a, b) => a.front.localeCompare(b.front));
    return html`
      ${pageHeader({ eyebrow: 'Mind', title: 'Flashcards', subtitle: 'Learn anything, a few minutes a day.', actions: html`<button class="btn" data-action="many">Add many</button>${state.books.some(b => b.notes) ? html`<button class="btn" data-action="from-book">${icon('book')} From a book</button>` : ''}${primaryButton('add', 'New card')}` })}
      <section class="panel nudge">${icon('cards')}
        <div><strong>${due ? `${plural(due, 'card')} waiting for you` : 'Nothing to go through now'}</strong><p class="muted small">${due ? 'A few minutes is enough. Missed days are no problem.' : next ? `The next one comes back ${relDay(next).toLowerCase().replace(/^in /, 'in ')}.` : ''}</p></div>
        ${due ? html`<button class="btn primary" data-action="review">${icon('play')} Start</button>` : ''}</section>
      <div class="stats">
        ${stat('Cards', cards.length)}
        ${stat('Known well', cards.filter(c => c.interval >= KNOWN_DAYS).length, `come back after ${KNOWN_DAYS} days or more`)}
      </div>
      ${panel('Decks', html`<ul class="plain-list">${decks(cards, today).map(d => html`<li>
        <button class="link food" data-action="deck" data-name="${d.name}" aria-expanded="${open === d.name}">${d.name}<span class="muted small">${plural(d.count, 'card')} · ${d.known} known well</span></button>
        ${d.due ? html`<button class="btn sm primary" data-action="review" data-name="${d.name}">${d.due} to do</button>` : html`<span class="small good-text">${icon('tick')} done</span>`}</li>`)}</ul>`)}
      ${open === null ? '' : panel(open, html`
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search these cards" value="${query}" data-input="search" data-focus-key="card-search" aria-label="Search these cards"></label>
        <ul class="plain-list">${listed.slice(0, 200).map(c => html`<li><button class="link food" data-action="edit" data-id="${c.id}">${c.front}<span class="muted small">${c.back}</span></button><span class="muted small">${c.due <= today ? 'now' : fmtDate(c.due)}</span></li>`)}</ul>
        ${listed.length ? '' : html`<p class="muted small pad">No cards match.</p>`}`, { sub: 'Tap a card to change it. On the right is when it comes back.', action: html`<button class="btn sm" data-action="deck" data-name="${open}">Close</button>` })}`;
  },
  mount(root, { params }) { openFromParams(params, 'cards', edit); },
  actions: {
    add: () => edit(),
    many: () => addMany(),
    'from-book': () => { pickBook(); },
    edit: el => edit(store.find('cards', el.dataset.id)),
    deck: el => { open = open === el.dataset.name ? null : el.dataset.name; query = ''; refresh(); },
    search: el => { query = el.value; refresh(); },
    review: el => start(el.dataset.name ?? null),
    stop: () => { round = null; refresh(); },
    flip: () => { round.shown = true; refresh(); },
    grade: el => {
      const card = store.find('cards', round.queue[0]);
      const grade = el.dataset.value;
      const rest = round.queue.slice(1);
      // A card that was not known comes back a few cards later in the same round.
      if (grade === 'again') rest.splice(Math.min(4, rest.length), 0, card.id);
      round = { ...round, queue: rest, shown: false, done: round.done + (grade === 'again' ? 0 : 1) };
      store.update('cards', card.id, answer(card, grade, todayKey()));
    },
  },
};
