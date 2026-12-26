// The photos of a journal day: a strip of small pictures, taking or choosing new ones, and looking at one.
import { store } from '../store.js';
import { html, icon, openDialog, toast } from '../ui.js';
import { fmtDate } from '../util.js';
import { isNative } from '../native.js';
import { entryFor, saveEntry } from '../logic/journal.js';
import { MOST_JOURNAL_PHOTOS } from '../logic/photos.js';
import { keepPhoto, photoUrl, shrink } from '../photos.js';

// Pages are drawn again after every change, so the last few pictures stay at hand.
const recent = new Map();
async function urlOf(id) {
  if (!recent.has(id)) {
    const url = await photoUrl(id);
    if (!url) return null;
    recent.set(id, url);
    if (recent.size > 16) recent.delete(recent.keys().next().value);
  }
  return recent.get(id);
}

export const thumbs = entry => (entry?.photos?.length ? html`<ul class="slip-list album">${entry.photos.map((id, i) => html`<li><button type="button" class="slip" data-action="photo" data-photo="${id}" data-day="${entry.journalDate}" aria-label="Look at photo ${i + 1} of ${fmtDate(entry.journalDate)}">${icon('camera')}</button></li>`)}</ul>` : '');
/** The pictures of a day with the buttons to add one. The page needs `albumActions` and `fillThumbs` in its mount. */
export const album = (entry, date) => html`<div class="day-photos">${thumbs(entry)}
  ${(entry?.photos?.length || 0) < MOST_JOURNAL_PHOTOS ? html`<div class="slip-add">${isNative ? html`<button type="button" class="btn sm" data-action="photo-add" data-day="${date}" data-camera="1">${icon('camera')} Take a photo</button>` : ''}<button type="button" class="btn sm" data-action="photo-add" data-day="${date}">${icon(isNative ? 'up' : 'camera')} ${isNative ? 'From gallery' : 'Add a photo'}</button></div>` : ''}</div>`;
export function fillThumbs(root) {
  root.querySelectorAll('[data-photo]').forEach(async button => {
    const url = await urlOf(button.dataset.photo);
    if (url) button.replaceChildren(Object.assign(new Image(), { src: url, alt: '' }));
  });
}

/** Not part of the page, as that may be drawn again while the camera is open. */
const pick = camera => new Promise(resolve => {
  document.getElementById('photo-pick')?.remove();
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: !camera, id: 'photo-pick', hidden: true });
  if (camera) input.setAttribute('capture', 'environment');
  const done = files => { input.remove(); resolve(files); };
  input.addEventListener('change', () => done([...input.files]));
  input.addEventListener('cancel', () => done([]));
  document.body.append(input);
  input.click();
});

async function add(date, camera) {
  const files = await pick(camera);
  let missed = 0;
  for (const file of files) {
    if ((entryFor(store.state.notes, date)?.photos?.length || 0) >= MOST_JOURNAL_PHOTOS) { toast(`A day holds up to ${MOST_JOURNAL_PHOTOS} photos.`); return; }
    let picture;
    try { picture = await shrink(file); } catch { missed += 1; continue; }
    try {
      const id = await keepPhoto(picture);
      saveEntry(store, date, { photos: [...(entryFor(store.state.notes, date)?.photos || []), id] });
    } catch { toast('The photo could not be saved. Your device may be full.', { timeout: 7000 }); return; }
  }
  if (missed) toast(missed === 1 && files.length === 1 ? 'That picture could not be opened. Try another one.' : `${missed} of the pictures could not be opened.`, { timeout: 6000 });
}

async function look(id, date) {
  const url = await urlOf(id);
  const entry = entryFor(store.state.notes, date);
  const put = photos => saveEntry(store, date, { photos });
  await openDialog({
    title: fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }), wide: true, deleteLabel: 'Remove photo',
    body: url ? html`<button type="button" class="slip-full" aria-label="Zoom in or out"><img alt="Photo in your journal"></button>` : html`<p class="muted">This photo is not on this device. A backup file that was made with it can bring it back.</p>`,
    onOpen: dialog => {
      dialog.querySelector('.btn[data-close]').textContent = 'Close';
      const button = dialog.querySelector('.slip-full');
      if (!button) return;
      button.firstElementChild.src = url;
      button.addEventListener('click', () => button.classList.toggle('zoomed'));
    },
    onDelete: () => {
      const before = entry.photos;
      put(before.filter(p => p !== id));
      toast('Photo removed.', { timeout: 8000, actionLabel: 'Undo', onAction: () => put(before) });
    },
  });
}

export const albumActions = {
  'photo-add': el => { add(el.dataset.day, !!el.dataset.camera); },
  photo: el => { look(el.dataset.photo, el.dataset.day); },
};
