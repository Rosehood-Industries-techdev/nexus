// Turns the notes of a book into flashcards. The user checks and changes them before they are added.
import { store } from '../store.js';
import { html, icon, openDialog, toast } from '../ui.js';
import { plural, todayKey, uid } from '../util.js';
import { suggestCards } from '../logic/book-cards.js';

const sameDeck = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const cardsOf = title => store.state.cards.filter(c => sameDeck(c.deck, title));

export async function cardsFromBook(book) {
  const known = cardsOf(book.title);
  const cards = suggestCards(book.notes, known);
  if (!cards.length) {
    toast(known.length ? 'Your notes are already in your flashcards. Write some more, then try again.' : 'Write a few things you want to remember in the book’s notes first, one on each line.', { timeout: 8000 });
    return;
  }
  await openDialog({
    title: `${plural(cards.length, 'card')} from your notes`, submitLabel: 'Add cards',
    body: html`<p class="muted small plan-intro" tabindex="-1" autofocus>Check them before they are added to the deck “${book.title}”. You can change every card.</p>
      ${cards.map((c, i) => html`<div class="made-card"><input type="checkbox" ${c.sure ? 'checked' : ''} aria-label="Add card ${i + 1}"><div>
        <textarea rows="2" data-front aria-label="Front of card ${i + 1}">${c.front}</textarea><textarea rows="${c.back.length > 40 ? 2 : 1}" data-back aria-label="Back of card ${i + 1}">${c.back}</textarea></div></div>`)}`,
    onOpen: dialog => {
      const button = dialog.querySelector('[type=submit]');
      const count = () => { const n = dialog.querySelectorAll('.made-card :checked').length; button.textContent = n ? `Add ${plural(n, 'card')}` : 'Add cards'; button.disabled = !n; };
      // Changing a card means it is wanted.
      dialog.addEventListener('input', event => { const row = event.target.closest('.made-card'); if (row && event.target.matches('textarea')) row.querySelector('[type=checkbox]').checked = true; count(); });
      count();
    },
    onSubmit: form => {
      const createdAt = new Date().toISOString();
      const deck = known[0]?.deck || book.title;
      const added = [...form.querySelectorAll('.made-card')].filter(row => row.querySelector(':checked'))
        .map(row => ({ id: uid(), createdAt, front: row.querySelector('[data-front]').value.trim(), back: row.querySelector('[data-back]').value.trim(), deck, due: todayKey(), interval: 0, reviews: 0 })).filter(c => c.front && c.back);
      if (!added.length) return false;
      store.replace({ ...store.state, cards: [...added, ...store.state.cards] });
      const ids = new Set(added.map(c => c.id));
      toast(`${plural(added.length, 'card')} added to your flashcards.`, { timeout: 8000, actionLabel: 'Undo', onAction: () => store.replace({ ...store.state, cards: store.state.cards.filter(c => !ids.has(c.id)) }) });
      return true;
    },
  });
}

/** Asks which book, from those with notes. */
export async function pickBook() {
  const books = store.state.books.filter(b => String(b.notes || '').trim());
  if (!books.length) { toast('None of your books have notes yet. Open a book and write down what you want to remember.', { timeout: 8000 }); return; }
  let chosen = books.length === 1 ? books[0].id : null;
  if (!chosen) await openDialog({
    title: 'Which book?',
    body: html`<ul class="plain-list">${books.map(b => html`<li><button type="button" class="link food" data-close data-book="${b.id}">${b.title}<span class="muted small">${b.author || ''}</span></button>${icon('right')}</li>`)}</ul>`,
    onOpen: dialog => dialog.addEventListener('click', event => { chosen = event.target.closest('[data-book]')?.dataset.book || chosen; }, true),
  });
  if (chosen) await cardsFromBook(store.find('books', chosen));
}
