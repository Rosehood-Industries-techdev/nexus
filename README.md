# Nexus

Your private, offline home for learning, habits, health and money.

- **Mind:** books with a yearly reading goal, flashcards that come back just before you forget them, skills, languages (CEFR levels), certificates with expiry warnings
- **Journal:** a daily journal with moods, a calendar and "On this day"; notes with Markdown and autosave, whose checklist lines and "Remind me to …" sentences become tasks with a reminder, and whole plans split into tasks by day; tasks with checklists and repeats; habits with streaks, days off, daily amounts and habits to break; an evening check-in; a weekly review that also shows what tends to go together
- **Health:** workouts with exercises, sets and weights; plans you start with one tap, with last time's lifts and a rest timer; boxing in timed rounds; a directory of ready-made plans by workout and sport; a sleep log; water with a daily goal; a muscle map with a male or female figure; meals by weight from the values per 100 g on the label, with calorie and protein targets; recipes worked out per serving; personal records (best lifts are detected automatically) and a progress chart for each exercise; weight tracking; a weekly health summary
- **Wealth:** income and spending by month, savings goals, debts with a payoff estimate, a search through all payments, a payday plan, a month and a year in review, photos of slips, budget warnings, cash-flow chart, category budgets, your own categories, and a 50/30/20 check
- **Leveling:** everything you record earns XP in four areas, with levels and achievements
- **Everywhere:** search (Ctrl K or /), focus timer, dark and light themes, five accent colours, undo after deleting, works offline, installable as an app

All data stays in the browser on your device (`localStorage`). Use **Settings → Export backup** now and then.

## Run it on your computer

Needs Node.js 18 or newer. No install step: there are no dependencies.

```
npm start      # http://localhost:5173
npm test       # logic and data tests
```

## Put it online

Every push to `main` that changes the web app publishes it on GitHub Pages (`.github/workflows/website.yml`). Turn this on once under **Settings → Pages → Source → GitHub Actions**. Each visitor's data stays in their own browser and is tied to the site's address, so if the address ever changes, people need to export a backup first and import it at the new one.

**Donations:** fill in the links in `SUPPORT` in `js/logic/support.js`. A link left empty is hidden. With at least one, Settings gets a button, and the Wealth page asks at most once every two months.

To host it elsewhere: Nexus is a static site. Upload these to any web host (it must be served over HTTPS for offline mode and installing):

```
index.html  manifest.webmanifest  icon.svg  sw.js  css/  js/  TERMS.md  PRIVACY.md  THIRD_PARTY_NOTICES.md
```

Leave out `tests/`, `server.js`, `package.json`, this README and the phone app's files (`android/`, `www/`, `node_modules/`, `scripts/`, `capacitor.config.json`, `Nexus-debug.apk`).

When you change any file, bump `CACHE` in `sw.js` (for example `nexus-v2`) so installed copies pick up the update. If you add a new file, add it to the `FILES` list in `sw.js` too.

## The phone app (Android)

The same code runs as an installable Android app, built with [Capacitor](https://capacitorjs.com). Everything except updating works offline:

- **Reminders.** Tasks and habits can have a reminder time. The phone shows them itself, with Nexus closed and no internet. They are set 30 days ahead each time the app opens (`js/reminders.js`). Android asks for permission to show notifications, and separately for "Alarms & reminders" to show them on the minute.
- **Spending insights.** Wealth shows regular payments, biggest shops, bank fees, unusual or repeated amounts and a comparison with the month before (`js/logic/insights.js`). It is all worked out on the device.
- **Looking ahead.** Bills before payday and what they leave, suggested budgets, and reminders for bills and the next statement (`js/logic/bills.js`).
- **Budgets and paydays.** A warning when a budget is nearly used up, or when a regular payment still to come will take it over; and a plan that shares out each pay between bills, goals and daily life (`js/logic/budgets.js`). The month in review is in `js/logic/month.js`.
- **Photos of slips and in the journal.** Made smaller (which also drops the location a camera adds) and kept as separate files in the app's private storage, or in the browser's own database (`js/photos.js`). The camera app takes the picture, so Nexus needs no camera permission. Backups hold up to 25 MB of them, newest first. Of the seven daily files only the newest one does, and with more than 2 MB of photos the copy in the user's own place is replaced once a day instead of once an hour. A photo that no payment uses is deleted after 14 days.
- **Bank statements.** Wealth → Statements reads a CSV or PDF statement on the device (PDFs through Mozilla's [PDF.js](https://mozilla.github.io/pdf.js/) 6.5.438, legacy build, in `js/vendor`), compares it with what was logged and adds what is missing, by date and category (`js/logic/statement.js`). The file is not kept. In the bank's app or an email, **Share** → Nexus opens a statement straight away (`SharedFilePlugin.java`).
- **Flashcards from books.** Suggested from the user's own notes with fixed rules (`js/logic/book-cards.js`): questions, "term: meaning", definitions and gaps.
- **Tell Nexus.** The + on every page takes a whole sentence, spoken or typed, and turns it into expenses, meals, water, sleep, workouts, habits, moods and tasks (`js/logic/spoken.js`, `js/pages/say.js`). It uses fixed rules on the device. Everything is shown for checking before it is saved, and what is unclear is never guessed.
- **Water and evening reminders.** Water reminders are planned at four moments of the day and only while less was drunk than fits the time (`js/logic/water.js`). The check-in is a card on Home, with a notification if wanted (`js/logic/checkin.js`). Both are off as notifications until chosen, and go quiet after a few days without Nexus.
- **Voice typing.** "Speak" in notes and the journal uses only Android's on-device speech recognition (`VoicePlugin.java`, `js/voice.js`), so nothing said goes online. It needs Android 12 or later and a language pack that Android downloads once. It asks for the microphone at the first use and stops when Nexus leaves the screen.
- **Home screen widgets.** Today's habits and tasks, to tick off with Nexus closed (`TodayWidget.java`). Nexus sends it a list for the coming days (`js/logic/widget.js`); ticks wait on the phone until Nexus opens and adds them to the data. With the app lock on, the names are hidden unless you choose otherwise. A second widget starts and stops the focus timer (`TimerWidget.java`).
- **App lock.** An optional PIN (`js/lock.js`). Only a salted hash is stored, never in backups. It keeps other people using the device out; it does not encrypt the data. On the phone, Android's own fingerprint or face check can stand in for the PIN (`BiometricPlugin.java`).
- **Online for updates only.** This is only in the version from GitHub; the one for Google Play has no internet access. Once a day the app asks this repository's Releases page for the newest version number, and downloads it if you tap Update (`js/updates.js`, `UpdatePlugin.java`). Nothing about you or your data is sent. The app's pages themselves are blocked from the internet. You can turn the daily check off in Settings. Android asks once to allow installs from Nexus, and refuses any update not signed with the Nexus key.
- **Two copies of your data on the phone.** Every change is saved to the WebView's `localStorage` and to a file in the app's private storage (`nexus-data.json`, plus the copy before the last save). Android can clear WebView storage when space runs low; it does not touch the file. At start-up the newer copy wins.
- **No cloud backup by itself.** Android's automatic Google Drive backup is turned off (`allowBackup="false"`).
- **Backups you control.** When something changed, the app saves a file to `Documents/Nexus` as it is left or opened, and keeps the last 7 days (`js/backup.js`). If you choose a place, such as Google Drive, it also keeps one file there up to date through Android's file picker (`BackupFilePlugin.java`); that app does the uploading. Backup files are not encrypted. Settings → **Save backup** writes an extra file on the phone; **Share backup** sends it wherever you choose. **Import backup** restores one. Uninstalling the app deletes its data, so keep a backup.

To install the ready-made test build, copy `Nexus-debug.apk` to the phone and open it (allow "Install unknown apps" when Android asks).

To build it yourself you need Node.js 24+, Android Studio (for the Android SDK) and its bundled JDK:

```
npm install
npm run app:sync     # copy the web app into www/ and the Android project
npm run app:open     # open in Android Studio, then Run, or Build → Generate Signed App Bundle / APK
npm run app:build    # or build a debug APK from the command line (set JAVA_HOME to Android Studio's jbr folder)
```

Run `npm run app:sync` after every change to the web files. Files used only by the app: `capacitor.config.json`, `scripts/build-web.js`, `js/native.js` (device storage, backups, back button, status bar) and the `android/` project. In a browser `js/native.js` does nothing.

### Automatic updates

**Say what is new first.** Add an entry for the next version at the top of `js/logic/news.js`, in plain words. The app shows it before and after the update, and it becomes the notes on the Releases page. The build stops without one.

Every push to `main` makes GitHub run the tests, build a signed app and publish it on the repository's Releases page (`.github/workflows/android-release.yml`). On the phone, [Obtainium](https://github.com/ImranR98/Obtainium) watches that page and installs new versions. The app can also update itself. The build fails if anything adds a permission that is not expected.

**Two versions.** `github` updates itself (`android/app/src/github`). `play` is for Google Play, which does not allow that: it has no internet or install permission, and no donation button (`android/app/src/play`). The same run keeps the Google Play file (`.aab`) under **Actions → the run → Artifacts → google-play**, to upload by hand in the Play Console. Both share one key and one version number, so give Google Play the Nexus key as app signing key and either version can replace the other without losing data.

The repository needs two secrets (**Settings → Secrets and variables → Actions**):

| Secret | Value |
| --- | --- |
| `NEXUS_KEYSTORE_BASE64` | the contents of `keystore-base64.txt` |
| `NEXUS_KEYSTORE_PASSWORD` | the contents of `password.txt` |

Both files are in the `Nexus-signing` folder, which is kept outside this project. **Back that folder up somewhere private and never upload it to the repository.** Without the key, installed copies can't be updated: you would have to uninstall, which deletes the data, and start again from a backup.

The debug build is signed with a different key. When moving from it to a release build, save a backup first, uninstall, install the release and import the backup.

**iOS** needs a Mac with Xcode: run `npx cap add ios` there, then `npm run app:sync` and `npx cap open ios`. The code already supports it.

## How the code is organised

| Path | What it does |
| --- | --- |
| `js/app.js` | App shell: routing (`#/page`), navigation, search, theme, focus timer |
| `js/boot.js` | Entry point: in the phone app, restores data from the device file before starting `app.js` |
| `js/store.js` | The data store: one JSON document in `localStorage` (mirrored to a device file in the phone app), plus backup import and export |
| `js/native.js` | Phone app only: device file storage, backups, Android back button, status bar |
| `js/logic/*.js` | Pure rules with no DOM: habits, tasks, money, fitness, leveling. Covered by `tests/` |
| `js/pages/*.js` | One file per page. Each exports `render()`, an optional `mount()` and `actions` |
| `js/ui.js` | Escaped HTML templates, icons, dialogs, form builder, toasts, charts |
| `js/bodymap.js` | The front and back muscle diagram |
| `js/bodymap-data.js` | The diagram's body and muscle outlines (from MuscleMap, see Credits) |
| `js/sample.js` | Example data (Settings → Load example data) |
| `css/app.css` | The whole design system: tokens, layout, components, responsive rules |

## Legal

- [Terms of Use](TERMS.md)
- [Privacy Policy](PRIVACY.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

Nexus shows these same files under **Settings → Terms and privacy**. A release stops while `[CONTACT EMAIL]` or another open spot is left in them. Update the privacy policy whenever Nexus gets a new permission or goes online for anything new, and the notices when a library is added or updated.

## Credits

The muscle map's outlines come from [MuscleMap](https://github.com/melihcolpan/MuscleMap) by Melih Colpan, under the MIT License. Its copyright and licence notice are kept at the top of `js/bodymap-data.js`; keep them there if you change or regenerate that file.

## How pages work

Pages never attach their own listeners for buttons. They mark elements with `data-action="name"` (or `data-change`, `data-input`, `data-enter`), and `app.js` calls the matching function in the page's `actions`. Any change to the store re-renders the current page.
