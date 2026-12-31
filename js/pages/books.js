import { store } from '../store.js';
import { html, icon, empty, bar, openForm, fieldError } from '../ui.js';
import { readingProgress } from '../logic/reading.js';
import { pct, plural, todayKey, fmtDate, fmtNumber, matches, sum, fmtExact } from '../util.js';
import { refresh } from '../app.js';
import { cardsFromBook } from './book-cards.js';
import { pageHeader, primaryButton, stat, segmented, removeWithUndo, openFromParams, stars } from './common.js';

const STATUS = { reading: 'Reading', want: 'Want to read', finished: 'Finished' };
const FILTERS = { all: 'All', reading: 'Reading', want: 'Want to read', finished: 'Finished' };
let filter = 'all';
let query = '';

const fields = [
  { name: 'title', label: 'Title', required: true, placeholder: 'e.g. Deep Work' },
  { name: 'author', label: 'Author', half: true },
  { name: 'genre', label: 'Genre', half: true, placeholder: 'e.g. Productivity', more: true },
  { name: 'status', label: 'Status', type: 'select', options: STATUS, half: true },
  { name: 'rating', label: 'Rating', type: 'select', options: { 0: 'Not rated', 1: '★', 2: '★★', 3: '★★★', 4: '★★★★', 5: '★★★★★' }, half: true, more: true },
  { name: 'pages', label: 'Total pages', type: 'number', min: 0, half: true },
  { name: 'pagesRead', label: 'Pages read', type: 'number', min: 0, half: true, more: true },
  { name: 'notes', label: 'Notes and takeaways', type: 'textarea', rows: 5, more: true, hint: 'Write one thought on each line. Nexus can turn them into flashcards.' },
];

/** Keeps status, pages and dates consistent whichever field the user changed. */
function tidy(data, previous = {}) {
  const book = { ...data, rating: Number(data.rating) || 0 };
  if (book.pages && book.pagesRead > book.pages) book.pagesRead = book.pages;
  // Reading the last page finishes the book, the same as "Update progress" does.
  if (book.status === 'reading' && book.pages && book.pagesRead >= book.pages) book.status = 'finished';
  if (book.status === 'finished') {
    if (book.pages) book.pagesRead = book.pages;
    book.finishedAt = previous.finishedAt || todayKey();
  } else {
    book.finishedAt = null;
    if (book.status === 'reading' && !previous.startedAt) book.startedAt = todayKey();
  }
  return book;
}

function edit(book) {
  return openForm({
    openMore: !!book,
    title: book ? 'Edit book' : 'Add a book',
    fields,
    values: book || { status: 'reading', rating: 0 },
    submitLabel: book ? 'Save changes' : 'Add book',
    onSubmit: (data, form) => {
      if (data.pages && data.pagesRead > data.pages) return fieldError(form, 'pagesRead', `Pages read can't be more than the book's ${data.pages} pages.`);
      book ? store.update('books', book.id, tidy(data, book)) : store.add('books', tidy(data));
    },
    onDelete: book ? () => removeWithUndo('books', book.id, `“${book.title}”`) : null,
  });
}

export const addBook = () => edit();

function logPages(book) {
  openForm({
    title: `Update progress · ${book.title}`,
    fields: [{ name: 'pagesRead', label: `Page you're on${book.pages ? ` (of ${book.pages})` : ''}`, type: 'number', min: 0, max: book.pages || undefined, required: true }],
    values: { pagesRead: book.pagesRead || 0 },
    submitLabel: 'Update',
    onSubmit: ({ pagesRead }) => {
      const finished = book.pages && pagesRead >= book.pages;
      store.update('books', book.id, tidy({ ...book, pagesRead, status: finished ? 'finished' : 'reading' }, book));
    },
  });
}

function setGoal() {
  const { readingGoal } = store.state.settings;
  const year = new Date().getFullYear();
  const late = new Date().getMonth() >= 9; // setting a goal for a year that is nearly over makes little sense
  openForm({
    title: 'Reading goal',
    fields: [
      { name: 'books', label: 'Books a year', type: 'number', min: 1, max: 1000, step: 1, required: true, half: true },
      { name: 'year', label: 'Starting', type: 'select', options: { [year]: `This year (${year})`, [year + 1]: `1 January ${year + 1}` }, half: true },
    ],
    values: { books: readingGoal?.books || 12, year: Math.max(year, readingGoal?.year || (late ? year + 1 : year)) },
    onSubmit: data => { store.setSettings({ readingGoal: { books: data.books, year: Number(data.year) } }); },
    onDelete: readingGoal ? () => { store.setSettings({ readingGoal: null }); } : null,
    deleteLabel: 'Remove goal',
  });
}

function goalPanel(state) {
  const p = readingProgress(state.books, state.settings.readingGoal, todayKey());
  if (!p) return html`<section class="panel nudge reading-goal">${icon('target')}<div><strong>Set a reading goal</strong><p class="muted small">Pick a number of books for the year, and see if you are on track.</p></div><button class="btn sm" data-action="goal">Set a goal</button></section>`;
  const status = !p.started ? `Starts on 1 January ${p.year}.` : !p.left ? 'You reached your goal!' : p.ahead > 0 ? `${plural(p.ahead, 'book')} ahead.` : p.ahead < 0 ? `${plural(-p.ahead, 'book')} behind.` : 'Right on track.';
  return html`<section class="panel reading-goal"><div class="cat-head"><strong>Reading goal ${p.year}</strong><button class="btn sm" data-action="goal">Change</button></div>
    ${bar(pct(p.done, p.goal), { tone: p.left ? '' : 'good', label: `${p.done} of ${p.goal} books` })}
    <p class="small"><strong>${p.done} of ${plural(p.goal, 'book')}.</strong> ${status} ${p.started && p.left ? html`<span class="muted">${plural(p.left, 'book')} to go, about one every ${p.pace === 1 ? 'day' : `${p.pace} days`}.</span>` : ''}</p></section>`;
}

const hue = text => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function card(b) {
  const progress = b.status === 'finished' ? 100 : pct(b.pagesRead, b.pages);
  return html`<article class="book">
    <button class="book-cover" style="--hue:${hue(b.title)}" data-action="edit" data-id="${b.id}" aria-label="Edit ${b.title}">
      <span>${(b.title || '?').trim().charAt(0).toUpperCase()}</span>
    </button>
    <div class="book-body">
      <span class="pill ${b.status}">${STATUS[b.status] || 'Reading'}</span>
      <h3><button class="link" data-action="edit" data-id="${b.id}">${b.title}</button></h3>
      <p class="muted small">${b.author || 'Unknown author'}${b.genre ? ` · ${b.genre}` : ''}</p>
      ${b.status === 'want' ? '' : html`<div class="book-progress">${bar(progress, { label: `${progress}% read` })}<span class="small muted">${b.pages ? `${fmtNumber(b.pagesRead || 0)} / ${fmtNumber(b.pages)}` : `${progress}%`}</span></div>`}
      ${b.status === 'finished' ? html`<div class="book-foot">${stars(b.rating)}<span class="small muted">${b.finishedAt ? `Finished ${fmtDate(b.finishedAt)}` : ''}</span></div>` : html`
        <div class="book-foot">
          ${b.status === 'reading' ? html`<button class="btn sm" data-action="log" data-id="${b.id}">Update progress</button>` : html`<button class="btn sm" data-action="start" data-id="${b.id}">Start reading</button>`}
          <button class="icon-btn" data-action="edit" data-id="${b.id}" aria-label="Edit ${b.title}">${icon('edit')}</button>
        </div>`}
      ${String(b.notes || '').trim() ? html`<button class="btn sm book-cards" data-action="cards" data-id="${b.id}">${icon('cards')} Flashcards from my notes</button>` : ''}
    </div>
  </article>`;
}

export default {
  title: 'Books',
  render({ state }) {
    const list = state.books.filter(b => (filter === 'all' || b.status === filter) && matches(query, b.title, b.author, b.genre));
    const year = String(new Date().getFullYear());
    const finishedThisYear = state.books.filter(b => b.status === 'finished' && String(b.finishedAt || '').startsWith(year)).length;
    const pagesRead = sum(state.books, b => (b.status === 'finished' ? b.pages : b.pagesRead));
    const rated = state.books.filter(b => b.rating > 0);
    const order = { reading: 0, want: 1, finished: 2 };
    list.sort((a, b) => order[a.status] - order[b.status] || String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));

    return html`
      ${pageHeader({ eyebrow: 'Mind', title: 'Books', subtitle: 'Your reading list, progress and takeaways.', actions: primaryButton('add', 'Add book') })}
      <div class="stats">
        ${stat('Reading now', state.books.filter(b => b.status === 'reading').length)}
        ${stat(`Finished in ${year}`, finishedThisYear)}
        ${stat('Pages read', fmtNumber(pagesRead))}
        ${stat('Average rating', rated.length ? fmtExact(Math.round(sum(rated, b => b.rating) / rated.length * 10) / 10) : '–', rated.length ? `from ${rated.length} rated` : 'Rate finished books')}
      </div>
      ${state.books.length ? html`
        ${goalPanel(state)}
        <div class="toolbar">
          ${segmented('filter', FILTERS, filter, 'Filter books')}
          <label class="search-field">${icon('search')}<input type="search" placeholder="Search books" value="${query}" data-input="search" data-focus-key="book-search" aria-label="Search books"></label>
        </div>
        ${list.length ? html`<div class="book-grid">${list.map(card)}</div>` : html`<p class="muted center pad">No books match this filter.</p>`}`
        : empty({ iconName: 'book', title: 'Start your library', text: 'Add the book you are reading now, or the next one on your list.', action: { id: 'add', label: 'Add your first book' } })}`;
  },
  mount(root, { params }) { openFromParams(params, 'books', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('books', el.dataset.id)),
    cards: el => { cardsFromBook(store.find('books', el.dataset.id)); },
    goal: () => setGoal(),
    log: el => logPages(store.find('books', el.dataset.id)),
    start: el => { const b = store.find('books', el.dataset.id); store.update('books', b.id, tidy({ ...b, status: 'reading' }, b)); },
    filter: el => { filter = el.dataset.value; refresh(); },
    search: el => { query = el.value; refresh(); },
  },
};
