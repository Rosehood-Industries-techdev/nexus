// Offline support. Every app file is cached on install; afterwards files are served from the cache
// straight away and refreshed in the background, so new versions arrive on the next visit.
const CACHE = 'nexus-v47';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'TERMS.md', 'PRIVACY.md', 'THIRD_PARTY_NOTICES.md', 'css/app.css',
  'js/vendor/capacitor.js', 'js/vendor/pdf.js', 'js/vendor/pdf.worker.js', 'js/pdf.js', 'js/theme.js', 'js/boot.js', 'js/native.js', 'js/store-key.js', 'js/reminders.js', 'js/quick-add.js', 'js/collections.js', 'js/backup.js', 'js/updates.js', 'js/widget.js', 'js/shared.js', 'js/photos.js', 'js/voice.js', 'js/lock.js',
  'js/app.js', 'js/store.js', 'js/ui.js', 'js/util.js', 'js/sample.js', 'js/bodymap.js', 'js/bodymap-data.js',
  'js/logic/repair.js', 'js/logic/habits.js', 'js/logic/leveling.js', 'js/logic/money.js', 'js/logic/currency.js', 'js/logic/fitness.js', 'js/logic/exercises.js', 'js/logic/water.js', 'js/logic/settings-index.js', 'js/logic/checkin.js', 'js/logic/book-cards.js', 'js/logic/habit-year.js', 'js/logic/recipes.js', 'js/logic/debts.js', 'js/logic/payments.js', 'js/logic/year.js', 'js/logic/support.js', 'js/logic/progress.js', 'js/logic/health-week.js', 'js/logic/voice.js', 'js/logic/ideas.js', 'js/logic/plan-ideas.js', 'js/logic/tasks.js', 'js/logic/note-tasks.js', 'js/logic/plan-text.js', 'js/logic/spoken.js', 'js/logic/reminders.js', 'js/logic/lock.js', 'js/logic/statement.js', 'js/logic/pdf-table.js', 'js/logic/insights.js', 'js/logic/bills.js', 'js/logic/backup.js', 'js/logic/updates.js', 'js/logic/news.js', 'js/logic/widget.js', 'js/logic/timer.js', 'js/logic/journal.js', 'js/logic/meals.js', 'js/logic/sleep.js', 'js/logic/training.js', 'js/logic/cards.js', 'js/logic/review.js', 'js/logic/goals.js', 'js/logic/budgets.js', 'js/logic/month.js', 'js/logic/photos.js', 'js/logic/reading.js',
  'js/pages/common.js', 'js/pages/dashboard.js', 'js/pages/books.js', 'js/pages/skills.js', 'js/pages/languages.js',
  'js/pages/categories.js', 'js/pages/certificates.js', 'js/pages/notes.js', 'js/pages/journal.js', 'js/pages/tasks.js', 'js/pages/habits.js', 'js/pages/workouts.js', 'js/pages/training.js', 'js/pages/sleep.js', 'js/pages/cards.js', 'js/pages/review.js', 'js/pages/checkin.js', 'js/pages/album.js', 'js/pages/book-cards.js', 'js/pages/habit-year.js', 'js/pages/goals.js', 'js/pages/payday.js', 'js/pages/month.js', 'js/pages/slips.js', 'js/pages/ideas.js', 'js/pages/plan-review.js', 'js/pages/say.js',
  'js/pages/body.js', 'js/pages/meals.js', 'js/pages/records.js', 'js/pages/recipes.js', 'js/pages/debts.js', 'js/pages/legal.js', 'js/pages/payments.js', 'js/pages/year.js', 'js/pages/support.js', 'js/pages/progress.js', 'js/pages/healthweek.js', 'js/pages/wealth.js', 'js/pages/insights.js', 'js/pages/statements.js', 'js/pages/leveling.js', 'js/pages/settings.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('nexus-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const key = request.mode === 'navigate' ? 'index.html' : request;
  event.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(key, { ignoreSearch: request.mode === 'navigate' });
      const fresh = fetch(request)
        .then(response => {
          if (response.ok) cache.put(key, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || fresh;
    }),
  );
});
