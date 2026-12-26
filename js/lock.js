// The PIN lock screen. It is a modal dialog, so everything behind it cannot be seen, tapped or reached by keyboard,
// and a half-filled form is still there after unlocking.
import { store } from './store.js';
import { deleteAllPhotos } from './photos.js';
import { isNative, capacitor } from './native.js';
import { html, icon, openForm, fieldError, toast } from './ui.js';
import { PIN_PATTERN, createLock, pinMatches, waitAfter, secondsLeft, shouldLock } from './logic/lock.js';

/** Browsers only offer the needed cryptography on secure (https or localhost) pages. */
export const canLock = !!globalThis.crypto?.subtle;
const Privacy = isNative ? capacitor.registerPlugin('Privacy') : null;
const Biometric = isNative ? capacitor.registerPlugin('Biometric') : null;

let screen = null;
let hiddenAt = 0;
let scanning = false;
let scanHidPage = false;
let waiting = []; // what to do once Nexus is unlocked

/** Resolves at once if Nexus is not locked, or else as soon as it is unlocked. */
export const whenUnlocked = () => new Promise(resolve => { if (screen) waiting.push(resolve); else resolve(); });

const waitText = seconds => (seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`);

/** Checks a PIN, counting wrong tries. Resolves to '' if right, or the message to show. */
async function tryPin(pin) {
  const { lock } = store.state;
  const wait = secondsLeft(lock);
  if (wait) return `Too many wrong tries. Wait ${waitText(wait)}.`;
  // Count the try before checking it, so closing the app part-way does not give a free one.
  const fails = (lock.fails || 0) + 1;
  store.setLock({ ...lock, fails, waitUntil: Date.now() + waitAfter(fails) * 1000 }, { silent: true });
  if (await pinMatches(lock, pin)) {
    store.setLock({ ...lock, fails: 0, waitUntil: 0 }, { silent: true });
    return '';
  }
  const next = waitAfter(fails);
  return next ? `Wrong PIN. Wait ${waitText(next)} to try again.` : 'Wrong PIN. Try again.';
}

/** Shows Android's fingerprint or face prompt. Resolves to { ok, message }. */
async function scan(options) {
  if (scanning) return { ok: false, message: '' };
  scanning = true;
  try {
    return await Biometric.verify(options);
  } catch {
    return { ok: false, message: 'Fingerprint or face is not available. Use your PIN.' };
  } finally {
    scanning = false;
  }
}

/** Offers fingerprint or face on the lock screen. The PIN always works too. */
async function scanToUnlock() {
  const current = screen;
  const { ok, message } = await scan({ title: 'Unlock Nexus', cancel: 'Use PIN' });
  if (!current || screen !== current) return;
  if (ok) {
    store.setLock({ ...store.state.lock, fails: 0, waitUntil: 0 }, { silent: true });
    hide();
    return;
  }
  if (message) current.querySelector('.lock-message').textContent = message;
  if (document.visibilityState === 'visible') current.querySelector('#lock-pin').focus();
}

function hide() {
  const old = screen;
  screen = null; // first, so its close event does not bring it back
  old.close();
  old.remove();
  waiting.splice(0).forEach(resolve => resolve());
  hiddenAt = 0; // the prompt itself can briefly hide the page; that must not lock Nexus again
}

/** `ask: false` leaves the fingerprint prompt to its button, for when someone locks Nexus on purpose. */
export function lockNow({ ask = true } = {}) {
  if (screen || !store.state.lock || !canLock) return;
  const bio = !!Biometric && !!store.state.lock.bio;
  screen = document.createElement('dialog');
  screen.id = 'lock';
  screen.setAttribute('closedby', 'none');
  screen.setAttribute('aria-labelledby', 'lock-title');
  screen.innerHTML = String(html`
    <form class="lock-form" novalidate>
      <img src="icon.svg" alt="" width="64" height="64">
      <h1 id="lock-title">Nexus is locked</h1>
      <label for="lock-pin" class="muted">Enter your PIN</label>
      <input id="lock-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" enterkeyhint="go">
      <p class="lock-message" role="alert"></p>
      <button class="btn primary">${icon('lock')} Unlock</button>
      ${bio ? html`<button type="button" class="btn" data-scan>${icon('fingerprint')} Use fingerprint or face</button>` : ''}
      <button type="button" class="link small" data-forgot>Forgot your PIN?</button>
      <div class="lock-erase" hidden>
        <p class="muted small">Nexus cannot recover a PIN. You can erase everything on this device, start again and import a backup if you have one.</p>
        <label class="small" for="lock-erase">Type ERASE to confirm</label>
        <input id="lock-erase" autocomplete="off" autocapitalize="characters">
        <button type="button" class="btn danger" data-erase disabled>Erase all data</button>
      </div>
    </form>`);
  const current = screen;
  const input = screen.querySelector('#lock-pin');
  const message = screen.querySelector('.lock-message');
  const eraseWord = screen.querySelector('#lock-erase');
  const eraseButton = screen.querySelector('[data-erase]');
  let busy = false;

  const submit = async () => {
    if (busy || !input.value) return;
    busy = true;
    const problem = await tryPin(input.value).catch(() => 'Could not check the PIN. Try again.');
    busy = false;
    if (screen !== current) return;
    if (!problem) { hide(); return; }
    input.value = '';
    message.textContent = problem;
    input.focus();
  };
  screen.querySelector('form').addEventListener('submit', event => { event.preventDefault(); submit(); });
  input.addEventListener('input', () => { if (input.value.length === store.state.lock.length) submit(); });
  screen.querySelector('[data-scan]')?.addEventListener('click', scanToUnlock);
  screen.querySelector('[data-forgot]').addEventListener('click', () => {
    const box = screen.querySelector('.lock-erase');
    box.hidden = !box.hidden;
    if (!box.hidden) eraseWord.focus();
  });
  eraseWord.addEventListener('input', () => { eraseButton.disabled = eraseWord.value.trim().toUpperCase() !== 'ERASE'; });
  eraseWord.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
  eraseButton.addEventListener('click', () => {
    store.reset();
    deleteAllPhotos();
    store.discardDamagedCopy();
    store.setLock(null);
    document.querySelectorAll('dialog.dialog').forEach(d => d.remove());
    hide();
    toast('Everything was erased.');
  });

  // Nothing but the right PIN closes it.
  screen.addEventListener('cancel', event => event.preventDefault());
  screen.addEventListener('close', () => { if (screen === current && !current.open) current.showModal(); });
  document.body.append(screen);
  screen.showModal();
  // Leave the keyboard closed while the prompt is up. If Nexus is out of sight, it asks on return instead.
  if (bio && ask) {
    if (document.visibilityState === 'visible') scanToUnlock();
  } else input.focus();
}

const showPreview = () => Privacy?.hidePreview({ hidden: !!store.state.lock }).catch(() => {});

/** Locks at start-up and after being out of sight. Call before the first page is drawn. */
export function startLock() {
  if (!canLock) return;
  showPreview();
  lockNow();
  document.addEventListener('visibilitychange', () => {
    const { lock } = store.state;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      scanHidPage = scanning;
      if (lock?.after === 0) lockNow();
    } else if (screen) {
      // Ask again on return, unless the prompt was what hid the page: that would never let anyone reach the PIN.
      if (lock?.bio && Biometric && !scanHidPage) scanToUnlock();
    } else if (shouldLock(lock, hiddenAt)) lockNow();
  });
  // A dialog opened while locked (say, after choosing a file) would sit on top: put the lock back in front.
  new MutationObserver(() => {
    if (!screen || [...document.querySelectorAll('dialog[open]')].pop() === screen) return;
    const current = screen;
    screen = null;
    current.close();
    document.body.append(current);
    screen = current;
    current.showModal();
  }).observe(document.body, { childList: true });
}

/* ---------- Settings ---------- */
const pinField = (name, label, hint) => ({ name, label, type: 'password', inputmode: 'numeric', required: true, hint });

/** Sets a first PIN, or changes it after asking for the current one. */
export function choosePin() {
  const { lock } = store.state;
  openForm({
    title: lock ? 'Change PIN' : 'Set a PIN',
    fields: [
      ...(lock ? [pinField('current', 'Current PIN')] : []),
      pinField('pin', 'New PIN', '4 to 8 digits. It cannot be recovered if you forget it, so keep a backup too.'),
      pinField('again', 'Repeat the new PIN'),
    ],
    submitLabel: lock ? 'Change PIN' : 'Turn on lock',
    onSubmit: async (data, form) => {
      if (!PIN_PATTERN.test(data.pin)) return fieldError(form, 'pin', 'Use 4 to 8 digits.');
      if (data.pin !== data.again) return fieldError(form, 'again', 'The two PINs are not the same.');
      if (lock) {
        const problem = await tryPin(data.current);
        if (problem) return fieldError(form, 'current', problem);
      }
      store.setLock({ ...await createLock(data.pin, lock?.after ?? 1), bio: !!lock?.bio });
      showPreview();
      toast(lock ? 'PIN changed.' : 'App lock is on.');
    },
  });
}

export function removePin() {
  openForm({
    title: 'Turn off app lock',
    fields: [pinField('current', 'Current PIN')],
    submitLabel: 'Turn off',
    onSubmit: async (data, form) => {
      const problem = await tryPin(data.current);
      if (problem) return fieldError(form, 'current', problem);
      store.setLock(null);
      showPreview();
      toast('App lock is off.');
    },
  });
}

export const canScan = !!Biometric;

/** Turns fingerprint or face unlock on, after one successful check, or off. */
export async function toggleScan() {
  if (store.state.lock.bio) {
    store.setLock({ ...store.state.lock, bio: false });
    toast('Fingerprint or face unlock is off.');
    return;
  }
  const { status } = await Biometric.check().catch(() => ({ status: 'unavailable' }));
  if (status !== 'ready') {
    toast(status === 'none-enrolled'
      ? 'Add a fingerprint or face in your phone\'s settings first.'
      : 'This phone has no fingerprint or face unlock that apps can use.', { timeout: 6000 });
    return;
  }
  const { ok, message } = await scan({ title: 'Turn on fingerprint or face', cancel: 'Cancel' });
  if (!ok) { if (message) toast(message, { timeout: 6000 }); return; }
  if (!store.state.lock) return;
  store.setLock({ ...store.state.lock, bio: true });
  toast('Fingerprint or face unlock is on.');
}
