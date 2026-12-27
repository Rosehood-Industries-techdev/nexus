// The donation pages, and the question on the Wealth page. They open in the normal browser, and nothing from Nexus is sent along.
import { store } from '../store.js';
import { html, icon, openDialog } from '../ui.js';
import { todayKey } from '../util.js';
import { whenUnlocked } from '../lock.js';
import { askNow, links } from '../logic/support.js';
import { update } from '../updates.js';

export function openSupport({ asked = false } = {}) {
  return openDialog({
    title: 'Support the developer',
    body: html`<p>Nexus is free, has no ads, and keeps your data on your device. If it helps you, a small tip helps to keep it going.</p>
      <div class="support-links">${links().map(l => html`<a class="btn" href="${l.url}" target="_blank" rel="noopener noreferrer" data-close>${icon('heart')} <span><strong>${l.label}</strong><small class="muted">${l.note}</small></span></a>`)}</div>
      <p class="muted small">This opens a page in your browser. Nothing from Nexus is shared.</p>
      ${asked ? html`<button type="button" class="link small support-never" data-close data-never>Don't ask again</button>` : ''}`,
    onOpen: dialog => {
      dialog.querySelector('.btn[data-close]:not(a)').textContent = asked ? 'Not now' : 'Close';
      dialog.querySelector('[data-never]')?.addEventListener('click', () => store.setSettings({ supportAsked: 'never' }));
    },
  });
}

/** Asks now and then, a moment after the Wealth page opened, and never over something else that is open. Not in the Google Play version, which has its own rules for payments. */
export function askForSupport() {
  if (!askNow(store.state, todayKey())) return;
  setTimeout(async () => {
    await whenUnlocked();
    if (!location.hash.startsWith('#/wealth') || document.querySelector('dialog[open]') || update.byStore || !askNow(store.state, todayKey())) return;
    store.setSettings({ supportAsked: todayKey() }); // seen, whatever the user does with it
    openSupport({ asked: true });
  }, 1500);
}
