// Photos of slips and in the journal. They are too big for the data document, so each is its own file in the app's private storage,
// or in the browser's own database. A payment or journal day only holds their ids (`photos`).
import { store } from './store.js';
import { isNative, capacitor } from './native.js';
import { uid } from './util.js';
import { BACKUP_BYTES, fit, isPhotoId, photoHolders, sortUnused, usedPhotos } from './logic/photos.js';

const Files = isNative ? capacitor.registerPlugin('Filesystem') : null;
const DIR = 'DATA';
const FOLDER = 'slips';
const SEEN_KEY = 'nexus:unusedPhotos';
const LONGEST = 1400; // pixels; small print on a slip stays readable
const path = id => `${FOLDER}/${id}.jpg`;

/* ---------- Where they are kept ---------- */
let opening = null;
const database = () => (opening ||= new Promise((resolve, reject) => {
  const request = indexedDB.open('nexus-photos', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('photos');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(request.error); };
}));
async function inBrowser(mode, run) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const work = db.transaction('photos', mode);
    const request = run(work.objectStore('photos'));
    work.oncomplete = () => resolve(request.result);
    work.onerror = work.onabort = () => reject(work.error);
  });
}
// `data` is always the JPEG in base64.
const write = (id, data) => (isNative ? Files.writeFile({ path: path(id), data, directory: DIR, recursive: true }) : inBrowser('readwrite', s => s.put(data, id)));
const read = async id => (isNative ? (await Files.readFile({ path: path(id), directory: DIR })).data : inBrowser('readonly', s => s.get(id)));
const remove = id => (isNative ? Files.deleteFile({ path: path(id), directory: DIR }) : inBrowser('readwrite', s => s.delete(id)));
async function stored() {
  if (!isNative) return inBrowser('readonly', s => s.getAllKeys());
  const { files } = await Files.readdir({ path: FOLDER, directory: DIR }).catch(() => ({ files: [] })); // no photo yet
  return files.map(f => f.name.replace(/\.jpg$/, '')).filter(isPhotoId);
}

/* ---------- Taking and showing ---------- */
/** Makes a picture small enough to keep. Drawing it again also drops the place and time a camera hides in the file. */
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('That picture could not be opened. Try another one.'); });
    const [width, height] = fit(image.naturalWidth, image.naturalHeight, LONGEST);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
    clearCamera();
  }
}
/** Keeps a picture made by `shrink` and gives back its id. */
export async function keepPhoto(dataUrl) {
  const id = uid();
  await write(id, dataUrl.split(',')[1]);
  return id;
}
/** The picture as something an <img> can show, or null if it is not on this device. */
export async function photoUrl(id) {
  const data = await read(id).catch(() => null);
  return data ? `data:image/jpeg;base64,${data}` : null;
}

/** The camera leaves its full-size picture in a folder of Nexus's own. The small one is all Nexus needs. */
async function clearCamera() {
  if (!isNative) return;
  const { files } = await Files.readdir({ path: 'Pictures', directory: 'EXTERNAL' }).catch(() => ({ files: [] }));
  for (const f of files) if (/^JPEG_.*\.jpg$/i.test(f.name)) await Files.deleteFile({ path: `Pictures/${f.name}`, directory: 'EXTERNAL' }).catch(() => {});
}

/* ---------- Tidying up and backups ---------- */
/** Deletes photos that nothing has pointed to for a while. */
export async function tidyPhotos() {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    const result = sortUnused(await stored(), photoHolders(store.state), seen);
    for (const id of result.remove) await remove(id).catch(() => {});
    localStorage.setItem(SEEN_KEY, JSON.stringify(result.seen));
    await clearCamera();
  } catch { /* next time */ }
}
export async function deleteAllPhotos() {
  for (const id of await stored().catch(() => [])) await remove(id).catch(() => {});
}

/** The photos for a backup file, newest first: { photoFiles, size, left }, `left` being how many did not fit. */
export async function photosForBackup() {
  const day = item => String(item.date || item.journalDate || item.createdAt || '');
  const ids = [...usedPhotos(photoHolders(store.state).filter(item => item.photos?.length).sort((a, b) => day(b).localeCompare(day(a))))];
  const photoFiles = {};
  let size = 0;
  let left = 0;
  for (const id of ids) {
    const data = await read(id).catch(() => null);
    if (!data) continue;
    if (size + data.length > BACKUP_BYTES) { left += 1; continue; }
    size += data.length;
    photoFiles[id] = data;
  }
  return { photoFiles, size, left };
}
/** Puts the photos of a backup file back. */
export async function restorePhotos(photoFiles) {
  let failed = 0;
  for (const [id, data] of Object.entries(photoFiles || {})) {
    if (!isPhotoId(id) || typeof data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(data)) continue;
    await write(id, data).catch(() => { failed += 1; });
  }
  return failed;
}
