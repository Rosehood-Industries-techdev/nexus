// Keeps the phone's home screen widgets in step with the data. In a browser everything here does nothing.
import { store } from './store.js';
import { isNative, capacitor } from './native.js';
import { toast } from './ui.js';
import { applyTicks, widgetData } from './logic/widget.js';

const Widget = isNative ? capacitor.registerPlugin('Widget') : null;
const App = isNative ? capacitor.registerPlugin('App') : null;
const DELAY = 500; // ms; longer than the store needs to save, as the widget forgets its ticks after this

let applied = 0; // the last tick that is in the data now
let lastSent = '';
let timer = null;
let queue = Promise.resolve();

async function sync() {
  const { ticks } = await Widget.ticks();
  const fresh = ticks.filter(t => t.seq > applied);
  if (fresh.length) {
    applyTicks(store, fresh);
    applied = Math.max(...fresh.map(t => t.seq));
    later(); // tell the widget once this has been saved
    return;
  }
  const data = JSON.stringify(widgetData(store.state));
  if (data === lastSent && !ticks.length) return;
  await Widget.update({ data, applied });
  lastSent = data;
}
function syncNow() {
  clearTimeout(timer);
  timer = null;
  queue = queue.then(sync).catch(error => console.warn('The widget could not be updated:', error?.message || error));
}
function later() {
  clearTimeout(timer);
  timer = setTimeout(syncNow, DELAY);
}

export function startWidget() {
  if (!isNative) return;
  store.subscribe(({ state }) => { if (state) later(); });
  Widget.addListener('ticked', syncNow);
  App.addListener('appStateChange', syncNow); // leaving: send what is waiting; returning: it may be another day
  syncNow();
}

/** Asks Android to put a widget on the home screen: the list for today, or the focus timer. */
export async function addWidget({ timer = false } = {}) {
  const { asked } = await Widget.add({ timer }).catch(() => ({ asked: false }));
  if (!asked) toast('Hold an empty spot on your home screen, tap Widgets and look for Nexus.', { timeout: 9000 });
}
