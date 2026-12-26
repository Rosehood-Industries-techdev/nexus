// Voice typing for notes and the journal. Only in the phone app, and only with speech recognition that runs on the phone
// itself (VoicePlugin): in a browser it would send the sound to a server.
import { html, icon, confirmDialog, toast } from './ui.js';
import { capacitor, isNative } from './native.js';
import { insertSpoken } from './logic/voice.js';

const Voice = isNative ? capacitor.registerPlugin('Voice') : null;
export const canSpeak = isNative;

let now = null; // { box, partial, at }: the text box being filled, by its selector
let starting = false;
let waiting = null;
const done = []; // who waits for the last words

const bar = () => document.getElementById('voice');
function paint(text, ending = false) {
  // An open dialog covers the page, so it has a place of its own for the bar.
  if (!bar()) (document.querySelector('dialog[open] [data-voice-place]') || document.body).insertAdjacentHTML('beforeend', String(html`<div id="voice" class="voice" role="status"><span class="voice-dot" aria-hidden="true"></span><p></p><button class="btn sm danger">${icon('stop')} Stop</button></div>`));
  bar().querySelector('p').textContent = text || 'Listening…';
  bar().querySelector('button').disabled = ending;
  bar().querySelector('button').onclick = stopVoice;
}

function write(said) {
  const el = document.querySelector(now.box);
  if (!el || !said) return;
  // Where the cursor was at the start, then after each piece, unless the person moved on to typing.
  const result = insertSpoken(el.value, said, Math.min(now.at ?? el.value.length, el.value.length));
  el.value = result.text;
  now.at = result.at;
  el.setSelectionRange(result.at, result.at);
  el.scrollTop = result.at >= el.value.length ? el.scrollHeight : el.scrollTop;
  el.dispatchEvent(new Event('input', { bubbles: true })); // saves it, as typing does
}

function finish() {
  clearTimeout(waiting);
  if (now?.partial) write(now.partial); // words Android had heard but not yet confirmed
  now = null;
  bar()?.remove();
  done.splice(0).forEach(tell => tell());
}

/** Stops, and waits a moment for the last words. */
export function stopVoice() {
  if (!now) return;
  paint(now.partial || 'Just a moment…', true);
  Voice.stop().catch(() => {});
  clearTimeout(waiting);
  waiting = setTimeout(() => { Voice.cancel().catch(() => {}); finish(); }, 6000); // Android gives up after four
}
/** Stops, and resolves once the last words are written. */
export const voiceDone = () => (now ? new Promise(tell => { done.push(tell); stopVoice(); }) : Promise.resolve());
/** Stops at once, before another note or page is shown, so nothing lands in the wrong place. */
export function endVoice() {
  if (!now) return;
  Voice.cancel().catch(() => {});
  finish();
}

Voice?.addListener('voice', ({ type, text, language, name }) => {
  if (!now) return;
  if (type === 'ready') paint('');
  else if (type === 'partial') { now.partial = text; paint(text, bar()?.querySelector('button').disabled); }
  else if (type === 'final') { now.partial = ''; write(text); paint('', bar()?.querySelector('button').disabled); }
  else {
    finish();
    if (type === 'language') offerLanguage(language, name).catch(() => toast('The download could not start.'));
    if (type === 'error') toast(`Voice typing stopped. Tap Speak to try again. (Code ${text})`, { timeout: 8000 });
  }
});
document.addEventListener('input', event => { if (now && event.isTrusted && event.target.matches?.(now.box)) now.at = event.target.selectionStart; });

const SORRY = 'This phone cannot turn speech into text without the internet, so Nexus leaves it off to keep your words private.';

async function fetchLanguage(language) {
  await Voice.download({ language });
  // Some phones show a screen of their own first, with the size.
  toast('If Android asks, tap Download there too. Then try the microphone again in a few minutes.', { timeout: 9000 });
}

async function offerLanguage(language, name) {
  if (await confirmDialog(`Android first needs to download ${name} for speech, once. After that it works without the internet. Android does the download itself, and nothing you say or write is sent.`, { title: 'Download the language?', confirmLabel: 'Download', danger: false })) await fetchLanguage(language);
}

/** Starts writing down what is said into the text box `box` (a selector), or stops if it was already listening. */
export async function toggleVoice(box) {
  if (now) { stopVoice(); return; }
  if (starting) return;
  starting = true;
  const page = location.hash;
  try {
    const el = document.querySelector(box);
    const at = document.activeElement === el ? el.selectionStart : el.value.length;
    document.activeElement?.blur(); // the keyboard would cover the text
    const { status, language, name } = await Voice.start();
    if (status === 'listening') {
      if (location.hash !== page || !document.querySelector(box)) { Voice.cancel(); return; }
      now = { box, partial: '', at };
      paint('Getting ready…');
    } else if (status === 'download') await offerLanguage(language, name);
    else if (status === 'downloading') toast(`Android is still getting ${name}. Try again in a few minutes. If it stays like this, check that you are on Wi-Fi.`, { timeout: 9000, actionLabel: 'Download again', onAction: () => fetchLanguage(language).catch(() => toast('The download could not start.')) });
    else if (status === 'denied') toast('Nexus may not use the microphone. You can allow it in Android’s settings, under Apps, Nexus, Permissions.', { timeout: 8000 });
    else if (status === 'no-language') toast('This phone does not have your language for speech without the internet.', { timeout: 8000 });
    else if (status === 'unavailable') toast(SORRY, { timeout: 9000 });
  } catch {
    toast('Voice typing could not start. Try again.');
  } finally {
    starting = false;
  }
}
