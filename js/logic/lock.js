// PIN lock rules. The PIN itself is never kept, only a salted, slowed-down hash of it.
// This keeps other people using the device out of Nexus. It does not encrypt the data.
export const PIN_PATTERN = /^\d{4,8}$/;
export const LOCK_AFTER = { 0: 'Right away', 1: '1 minute', 5: '5 minutes' };
const ROUNDS = 200000;
const FREE_TRIES = 5;
const MAX_WAIT = 15 * 60;

const toBase64 = bytes => btoa(String.fromCharCode(...bytes));
const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function hashPin(pin, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256)));
}

/** What is saved for a new PIN. `length` lets the lock screen open as soon as the last digit is typed. */
export async function createLock(pin, after = 1) {
  if (!PIN_PATTERN.test(pin)) throw new Error('A PIN is 4 to 8 digits.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { hash: await hashPin(pin, salt, ROUNDS), salt: toBase64(salt), rounds: ROUNDS, length: pin.length, after, fails: 0, waitUntil: 0 };
}

export const pinMatches = async (lock, pin) => (await hashPin(pin, fromBase64(lock.salt), lock.rounds)) === lock.hash;

/** Seconds to wait after this many wrong tries: none for the first four, then 30 s, doubling up to 15 minutes. */
export const waitAfter = fails => (fails < FREE_TRIES ? 0 : Math.min(MAX_WAIT, 30 * 2 ** (fails - FREE_TRIES)));

/** Seconds left before another try. Never longer than the maximum, even if the device's clock was changed. */
export const secondsLeft = (lock, now = Date.now()) => Math.min(MAX_WAIT, Math.max(0, Math.ceil(((lock.waitUntil || 0) - now) / 1000)));

/** Whether Nexus should lock on return, having been out of sight since `hiddenAt`. */
export const shouldLock = (lock, hiddenAt, now = Date.now()) => !!lock && !!hiddenAt && (now < hiddenAt || now - hiddenAt >= lock.after * 60000);
