// App shell: routing, navigation, global search, theming, the focus timer and page event wiring.
import { STORAGE_KEY, store } from './store.js';
import { isNative, handleBackButton, onDeviceSaveError, setStatusBarTheme } from './native.js';
import { html, icon, esc, toast } from './ui.js';
import { startLock } from './lock.js';
import { setupQuickAdd } from './quick-add.js';
import { startReminders } from './reminders.js';
import { startAutoBackup } from './backup.js';
import { startUpdates } from './updates.js';
import { startWidget } from './widget.js';
import { startShared } from './shared.js';
import { tidyPhotos } from './photos.js';
import { matches, fmtDate, fmtMinutes, todayKey } from './util.js';
import { finishTimer } from './logic/timer.js';
import { computeXP, levelInfo } from './logic/leveling.js';

import dashboard from './pages/dashboard.js';
import books from './pages/books.js';
import skills from './pages/skills.js';
import languages from './pages/languages.js';
import certificates from './pages/certificates.js';
import cards from './pages/cards.js';
import journal from './pages/journal.js';
import review from './pages/review.js';
import checkin from './pages/checkin.js';
import notes from './pages/notes.js';
import tasks from './pages/tasks.js';
import habits from './pages/habits.js';
import workouts from './pages/workouts.js';
import body from './pages/body.js';
import meals from './pages/meals.js';
import records from './pages/records.js';
import healthweek from './pages/healthweek.js';
import sleep from './pages/sleep.js';
import wealth from './pages/wealth.js';
import statements from './pages/statements.js';
import goals from './pages/goals.js';
import payday from './pages/payday.js';
import month from './pages/month.js';
import debts from './pages/debts.js';
import legal from './pages/legal.js';
import payments from './pages/payments.js';
import leveling from './pages/leveling.js';
import settings, { settingsHere } from './pages/settings.js';
import { GROUPS, findSettings } from './logic/settings-index.js';

export const PAGES = { dashboard, books, skills, languages, certificates, cards, journal, review, checkin, notes, tasks, habits, workouts, body, meals, records, healthweek, sleep, wealth, goals, payday, month, debts, payments, legal, statements, leveling, settings };

const NAV = [
  { page: 'dashboard', icon: 'home', label: 'Dashboard' },
  { group: 'Mind', items: [['books', 'book', 'Books'], ['skills', 'spark', 'Skills'], ['languages', 'globe', 'Languages'], ['cards', 'cards', 'Flashcards'], ['certificates', 'award', 'Certificates']] },
  { group: 'My day', items: [['journal', 'calendar', 'Journal'], ['notes', 'note', 'Notes'], ['tasks', 'check', 'Tasks'], ['habits', 'flame', 'Habits'], ['review', 'chart', 'Review'], ['checkin', 'moon', 'Check-in']] },
  { group: 'Health', items: [['workouts', 'dumbbell', 'Workouts'], ['body', 'body', 'Body'], ['meals', 'meal', 'Meals'], ['sleep', 'moon', 'Sleep'], ['records', 'trophy', 'Records'], ['healthweek', 'chart', 'Week']] },
  { group: 'Progress', items: [['wealth', 'wallet', 'Wealth'], ['payments', 'search', 'Find'], ['payday', 'calendar', 'Payday'], ['goals', 'target', 'Goals'], ['debts', 'down', 'Debts'], ['month', 'chart', 'Overview'], ['statements', 'bank', 'Statements'], ['leveling', 'zap', 'Leveling']] },
];
// Bottom bar on phones: [first page to open, icon, label, group in NAV]. The group's other pages are tabs at the top of the page.
// Without a group, the button is for that page alone, which is then left out of its group's tabs.
const TABS = [['dashboard', 'home', 'Home'], ['tasks', 'check', 'My day', 'My day'], ['habits', 'flame', 'Habits'], ['workouts', 'dumbbell', 'Health', 'Health'], ['books', 'book', 'Mind', 'Mind'], ['wealth', 'wallet', 'Wealth', 'Progress']];
const hasOwnTab = page => TABS.some(([p, , , group]) => p === page && !group);
const groupOf = page => (hasOwnTab(page) ? undefined : NAV.find(item => item.items?.some(([p]) => p === page)));
const lastPage = {}; // group name -> the page last open in it, so the bottom bar goes back there
export const ACTIVITIES = { study: 'Study', reading: 'Reading', workout: 'Workout', work: 'Deep work' };

const $ = sel => document.querySelector(sel);
let route = { page: 'dashboard', params: {} };

/* ---------- Routing ---------- */
function parseHash() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const page = Object.hasOwn(PAGES, path) ? path : 'dashboard';
  return { page, params: Object.fromEntries(new URLSearchParams(query)) };
}
export function go(page, params = {}) {
  const q = new URLSearchParams(params).toString();
  const hash = `#/${page === 'dashboard' ? '' : page}${q ? `?${q}` : ''}`;
  if (location.hash === hash) onRoute();
  else location.hash = hash;
}
/** Drops one-shot params such as ?open=id from the address bar without re-rendering. */
export function clearParams() {
  history.replaceState(null, '', `#/${route.page === 'dashboard' ? '' : route.page}`);
  route.params = {};
}

function onRoute() {
  const next = parseHash();
  const changed = next.page !== route.page;
  // Pages may reset view state or tidy up when the user leaves or arrives (e.g. Meals goes back to today).
  if (changed) PAGES[route.page].leave?.();
  route = next;
  if (changed) PAGES[route.page].enter?.();
  closeDrawer();
  render({ scrollTop: changed });
  const page = PAGES[route.page];
  document.title = `${page.title} · Nexus`;
}

/* ---------- Rendering ---------- */
/** Re-renders the current page; pages call this after changing local view state such as a filter. */
export const refresh = () => render();

// Leaving a text field saves it, and that draws the page again. When a tap is what made the user leave it, the button under
// the finger would be replaced before the tap arrives. So drawing waits until the tap is over.
let pressing = false;
let waiting = false;
let pressTimer = null;
function pressDone() {
  clearTimeout(pressTimer);
  pressing = false;
  if (waiting) setTimeout(() => { if (waiting && !document.querySelector('dialog[open]')) render(); }, 0);
}
function watchPresses() {
  document.addEventListener('mousedown', () => { pressing = true; clearTimeout(pressTimer); pressTimer = setTimeout(pressDone, 700); }, true);
  document.addEventListener('click', pressDone, true);
}

/** Makes amounts and tab names that are too wide for their place a little smaller, so they stay on one line (large text on the phone). */
function fitText() {
  for (const el of document.querySelectorAll('.stat-value, #tabs .tab span')) {
    el.style.fontSize = el.style.whiteSpace = '';
    if (el.textContent.length > 18) continue;
    el.style.whiteSpace = 'nowrap';
    let size = parseFloat(getComputedStyle(el).fontSize);
    let ratio = 1;
    for (let i = 0; i < 4 && el.scrollWidth > el.clientWidth + 1; i++) {
      const step = el.clientWidth / el.scrollWidth;
      ratio *= step;
      size *= step * 0.98;
      el.style.fontSize = `${size}px`;
    }
    if (ratio < 0.4) el.style.fontSize = el.style.whiteSpace = '';
  }
}

/** Where the cursor is in a text field, or null for a field without one. */
function cursorIn(el) {
  try { return el.selectionStart === null ? null : [el.selectionStart, el.selectionEnd]; } catch { return null; }
}
/** Puts the cursor back where it was. If the text is not the same any more, it goes to the end. */
function focusAgain(el, text, cursor) {
  el.focus();
  if (!cursor || typeof el.value !== 'string') return;
  const [from, to] = el.value === text ? cursor : [el.value.length, el.value.length];
  try { el.setSelectionRange(from, to); } catch { /* not a text input */ }
}

function render({ scrollTop = false } = {}) {
  if (pressing && !scrollTop) { waiting = true; return; }
  waiting = false;
  shownDay = todayKey();
  const page = PAGES[route.page];
  const main = $('#main');
  const scroll = scrollTop ? 0 : window.scrollY;
  const active = document.activeElement;
  const focusKey = active && main.contains(active) ? active.dataset.focusKey : null;
  const [text, cursor] = focusKey ? [active.value, cursorIn(active)] : [];
  main.innerHTML = String(page.render({ state: store.state, params: route.params }));
  page.mount?.(main, { state: store.state, params: route.params });
  const refocus = focusKey && main.querySelector(`[data-focus-key="${focusKey}"]`);
  if (refocus) focusAgain(refocus, text, cursor);
  window.scrollTo(0, scroll);
  renderNav();
}

function navLink(page, iconName, label) {
  const current = route.page === page;
  return html`<a href="#/${page === 'dashboard' ? '' : page}" class="nav-link ${current ? 'active' : ''}" ${current ? html`aria-current="page"` : ''}>${icon(iconName)}<span>${label}</span></a>`;
}

/** Replaces what is in `el` only if it changed, so buttons stay the same ones under a finger. Returns whether it did. */
const written = new WeakMap();
function write(el, content) {
  const text = String(content);
  if (written.get(el) === text) return false;
  el.innerHTML = text;
  written.set(el, text);
  return true;
}

const pageUrl = page => `#/${page === 'dashboard' ? '' : page}`;

function renderNav() {
  const { state } = store;
  const section = groupOf(route.page);
  if (section) lastPage[section.group] = route.page;
  const lvl = levelInfo(computeXP(state).total);
  write($('#nav'), html`
    ${NAV.map(item => (item.page ? navLink(item.page, item.icon, item.label) : html`
      <div class="nav-group">
        <span class="nav-heading">${item.group}</span>
        ${item.items.map(([p, i, l]) => navLink(p, i, l))}
      </div>`))}
  `);
  write($('#nav-footer'), html`
    <a href="#/leveling" class="level-chip" title="Level ${lvl.level}: ${lvl.current} of ${lvl.needed} XP to the next level">
      <span class="level-badge">${lvl.level}</span>
      <span class="level-meta"><strong>${state.profile.name || 'Your profile'}</strong><small>Level ${lvl.level} · ${lvl.progress}%</small></span>
    </a>
    ${navLink('settings', 'gear', 'Settings')}
  `);
  const bar = $('#section-tabs');
  bar.hidden = !section;
  const redrawn = write(bar, section ? html`${section.items.filter(([p]) => !hasOwnTab(p)).map(([p, , l]) => html`<a href="${pageUrl(p)}" class="${p === route.page ? 'on' : ''}" ${p === route.page ? html`aria-current="page"` : ''}>${l}</a>`)}` : '');
  // The page that is open must be in sight, also when its tab is far to the right.
  const on = redrawn && bar.querySelector('.on');
  if (on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  write($('#tabs'), html`${TABS.map(([p, i, l, group]) => {
    const current = group ? section?.group === group : route.page === p;
    return html`<a href="${pageUrl(lastPage[group] || p)}" class="tab ${current ? 'active' : ''}" ${current ? html`aria-current="page"` : ''}>${icon(i)}<span>${l}</span></a>`;
  })}`);
  fitText();
}

/** Draws the page again for a reason outside of it, so what is being typed stays. */
function renderAround() {
  const key = el => (el.dataset.focusKey ? `[data-focus-key="${el.dataset.focusKey}"]` : el.id ? `#${CSS.escape(el.id)}` : null);
  const active = document.activeElement;
  const typed = [...document.querySelectorAll('#main input, #main textarea')]
    .filter(el => key(el) && !/^(checkbox|radio|file)$/.test(el.type) && (el === active || (el.dataset.enter && el.value))).map(el => [key(el), el.value, el === active, cursorIn(el)]);
  render();
  for (const [selector, text, focused, cursor] of typed) {
    const el = document.querySelector(`#main ${selector}`);
    if (!el) continue;
    if (el.value !== text) el.value = text;
    if (focused) focusAgain(el, text, cursor);
  }
}

/* ---------- A new day ---------- */
let shownDay = todayKey();
/** Nexus may stay open for days: once the date changes, the page is drawn again for today. */
function newDay({ returning = false } = {}) {
  if (shownDay === todayKey() || document.querySelector('dialog[open]')) return;
  const field = document.activeElement?.closest?.('#main input, #main textarea, #main select');
  if (field && !returning) return; // someone is typing: wait until they are done
  field?.blur(); // saves what was typed yesterday
  renderAround();
}

/* ---------- Event delegation: pages declare actions instead of wiring listeners ---------- */
function delegate(type, attr) {
  $('#main').addEventListener(type, event => {
    const el = event.target.closest(`[${attr}]`);
    if (!el || !$('#main').contains(el)) return;
    const handler = PAGES[route.page].actions?.[el.getAttribute(attr)];
    if (!handler) return;
    if (type === 'click' && el.tagName !== 'INPUT') event.preventDefault();
    handler(el, event);
  });
}

/* ---------- Drawer (mobile navigation) ---------- */
const openDrawer = () => { document.body.classList.add('drawer-open'); $('#menu-btn').setAttribute('aria-expanded', 'true'); };
function closeDrawer() { document.body.classList.remove('drawer-open'); $('#menu-btn')?.setAttribute('aria-expanded', 'false'); }

/* ---------- Global search ---------- */
function searchResults(query) {
  if (!query.trim()) return [];
  const s = store.state;
  const out = [];
  const push = (type, label, sub, page, id, at) => out.push({ type, label, sub, page, id, at });
  Object.entries(PAGES).forEach(([key, p]) => { if (matches(query, p.title)) push('Page', p.title, 'Go to page', key); });
  findSettings(query, settingsHere()).slice(0, 6).forEach(x => push('Setting', x.label, GROUPS[x.group], 'settings', null, x.at));
  s.tasks.forEach(t => matches(query, t.title, t.project, t.notes) && push('Task', t.title, t.status === 'done' ? 'Done' : t.project || 'Task', 'tasks', t.id));
  s.notes.forEach(n => matches(query, n.title, n.body, (n.tags || []).join(' ')) && (n.journalDate ? push('Journal', String(n.body || n.title).replace(/[#*]/g, '').trim().slice(0, 60) || 'Mood', fmtDate(n.journalDate), 'journal', n.id) : push('Note', n.title || 'Untitled note', (n.tags || []).join(', '), 'notes', n.id)));
  s.books.forEach(b => matches(query, b.title, b.author) && push('Book', b.title, b.author, 'books', b.id));
  s.habits.forEach(h => matches(query, h.name, h.category) && push('Habit', h.name, h.category, 'habits', h.id));
  s.skills.forEach(k => matches(query, k.name, k.category) && push('Skill', k.name, k.category, 'skills', k.id));
  s.languages.forEach(l => matches(query, l.name) && push('Language', l.name, l.level, 'languages', l.id));
  s.certificates.forEach(c => matches(query, c.name, c.issuer) && push('Certificate', c.name, c.issuer, 'certificates', c.id));
  s.cards.forEach(c => matches(query, c.front, c.back) && push('Card', c.front, c.back, 'cards', c.id));
  s.workouts.forEach(w => matches(query, w.name, (w.exercises || []).map(e => e.name).join(' ')) && push('Workout', w.name, w.date, 'workouts', w.id));
  s.recipes.forEach(r => matches(query, r.name, (r.items || []).map(i => i.name).join(' ')) && push('Recipe', r.name, (r.items || []).map(i => i.name).join(', '), 'meals', r.id));
  s.goals.forEach(g => matches(query, g.name) && push('Goal', g.name, 'Savings goal', 'goals', g.id));
  s.debts.forEach(d => matches(query, d.name) && push('Debt', d.name, d.way === 'owed' ? 'Owed to you' : 'You owe', 'debts', d.id));
  s.transactions.forEach(t => matches(query, t.note, t.category) && push('Money', t.note || t.category, t.date, 'wealth', t.id));
  return out.slice(0, 12);
}

function setupSearch() {
  const input = $('#search');
  const list = $('#search-results');
  let results = [];
  let index = 0;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const paint = () => {
    list.innerHTML = results.length
      ? String(html`${results.map((r, i) => html`<li role="option" id="sr-${i}" aria-selected="${i === index}" data-index="${i}">
          <span class="sr-type">${r.type}</span><span class="sr-label">${r.label}</span><span class="sr-sub">${r.sub || ''}</span></li>`)}`)
      : `<li class="sr-empty">No matches for “${esc(input.value)}”</li>`;
    input.setAttribute('aria-activedescendant', results.length ? `sr-${index}` : '');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const choose = r => {
    if (!r) return;
    input.value = '';
    close();
    input.blur();
    go(r.page, r.at ? { at: r.at } : r.id ? { open: r.id } : {});
  };

  input.addEventListener('input', () => {
    results = searchResults(input.value);
    index = 0;
    if (input.value.trim()) paint();
    else close();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!results.length) return;
      index = (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      paint();
      list.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[index]);
    } else if (event.key === 'Escape') {
      input.value = '';
      close();
      input.blur();
    }
  });
  list.addEventListener('mousedown', event => {
    const li = event.target.closest('[data-index]');
    if (li) { event.preventDefault(); choose(results[Number(li.dataset.index)]); }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
      input.select();
    } else if (event.key === '/' && !event.target.closest('input, textarea, select, [contenteditable]') && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      input.focus();
    }
  });
  $('#search-kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
}

/* ---------- Theme ---------- */
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const { theme, accent } = store.state.settings;
  const resolved = theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = accent;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0b0b10' : '#f6f6f8');
  if (isNative && resolved !== lastStatusBarTheme) setStatusBarTheme((lastStatusBarTheme = resolved) === 'dark');
}
let lastStatusBarTheme = null;

/* ---------- Focus timer ---------- */
export const timerElapsed = (timer = store.state.timer) => (timer ? Math.max(0, Math.floor((Date.now() - timer.startedAt) / 1000)) : 0);
export const clock = seconds => `${Math.floor(seconds / 3600) ? `${Math.floor(seconds / 3600)}:` : ''}${String(Math.floor((seconds % 3600) / 60)).padStart(Math.floor(seconds / 3600) ? 2 : 1, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function startTimer(activity) {
  store.setTimer({ activity, startedAt: Date.now() });
}
export function stopTimer() {
  const done = finishTimer(store);
  if (!done) return;
  toast(done.minutes ? `Saved ${fmtMinutes(done.minutes)} of ${ACTIVITIES[done.activity].toLowerCase()}.` : 'Session was under a minute, so it was not saved.');
}
function tick() {
  newDay();
  const timer = store.state.timer;
  const pill = $('#timer-pill');
  pill.hidden = !timer;
  if (!timer) return;
  const text = clock(timerElapsed(timer));
  pill.querySelector('span').textContent = `${ACTIVITIES[timer.activity]} · ${text}`;
  document.querySelectorAll('[data-timer-clock]').forEach(el => { el.textContent = text; });
}

/* ---------- Boot ---------- */
function boot() {
  applyTheme();
  startLock();
  systemDark.addEventListener('change', applyTheme);
  ['click', 'change', 'input', 'submit'].forEach(type => delegate(type, `data-${type === 'click' ? 'action' : type}`));
  $('#main').addEventListener('keydown', event => {
    // Enter on an input with data-enter runs that action (used by quick-add fields).
    const el = event.target.closest('[data-enter]');
    if (event.key === 'Enter' && el) {
      event.preventDefault();
      PAGES[route.page].actions?.[el.dataset.enter]?.(el, event);
    }
  });
  $('#menu-btn').addEventListener('click', () => (document.body.classList.contains('drawer-open') ? closeDrawer() : openDrawer()));
  $('#scrim').addEventListener('click', closeDrawer);
  $('#timer-pill').addEventListener('click', () => go('dashboard'));
  setupSearch();
  setupQuickAdd();
  watchPresses();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') newDay({ returning: true }); });
  window.addEventListener('resize', () => {
    fitText();
    // Turning the phone makes Android forget the colour of the clock and the battery.
    if (isNative) setTimeout(() => setStatusBarTheme(lastStatusBarTheme === 'dark'), 300);
  });

  store.subscribe(({ error, outside }) => {
    if (error) {
      toast('Could not save: your browser storage is full. Export a backup and remove old items.', { timeout: 9000 });
      return;
    }
    applyTheme();
    if (document.querySelector('dialog[open]')) renderNav();
    else if (outside) renderAround();
    else render();
  });
  // Nexus open in two browser tabs: each takes over what the other one saves.
  if (!isNative) {
    window.addEventListener('storage', event => { if (event.key === STORAGE_KEY && event.newValue) store.reload(); });
    window.addEventListener('pageshow', event => { if (event.persisted) store.reload(); });
  }
  // A dialog closing may leave the page showing stale data; refresh once it is gone.
  new MutationObserver(changes => {
    const closed = changes.some(c => [...c.removedNodes].some(n => n.nodeName === 'DIALOG'));
    if (closed && !document.querySelector('dialog')) render();
  }).observe(document.body, { childList: true });

  window.addEventListener('hashchange', onRoute);
  onRoute();
  setInterval(tick, 1000);
  tick();

  handleBackButton({ closeDrawer });
  startReminders({ go, statusChanged: () => { if (['settings', 'wealth', 'meals'].includes(route.page) && !document.querySelector('dialog[open]')) render(); } });
  startWidget();
  startShared(go);
  setTimeout(tidyPhotos, 8000);
  startAutoBackup(() => { if (route.page === 'settings' && !document.querySelector('dialog[open]')) render(); });
  startUpdates(() => { if (['settings', 'dashboard'].includes(route.page) && !document.querySelector('dialog[open]')) render(); });
  if (store.foundDamage) toast('Some saved data could not be read. Nexus kept a copy: see Settings, Backup and data.', { timeout: 12000 });
  onDeviceSaveError(() => toast('Could not save to the device storage. Your data is still in the app; export a backup to be safe.', { timeout: 9000 }));

  // The phone app ships its files inside the app, so it needs no service worker.
  if (!isNative && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
