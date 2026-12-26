// The "Photo of the slip" part of a payment's form, and looking at a photo.
import { html, icon, openDialog, toast } from '../ui.js';
import { isNative } from '../native.js';
import { MOST_PHOTOS } from '../logic/photos.js';
import { keepPhoto, photoUrl, shrink } from '../photos.js';

/** Shows a photo as large as the screen; a tap shows it at full size, to read the small print. */
export async function showPhoto(url) {
  await openDialog({ title: 'Slip', wide: true, body: html`<button type="button" class="slip-full" aria-label="Zoom in or out"><img alt="Photo of the slip"></button>`, onOpen: dialog => {
    dialog.querySelector('img').src = url;
    dialog.querySelector('.btn[data-close]').textContent = 'Close';
    const button = dialog.querySelector('.slip-full');
    button.addEventListener('click', () => button.classList.toggle('zoomed'));
  } });
}
export async function openSlip(tx) {
  const urls = (await Promise.all((tx.photos || []).map(photoUrl))).filter(Boolean);
  if (!urls.length) { toast('This photo is not on this device. A backup file that was made with it can bring it back.', { timeout: 7000 }); return; }
  for (const url of urls) await showPhoto(url);
}

/** Adds the photo part to the form that is open. Returns `save()`, which keeps the new photos and gives back all ids. */
export function slipField(ids = []) {
  let list = ids.map(id => ({ id, url: null }));
  const dialog = document.querySelector('dialog.dialog:last-of-type');
  const box = document.createElement('div');
  box.className = 'slips';
  dialog.querySelector('.dialog-body .form-grid').after(box);
  const draw = () => {
    box.innerHTML = String(html`${list.length ? html`<ul class="slip-list">${list.map((p, i) => html`<li><button type="button" class="slip" data-show="${i}" aria-label="Look at photo ${i + 1}">${p.url ? '' : icon('camera')}</button><button type="button" class="slip-remove" data-drop="${i}" aria-label="Remove photo ${i + 1}">${icon('x')}</button></li>`)}</ul>` : ''}
      ${list.length < MOST_PHOTOS ? html`<div class="slip-add">${isNative ? html`<label class="btn sm file-btn">${icon('camera')} Photo of slip<input type="file" accept="image/*" capture="environment" class="sr-only"></label><label class="btn sm file-btn">${icon('up')} From gallery<input type="file" accept="image/*" class="sr-only"></label>`
        : html`<label class="btn sm file-btn">${icon('camera')} Photo of slip<input type="file" accept="image/*" class="sr-only"></label>`}</div>` : ''}`);
    list.forEach((p, i) => { if (p.url) box.querySelector(`[data-show="${i}"]`).append(Object.assign(new Image(), { src: p.url, alt: '' })); });
  };
  box.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.stopPropagation();
    box.classList.add('busy');
    try { list.push({ id: null, url: await shrink(file) }); } catch (error) { toast(error.message, { timeout: 6000 }); }
    box.classList.remove('busy');
    draw();
  });
  box.addEventListener('click', event => {
    const show = event.target.closest('[data-show]');
    const drop = event.target.closest('[data-drop]');
    if (drop) { list = list.filter((_, i) => i !== Number(drop.dataset.drop)); draw(); }
    if (show) { const { url } = list[Number(show.dataset.show)]; if (url) showPhoto(url); else toast('This photo is not on this device.'); }
  });
  draw();
  Promise.all(list.map(async p => { p.url = await photoUrl(p.id); })).then(() => { if (list.some(p => p.url)) draw(); });
  return async () => {
    for (const p of list) if (!p.id) p.id = await keepPhoto(p.url);
    return list.map(p => p.id);
  };
}
