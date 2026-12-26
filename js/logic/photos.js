// Which photos of slips are still used, and which may go. The photos themselves are kept by js/photos.js.
export const MOST_PHOTOS = 4;       // on one payment
export const GRACE_DAYS = 14;       // a photo nothing points to is kept this long, for undo and earlier backups
export const BACKUP_BYTES = 25e6;   // of photos in one backup file

export const usedPhotos = transactions => new Set(transactions.flatMap(t => t.photos || []));

/**
 * `seen`: { id: time it was first found unused }. Returns the new list and the ids that may be deleted.
 */
export function sortUnused(stored, transactions, seen, now = Date.now()) {
  const used = usedPhotos(transactions);
  const next = {};
  const remove = [];
  for (const id of stored) {
    if (used.has(id)) continue;
    const since = seen[id] || now;
    if (now - since > GRACE_DAYS * 86400000) remove.push(id);
    else next[id] = since;
  }
  return { seen: next, remove };
}

/** The size that fits within `most` pixels on the long side; small pictures stay as they are. */
export function fit(width, height, most) {
  const scale = Math.min(1, most / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
export const isPhotoId = id => /^[a-z0-9]{6,40}$/.test(id);
