import { store } from '../store.js';
import { html, icon, bar, openForm } from '../ui.js';
import { todayKey, weekStart, fmtDate, pct, sum, fmtMoney, fmtMinutes, plural, monthKey, fmtMonth, fmtExact } from '../util.js';
import { taskView, sortTasks, doneOn } from '../logic/tasks.js';
import { isDone, isDueToday, currentStreak, goalOf, countOn } from '../logic/habits.js';
import { computeXP, levelInfo, levelTitle } from '../logic/leveling.js';
import { monthTotals } from '../logic/money.js';
import { mealTotals, workoutSets } from '../logic/fitness.js';
import { go, refresh, startTimer, stopTimer, timerElapsed, clock, ACTIVITIES } from '../app.js';
import { addTask, toggleTask, taskRow } from './tasks.js';
import { addBook } from './books.js';
import { addWorkout } from './workouts.js';
import { addHabit, toggleHabit, habitCheck } from './habits.js';
import { moodPicker, setMood } from './journal.js';
import { entryFor, hasText } from '../logic/journal.js';
import { logSleep } from './sleep.js';
import { RESTED, fmtHours } from '../logic/sleep.js';
import { addWater, fmtWater, waterOn } from '../logic/water.js';
import { ideaActions, taskSuggestions } from './ideas.js';
import { openSay } from './say.js';
import { canSpeak } from '../voice.js';
import { backUp } from '../backup.js';
import { freshNews, installUpdate, newsSeen, update, updateLater, updateNotice } from '../updates.js';
import { isNative } from '../native.js';
import { backupNudge, snoozeUntil } from '../logic/backup.js';
import { statementNudge } from '../logic/bills.js';
import { setsDone, setsLeft } from '../logic/training.js';
import { alertMark, newAlerts, paydayNudge } from '../logic/budgets.js';
import { monthNudge } from '../logic/month.js';
import { addMoney, alertText } from './wealth.js';
import { checkinDue } from '../logic/checkin.js';
import { reviewNudge } from '../logic/review.js';
import { dueCards } from '../logic/cards.js';
import { stat, panel, segmented } from './common.js';

let activity = 'study';
let allNotices = false; // the user asked to see every notice, not just the first
const MOST_NOTICES = 1;
const MOST_HABITS = 8;

/** A panel that is one line on a phone until it is tapped open. On a wide screen there is room, so it is always open. */
function folding(key, title, sub, body, { action = '', always = false } = {}) {
  const on = always || store.state.settings.homeOpen.includes(key);
  return html`<section class="panel fold ${on ? '' : 'folded'}">
    <header class="panel-head"><h2><span class="fold-title">${title}</span>${always ? html`<span class="fold-always">${title}</span>` : html`<button class="fold-btn" data-action="fold" data-key="${key}" aria-expanded="${on}"><span>${title}${on ? '' : html`<small class="muted">${sub}</small>`}</span>${icon('right')}</button>`}</h2>${action}</header>
    <div class="fold-body">${body}</div>
  </section>`;
}

/** The notices for today, the most pressing first. Only one is shown at once, so the day itself stays near the top. */
function noticesPanel(state) {
  const list = notices(state).filter(n => String(n).trim());
  const more = list.length - MOST_NOTICES;
  return html`${allNotices ? list : list.slice(0, MOST_NOTICES)}${more > 0 ? html`<button class="btn sm more-notices" data-action="notices" aria-expanded="${allNotices}">${allNotices ? 'Show fewer' : `${plural(more, 'more notice')}`}</button>` : ''}`;
}

function greeting(name) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

/** What the Start buttons of the first steps open. */
const FIRST = {
  name: () => openForm({ title: 'What should Nexus call you?', fields: [{ name: 'name', label: 'Your name', required: true, placeholder: 'Your name' }], onSubmit: ({ name }) => { store.setProfile({ name }); } }),
  task: addTask, habit: addHabit, book: addBook, workout: addWorkout, expense: () => addMoney('expense'),
};

function gettingStarted(state) {
  const steps = [
    { done: !!state.profile.name, label: 'Add your name', step: 'name' },
    { done: state.tasks.length > 0, label: 'Add a task for today', step: 'task' },
    { done: state.habits.length > 0, label: 'Create a habit', step: 'habit' },
    { done: state.books.length > 0, label: 'Add a book you are reading', step: 'book' },
    { done: state.workouts.length > 0, label: 'Log a workout', step: 'workout' },
    { done: state.transactions.length > 0, label: 'Track an expense', step: 'expense' },
  ];
  const done = steps.filter(s => s.done).length;
  if (done >= 4) return '';
  return html`<section class="panel onboarding">
    <header class="panel-head"><div><h2>Get started with Nexus</h2><p class="muted small">A few quick steps to make it yours. Every step earns XP.</p></div><span class="small muted">${done} of ${steps.length}</span></header>
    ${bar(pct(done, steps.length))}
    <ol class="steps">${steps.map(s => html`<li class="${s.done ? 'done' : ''}">
      <span class="step-mark">${s.done ? icon('tick') : ''}</span>
      <span>${s.label}</span>
      ${s.done ? '' : html`<button class="btn sm" data-action="first" data-step="${s.step}" aria-label="Start: ${s.label}">Start</button>`}
    </li>`)}</ol>
    <p class="muted small">Want to look around first? <button class="link" data-action="go" data-page="settings" data-at="sample">Load example data in Settings</button>.</p>
    <p class="muted small">By using Nexus you agree to the <a href="#/legal?doc=terms">Terms of Use</a>. The <a href="#/legal?doc=privacy">Privacy Policy</a> says what happens to your data. Nexus does not give financial or medical advice.</p>
  </section>`;
}

/** The first few points; the rest opens with a tap, so the card never fills the screen. */
const newsList = items => html`<ul class="small news-list">${items.slice(0, 3).map(item => html`<li>${item}</li>`)}</ul>
    ${items.length > 3 ? html`<details class="small news-more"><summary>${items.length - 3} more</summary><ul class="news-list">${items.slice(3).map(item => html`<li>${item}</li>`)}</ul></details>` : ''}`;

function updatePanel() {
  const latest = isNative && updateNotice();
  if (!latest) return '';
  return html`<section class="panel nudge news-card">
    <h2>${icon('down')} Nexus ${latest.version} is out</h2>
    <div>
    <p class="muted small">You have ${update.current}. Your data stays as it is, and Nexus makes a backup first.</p>
    ${latest.items?.length ? html`<p class="small news-title">What is new:</p>${newsList(latest.items)}` : ''}</div>
    <div class="panel-actions"><button class="btn primary sm" data-action="update" ${update.busy ? 'disabled' : ''}>${update.busy || 'Update'}</button>${update.busy ? '' : html`<button class="btn sm" data-action="update-later">Later</button>`}</div>
  </section>`;
}

function newsPanel() {
  const news = freshNews();
  if (!news.length) return '';
  return html`<section class="panel nudge news-card">
    <h2>${icon('spark')} What is new in Nexus ${update.current}</h2>
    ${newsList(news.flatMap(n => n.items))}
    <button class="btn primary sm" data-action="news-seen">Got it</button>
  </section>`;
}

function backupPanel(state) {
  const nudge = backupNudge(state);
  if (!nudge) return '';
  if (nudge.problem || isNative) return html`<section class="panel nudge">
    ${icon('lock')}
    <div><strong>${nudge.problem ? 'Your backup copy needs a look' : 'Keep a backup outside this phone'}</strong>
    <p class="muted small">${nudge.problem || 'Nexus saves backups on this phone by itself, but they are lost with the phone. Choose a place such as Google Drive and Nexus keeps a copy there too.'}</p></div>
    <div class="panel-actions"><button class="btn primary sm" data-action="go" data-page="settings" data-at="copy">Open Settings</button><button class="btn sm" data-action="backup-later">Later</button></div>
  </section>`;
  return html`<section class="panel nudge">
    ${icon('lock')}
    <div><strong>${nudge.days === null ? 'You have not made a backup yet' : `Your last backup was ${nudge.days} days ago`}</strong>
    <p class="muted small">Nexus lives only on this device. If it is lost or cleared, a backup brings everything back.</p></div>
    <div class="panel-actions"><button class="btn primary sm" data-action="backup-now">Back up now</button><button class="btn sm" data-action="backup-later">Later</button></div>
  </section>`;
}

function statementPanel(state) {
  const nudge = state.settings.statementReminder ? statementNudge(state, todayKey()) : null;
  if (!nudge) return '';
  return html`<section class="panel nudge">
    ${icon('bank')}
    <div><strong>Your new bank statement should be ready</strong>
    <p class="muted small">The last one in Nexus ends on ${fmtDate(nudge.last)}. Import the new one to keep your money up to date.</p></div>
    <div class="panel-actions"><button class="btn primary sm" data-action="go" data-page="statements">Import it</button><button class="btn sm" data-action="statement-later">Later</button></div>
  </section>`;
}

function moneyPanels(state) {
  const today = todayKey();
  const money = v => fmtMoney(v, state.settings.currency);
  const alerts = newAlerts(state, today);
  const pay = paydayNudge(state, today);
  const month = monthNudge(state);
  return [alerts.length ? html`<section class="panel nudge budget-nudge">
      ${icon('bell')}
      <div><strong>${alerts.length === 1 ? `${alerts[0].category} ${alerts[0].level === 'over' ? 'is over budget' : 'is close to its budget'}` : `${alerts.length} budgets need a look`}</strong>
      ${alerts.length === 1 ? html`<p class="muted small">${alertText(alerts[0], money)}</p>` : html`<ul class="muted small sort-list">${alerts.slice(0, 4).map(a => html`<li>${a.category}: ${alertText(a, money)}</li>`)}</ul>`}</div>
      <div class="panel-actions"><button class="btn primary sm" data-action="go" data-page="wealth">Open Wealth</button><button class="btn sm" data-action="budgets-seen">Got it</button></div>
    </section>` : '',
    pay ? html`<section class="panel nudge">${icon('wallet')}<div><strong>Your pay is in: ${money(pay.amount)}</strong><p class="muted small">Share it out between bills, savings and what you need until ${fmtDate(pay.end)}.</p></div>
      <div class="panel-actions"><button class="btn primary sm" data-action="go" data-page="payday">Plan it</button><button class="btn sm" data-action="pay-skip" data-start="${pay.start}">Not now</button></div></section>` : '',
    month ? html`<section class="panel nudge">${icon('chart')}<div><strong>${fmtMonth(month)} in review</strong><p class="muted small">See where your money went last month.</p></div><button class="btn primary sm" data-action="go" data-page="month">Open</button></section>` : ''];
}

function notices(state) {
  const [alerts, pay, month] = moneyPanels(state);
  const backup = backupPanel(state);
  const failing = !!backupNudge(state)?.problem;
  return [
    state.training ? html`<section class="panel nudge">${icon('dumbbell')}<div><strong>${state.training.name} is going on</strong><p class="muted small">${setsDone(state.training)} of ${plural(setsDone(state.training) + setsLeft(state.training), 'set')} done.</p></div><button class="btn primary sm" data-action="go" data-page="workouts">Continue</button></section>` : '',
    failing ? backup : '',
    updatePanel(),
    newsPanel(),
    checkinDue(state) ? html`<section class="panel nudge">${icon('moon')}<div><strong>How was your day?</strong><p class="muted small">Mood, habits, tasks and a few words. It takes about a minute.</p></div><div class="panel-actions"><button class="btn primary sm" data-action="go" data-page="checkin">Check in</button><button class="btn sm" data-action="checkin-skip">Not today</button></div></section>` : '',
    alerts,
    pay,
    failing ? '' : backup,
    statementPanel(state),
    reviewNudge(state) ? html`<section class="panel nudge">${icon('chart')}<div><strong>Look back on your week</strong><p class="muted small">Mood, sleep, habits, workouts and focus on one page.</p></div><button class="btn primary sm" data-action="go" data-page="review">Open</button></section>` : '',
    month,
  ];
}

function focusPanel(state) {
  const timer = state.timer;
  const today = todayKey();
  const todays = state.sessions.filter(s => s.date === today);
  return folding('focus', 'Focus timer', todays.length ? `${fmtMinutes(sum(todays, s => s.minutes))} today` : 'Study, read or work', html`
    ${timer ? html`
      <div class="timer running">
        <span class="timer-activity">${ACTIVITIES[timer.activity]}</span>
        <strong class="timer-clock" data-timer-clock>${clock(timerElapsed(timer))}</strong>
        <button class="btn danger" data-action="stop">${icon('stop')} Stop and save</button>
      </div>` : html`
      <div class="timer">
        ${segmented('activity', ACTIVITIES, activity, 'Activity')}
        <strong class="timer-clock">0:00</strong>
        <button class="btn primary" data-action="start">${icon('play')} Start ${ACTIVITIES[activity].toLowerCase()}</button>
      </div>`}
    <p class="muted small center">${todays.length ? `Today: ${fmtMinutes(sum(todays, s => s.minutes))} across ${plural(todays.length, 'session')}` : 'Time you track here earns XP.'}</p>`, { always: !!timer });
}

export default {
  title: 'Dashboard',
  leave() { allNotices = false; },
  render({ state }) {
    const today = todayKey();
    const xp = computeXP(state);
    const lvl = levelInfo(xp.total);
    const dueTasks = sortTasks(taskView(state.tasks, 'today', today));
    const doneToday = state.tasks.filter(t => doneOn(t, today)).length;
    const habitsToday = state.habits.filter(h => isDueToday(h, today) || isDone(h, today));
    const habitsDone = habitsToday.filter(h => isDone(h, today)).length;
    // With many habits, those still to do come first.
    const shownHabits = habitsToday.length > MOST_HABITS ? [...habitsToday].sort((a, b) => isDone(a, today) - isDone(b, today)).slice(0, MOST_HABITS) : habitsToday;
    const weekFocus = sum(state.sessions.filter(s => s.date >= weekStart(today)), s => s.minutes);
    const reading = state.books.filter(b => b.status === 'reading').slice(0, 3);
    const money = monthTotals(state.transactions, monthKey());
    const weekWorkouts = state.workouts.filter(w => w.date >= weekStart(today) && w.date <= today);
    const food = mealTotals(state.meals.filter(m => m.date === today));
    const cur = state.settings.currency;
    const waiting = dueCards(state.cards, today).length;
    const water = waterOn(state.waters, today);
    const night = state.sleeps.find(s => s.date === today);

    return html`
      <header class="page-head">
        <div>
          <span class="eyebrow">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          <h1>${greeting(state.profile.name)}</h1>
          <p class="subtitle">${dueTasks.length || habitsToday.length - habitsDone ? `You have ${plural(dueTasks.length, 'task')} and ${plural(habitsToday.length - habitsDone, 'habit')} left today.` : 'Your day is clear. Time to learn something new?'}</p>
        </div>
        <a class="level-card" href="#/leveling">
          <span class="level-badge">${lvl.level}</span>
          <span><strong>${levelTitle(lvl.level)}</strong><small class="muted">${lvl.current} / ${lvl.needed} XP</small>${bar(lvl.progress, { label: 'Level progress' })}</span>
        </a>
      </header>

      ${noticesPanel(state)}
      ${gettingStarted(state)}

      <div class="stats">
        ${stat('Tasks due', dueTasks.length, doneToday ? `${doneToday} done today` : 'today', 'wide-only')}
        ${stat('Habits', `${habitsDone}/${habitsToday.length}`, 'done today', 'wide-only')}
        ${stat('Focus this week', fmtMinutes(weekFocus))}
        ${stat('Workouts this week', weekWorkouts.length, `${sum(weekWorkouts, workoutSets)} sets`)}
      </div>

      <div class="dash-grid">
        ${panel('Today', html`
          <div class="quick-add"><button class="icon-btn" data-action="quick" aria-label="Add this task">${icon('plus')}</button><input type="text" enterkeyhint="done" placeholder="Add a task for today" data-enter="quick" data-focus-key="dash-task" aria-label="Add a task for today">${canSpeak ? html`<button class="icon-btn say" data-action="say" aria-label="Tell Nexus what you did">${icon('mic')}</button>` : ''}</div>
          ${dueTasks.length ? html`<ul class="task-list">${dueTasks.slice(0, 6).map(t => taskRow(t, { compact: true }))}</ul>` : doneToday ? html`<p class="muted small pad">Everything for today is done.</p>` : taskSuggestions(state)}
          ${dueTasks.length > 6 ? html`<button class="link small" data-action="go" data-page="tasks">See all ${dueTasks.length} tasks</button>` : ''}`,
          { cls: 'span-2', action: html`<button class="btn sm" data-action="go" data-page="tasks">Open tasks</button>` })}

        ${panel('Habits', habitsToday.length ? html`<ul class="dash-habits">${shownHabits.map(h => html`<li>
            ${habitCheck(h, today)}
            <span class="${isDone(h, today) ? 'struck' : ''}">${h.name}${goalOf(h) > 1 && !isDone(h, today) ? html` <small class="muted">${fmtExact(countOn(h, today))} of ${fmtExact(goalOf(h))} ${h.unit || ''}</small>` : ''}</span>
            <span class="streak small ${currentStreak(h, today) ? 'hot' : ''}">${icon('flame')} ${currentStreak(h, today)}</span>
          </li>`)}</ul>${habitsToday.length > MOST_HABITS ? html`<button class="link small" data-action="go" data-page="habits">See all ${habitsToday.length} habits</button>` : ''}` : state.habits.length ? html`<p class="muted small">No habits due today.</p>` : html`<p class="muted small">Not sure where to start? Pick one small habit.</p><button class="btn sm" data-action="ideas" data-tab="habits">${icon('spark')} See ideas</button>`,
          { action: html`<button class="btn sm" data-action="go" data-page="habits">${state.habits.length ? 'All habits' : 'Create'}</button>` })}

        ${focusPanel(state)}

        ${panel('How are you today?', html`${moodPicker(entryFor(state.notes, today)?.mood)}
          <button class="link small" data-action="go" data-page="journal">${hasText(entryFor(state.notes, today)) ? 'Open today\'s journal' : 'Write about your day'}</button>
          <div class="sleep-line"><span>${icon('moon')} ${night ? `Slept ${fmtHours(night.hours)}${night.rested ? ` · ${RESTED[night.rested]}` : ''}` : 'Last night’s sleep'}</span><button class="btn sm" data-action="sleep">${night ? 'Edit' : 'Log'}</button></div>
          <div class="sleep-line"><span>${icon('drop')} ${water ? `Water: ${fmtWater(water)}` : 'Water'}${state.settings.waterTarget ? html` <small class="muted">of ${fmtWater(state.settings.waterTarget)}</small>` : ''}</span><button class="btn sm" data-action="water" aria-label="Add ${fmtWater(state.settings.waterGlass)} of water">+ ${fmtWater(state.settings.waterGlass)}</button></div>`)}

        ${folding('reading', 'Reading', [reading.length ? plural(reading.length, 'book') : 'No book right now', waiting ? `${plural(waiting, 'flashcard')} waiting` : ''].filter(Boolean).join(' · '), html`${reading.length ? html`<ul class="dash-books">${reading.map(b => html`<li>
            <div class="cat-head"><span>${b.title}</span><span class="small muted">${pct(b.pagesRead, b.pages)}%</span></div>
            ${bar(pct(b.pagesRead, b.pages))}
          </li>`)}</ul>` : html`<p class="muted small">Books you are reading show here.</p>`}
          ${state.cards.length ? html`<div class="sleep-line"><span>${icon('cards')} ${waiting ? `${plural(waiting, 'flashcard')} waiting` : 'Flashcards done for today'}</span>${waiting ? html`<button class="btn sm" data-action="go" data-page="cards">Start</button>` : ''}</div>` : ''}`,
          { action: html`<button class="btn sm" data-action="go" data-page="books">Books</button>` })}

        ${folding('month', 'This month', `${fmtMoney(money.net, cur)} left over · ${Math.round(food.calories)} kcal today`, html`
          <dl class="summary">
            <div><dt>Income</dt><dd class="good-text">${fmtMoney(money.income, cur)}</dd></div>
            <div><dt>Spending</dt><dd>${fmtMoney(money.expense, cur)}</dd></div>
            ${money.saved ? html`<div><dt>${money.saved > 0 ? 'Saved' : 'From savings'}</dt><dd>${fmtMoney(Math.abs(money.saved), cur)}</dd></div>` : ''}
            <div><dt>Left over</dt><dd class="${money.net < 0 ? 'bad-text' : ''}">${fmtMoney(money.net, cur)}</dd></div>
          </dl>
          <h3 class="group-title">Today's food</h3>
          <dl class="summary">
            <div><dt>Calories</dt><dd>${Math.round(food.calories)}${state.settings.calorieTarget ? html` <small class="muted">/ ${state.settings.calorieTarget}</small>` : ''}</dd></div>
            <div><dt>Protein</dt><dd>${Math.round(food.protein)} g</dd></div>
          </dl>`, { action: html`<button class="btn sm" data-action="go" data-page="wealth">Wealth</button>` })}
      </div>`;
  },
  actions: {
    go: el => go(el.dataset.page, el.dataset.at ? { at: el.dataset.at } : {}),
    notices: () => { allNotices = !allNotices; refresh(); },
    fold: el => {
      const { key } = el.dataset;
      const { homeOpen } = store.state.settings;
      store.setSettings({ homeOpen: homeOpen.includes(key) ? homeOpen.filter(k => k !== key) : [...homeOpen, key] });
      document.querySelector(`.fold-btn[data-key="${key}"]`)?.focus({ preventScroll: true });
    },
    first: el => { FIRST[el.dataset.step](); },
    'checkin-skip': () => { store.setSettings({ checkInDone: todayKey() }); },
    say: () => { openSay(); },
    quick: el => {
      const input = el.closest('.quick-add').querySelector('input');
      input.focus(); // keeps the keyboard up for the next one
      const title = input.value.trim();
      if (title) store.add('tasks', { title, due: todayKey(), priority: 'medium', repeat: 'none', status: 'todo', subtasks: [] });
    },
    toggle: el => (store.find('tasks', el.dataset.id) ? toggleTask(el.dataset.id) : toggleHabit(el.dataset.id)),
    edit: el => go('tasks', { open: el.dataset.id }),
    activity: el => { activity = el.dataset.value; refresh(); },
    update: () => installUpdate(),
    'update-later': () => updateLater(),
    'news-seen': () => newsSeen(),
    'backup-now': () => backUp(),
    'backup-later': () => { store.setBackup({ snoozedUntil: snoozeUntil() }); },
    'statement-later': () => { store.setMoney({ snoozedUntil: snoozeUntil() }); },
    'budgets-seen': () => {
      const today = todayKey();
      const quiet = store.state.money.quiet.filter(q => q.startsWith(monthKey(today))); // older months no longer matter
      store.setMoney({ quiet: [...quiet, ...newAlerts(store.state, today).map(a => alertMark(a, today))] });
    },
    'pay-skip': el => { store.setMoney({ planSkipped: el.dataset.start }); },
    sleep: () => logSleep(),
    water: () => addWater(store, todayKey(), store.state.settings.waterGlass),
    ...ideaActions,
    mood: el => setMood(el.dataset.value),
    start: () => startTimer(activity),
    stop: () => stopTimer(),
  },
};
