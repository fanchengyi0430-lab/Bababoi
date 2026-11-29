<p align="center">
  <img src="mobile/assets/images/icon.png" width="128" alt="The Bababoi app icon: two b's with heart holes in a taped instant photo, on pink">
</p>

# Bababoi

A private shared space for two people: a photo journal on a calendar, shared to-dos you finish together, and a dashboard of projects you work on together. The plan and its milestones are in [Goals ideas outlines/execution plan.md](Goals%20ideas%20outlines/execution%20plan.md).

<p align="center">
  <img src="docs/screenshots/journal-calendar.png" width="320" alt="The Journal tab: a calendar of November with small pictures on the days that have photos, the month's special days under it, and the latest favourite entry below">
</p>

<p align="center"><em>The Journal tab, as the demo shows it: the pictures are sample drawings, not anyone's photos.</em></p>

## What is where

| Folder | Contents |
|---|---|
| `mobile/` | The app (Expo SDK 58, React Native, TypeScript). Runs on Android, later iPhone, and in a browser for previewing. |
| `supabase/migrations/` | The database structure and access rules, as SQL applied in filename order. |
| `supabase/tests/` | SQL tests for those rules. Each one rolls itself back, so it is safe on the live database. |
| `Goals ideas outlines/` | The original idea and the execution plan. |
| `docs/screenshots/` | The pictures of the app shown on this page. They are taken from the demo (`npm.cmd run web:demo` in `mobile`, then "Look around"), which runs with no backend and shows sample drawings, so no real photo ends up here. |

Inside `mobile/src/`:

| Path | Contents |
|---|---|
| `app/` | Screens. Each file is a screen; folders in brackets are groups: `(auth)` sign-in and sign-up, `(setup)` create or join a space, `(tabs)` the main app. `day/[date].tsx` is one day's journal page, `project/[id].tsx` one project's page, `project/new.tsx` the form for starting one, and `special-days.tsx` the list of your own special days with the form to add or change one. `settings.tsx` is the Settings page, which also holds your notification switches. `_layout.tsx` at the top decides which group is reachable and how one page slides over another: on Android a page opened over the tabs is laid on top of them instead of replacing them, so the tabs are still there, already drawn, when you go back (replacing them left a white screen for a moment on the way back). |
| `components/ui/` | Shared building blocks: `Screen`, `Button`, `IconButton`, `ChipButton`, `TextField`, `Card`, `Notice`, `EmptyState`, `AppIcon`, `IconBadge`, `MonthGrid` (a tappable calendar month), `MonthYearPicker` and `MonthChoice` (jump to any month of any year; pick one of the twelve months), `ExpandableText` (show all / show less, tappable links), `CommentsToggle` and `CommentThread` (a folded comment thread), `solid-shapes.tsx` (the filled heart and star), `FinishedShelf` (the folded "Finished together" list at the bottom of the To-dos and Projects pages; each line opens its day in the journal). `toast.tsx` is the short message that shows itself at the bottom of the screen for a few seconds (`useToast().say(...)`). Also the decoration: `sticker.tsx` (the drawings) and `falling-stickers.tsx` (the places in the fall: what each one is for, how big, how fast). |
| `features/` | One folder per part of the app (`todos/`, `journal/`, `projects/`, `special-days/`, `pending/`, `look-back/`, `stickers/`, `notifications/` and `settings/`): its database calls, its data and its screens' pieces. In `todos/`, `todos.ts` holds the rules (two ticks to finish, who may edit or remove what, the recycle bins, due dates), `todos-provider.tsx` loads the to-dos and comments once for every screen that shows them, `two-ticks.tsx` is the animated pair of marks (one per person) used for finishing and for agreeing to remove, `todo-detail-fields.tsx` is the due-date chip, location box and description shared by adding and editing, and `recycle-bin.tsx` is the bin shown at the bottom of the To-dos and Journal pages. In `journal/`, `journal.ts` holds the rules and database calls (a day's entries, each with its own photos, note and comments; the two hearts that make an entry a favourite; removal by two people), `journal-provider.tsx` loads the journal once for every screen, `pick-photos.ts` opens the phone's photo picker and shrinks each photo before upload, `journal-calendar.tsx` is the calendar card (swipe to turn the month, tap its name to jump to another, the month's special days under it) and `journal-month.tsx` the month of photos inside it, `use-beat.ts` is the clock that turns a day's photos (how often a picture changes is set at the top of that file; Home's idea card turns its photos by the same clock), `entry-card.tsx`, `entry-photos.tsx`, `entry-note.tsx` and `new-entry.tsx` are the parts of a day's page, `photo-viewer.tsx` shows a photo large (swipe, pinch to zoom, save; also used for project photos) and `save-photo.ts` saves one to the phone's gallery. `use-filed.ts` gathers what else is filed under each day: the to-dos and the projects finished then. `sample-journal.ts` is what the preview shows. In `projects/`, `projects.ts` holds the rules and database calls (the goal and how far along it is, which way the number goes, updates that add to the number (or take away from it) or state its new total, the two "finished" ticks, removal by two people, how numbers are read and written out), `projects-provider.tsx` loads the projects and their updates once for every screen, `project-card.tsx` is a project on the Projects tab, and `project-summary.tsx`, `update-composer.tsx`, `update-item.tsx`, `project-marks.tsx` and `project-form.tsx` are the parts of a project's page. In `special-days/`, `special-days.ts` holds the rules and database calls (when a day comes round, "turns 28", and the list of US holidays, which is worked out there and not stored), `special-days-provider.tsx` loads your own special days once for every screen, `occasion-line.tsx` is one special day or holiday as a line, and `special-day-form.tsx` is the form. In `pending/`, `use-pending.ts` gathers everything that takes both of you and is only half done, and `pending-card.tsx` shows it at the top of Home. In `look-back/`, `look-back.ts` holds the questions ("Feeling bored?") and how the next pick is chosen, and `look-back-card.tsx` is Home's idea card, which shows a random journal entry or finished to-do (how long each one stays up is set at the top of that file). In `stickers/`, `sticker-words.ts` is the list of words and the sticker each one brings out (add or change words there), `sticker-mix.ts` finds them in what is written, weighs them (newer counts for more) and makes each screen's pick, `stickers-provider.tsx` gathers the journal's words and photos once for every screen, and `sticker-art.tsx` draws an emoji or a photo as a round sticker. In `notifications/`, `notifications.ts` holds the kinds of notification, each person's switches, and the calls to the phone and to the database, `reminders.ts` works out the reminders a phone sets for itself (the hour they come and how far ahead they are set are at the top of that file), `notifications-provider.tsx` puts it all to work once for the whole app (asks the phone's permission once, hands the database this phone's address, keeps the reminders in step, opens the right page when a notification is tapped), `notification-settings-card.tsx` is the Notifications card on the Settings page, `nudge.ts` and `nudge-button.tsx` are the bell that sends your partner a notification about one entry, to-do or project, and `quiet-expo-go.ts` silences the two warnings Expo Go prints about what it cannot do. |
| `lib/dates.ts` | Calendar days and how dates and times are written out. The first day of the week is set here. |
| `lib/random.ts` | Picks that look random but stay the same from one moment to the next (the idea card, the stickers). |
| `lib/people.ts` | The two people as the screens talk about them: "you", your partner's name, and each person's colour. |
| `constants/theme.ts` | Every colour, spacing and corner radius. Change the look here. |
| `lib/session.tsx` | Who is signed in and which space they are in. |
| `lib/supabase.ts` | The connection to the backend. |
| `lib/data/use-live-rows.ts` | Keeps a table's rows on screen and reloads them when either phone changes something. |

## Run it

From the `mobile` folder (on this PC use `npx.cmd`, because PowerShell blocks the plain `npx` script):

```powershell
npx.cmd expo start
```

Then scan the QR code with **Expo Go** on an Android phone that is on the same Wi-Fi as this PC. If the phone cannot connect, add `--tunnel`. Press `w` in that terminal to open the browser preview instead.

Checks to run before calling a change done:

```powershell
npx.cmd tsc --noEmit
```

```powershell
npx.cmd expo lint
```

## The app icon

The icon is drawn by `mobile/scripts/make-icons.mjs`: the two b's with heart holes in a taped instant photo, a second photo behind, on pink. Every colour, shape and size is in that file. The pictures in `mobile/assets/images/` (the icon, Android's three layers, the splash picture and the browser-tab icon) are only its output, so to change the icon, change the script and run it again from the `mobile` folder:

```powershell
node scripts/make-icons.mjs
```

It needs Chrome or Edge on this PC. A new icon or splash picture shows only in a new build, not in Expo Go and not through an update.

## The installable Android build

The first build, version 1.0.0, was made on 2026-11-28 and is installed on both phones. Every build is listed, with its install link, on the project's page at expo.dev (`@societyvictor/bababoi`, Builds). What is set:

- The app's permanent id is `com.bababoi.app` (in `mobile/app.json`).
- The project is registered with Expo as `@societyvictor/bababoi`. Its id, its owner and the address installed phones ask for updates are in `mobile/app.json` (`extra.eas.projectId`, `owner`, `updates.url`).
- `mobile/eas.json` has one build profile, `preview`, which makes an APK that installs straight onto a phone.
- Expo's build machines never see `mobile/.env.local`, so the Supabase address and publishable key are also stored on Expo, in the project's `preview` environment. If either one changes, change it there too (`eas env:set`).

- Firebase's `google-services.json` is in `mobile/`, and `android.googleServicesFile` in `app.json` points at it. It belongs to the Firebase project `bababoi-64698` and is not a secret; it is committed with the code so that the build machines get it.

- The Firebase key (the secret half of what notifications from your partner need) was handed to Expo on its website: Credentials, Android, `com.bababoi.app`, Service credentials. It is never saved in this folder.
- Expo made the app's keystore, its signing identity, during the first build and keeps it. Every later build is signed with the same one, which is what lets a phone install a new build over the old one.

To make a build, from the `mobile` folder:

```powershell
npx.cmd eas-cli@latest build -p android --profile preview
```

Fixes that touch only the app's own code can be sent to installed phones without reinstalling (`expo-updates`):

```powershell
npx.cmd eas-cli@latest update --channel preview --environment preview --message "what changed"
```

An update reaches only builds with the same app version (`version` in `app.json`), so raise that number whenever a build adds something native (a new package with native code, a new icon, a permission).

When an `eas` command edits `app.json` it may also copy a list of Android permissions into it (`android.permissions`). The plugins already supply those; delete the list if it appears.

## Backup

The code is kept in a public GitHub repository, `fanchengyi0430-lab/Bababoi`, as the remote `origin`. A commit reaches it only when it is pushed (`git push`). Anyone can read what is pushed there, so nothing secret goes into a commit: the Supabase address and key stay in `mobile/.env.local`, and the Firebase key stays on Expo's website.

## Using this code yourself

The code is under the MIT licence (see [LICENSE](LICENSE)). It does not come with a backend or a build account; those belong to the original project, and you need your own:

- **A Supabase project.** Apply the files in `supabase/migrations/` in filename order, then put the project's URL and publishable key in `mobile/.env.local` (see `mobile/.env.example`). Without that file the app opens only as a look-around preview with nothing saved.
- **An Expo project**, to make an installable build. `mobile/app.json` names the original one (`owner`, `extra.eas.projectId`, `updates.url`); remove those three and run `eas init` to register your own. Running the app in Expo Go needs none of this.
- **A Firebase project**, for notifications from your partner. Replace `mobile/google-services.json` with your own and hand that project's key to Expo (`eas credentials`).

## Notifications

There are two sorts. Each person has their own switches for both, in Settings.

- **Reminders** are set by each phone for itself, from what it already knows: the morning before and the morning of each of your own special days, and the morning a to-do with an exact day is due. They work in Expo Go.
- **From your partner** (a new entry, a comment, a tick waiting for yours, and so on) are worded and sent by the database: triggers in the notifications migration hand each message to Expo's push service through the `pg_net` extension, and a phone is reached at the address it hands in when the app opens. A **nudge** is one of these sent by hand: the bell on a journal entry, a to-do, a project's page or a line of "Waiting for your partner" on Home tells your partner to look at that one thing, and a short message says what became of it (sent, or why not). The same nudge goes at most once a minute, and one person can send 30 in an hour. These cannot reach Expo Go on Android. They need the notifications migration applied to the Supabase project, and Bababoi installed as its own app, built with an Expo project id (`eas init`), an Android package name, a Firebase project's `google-services.json`, and that Firebase project's key handed to Expo (`eas credentials`).

The wording of every message from your partner is in `supabase/migrations/20261128050000_notifications.sql`; the wording of the reminders is in `mobile/src/features/notifications/reminders.ts`.

## Backend

The app talks to a Supabase project. Its URL and publishable key live in `mobile/.env.local` (ignored by Git; see `mobile/.env.example`). Without that file the app still opens and offers a look-around preview with nothing saved.

Sign-in is email and password. "Confirm email" is turned off in the Supabase project because Supabase's built-in mailer only delivers to the project's own team and is limited to two emails an hour; turn it back on, with a real mail provider, before opening the app to other couples.

Database changes are never typed into the dashboard by hand. Add a new file to `supabase/migrations/` and a matching test to `supabase/tests/`, then check both on a throw-away local database before touching the real one. From `supabase/local-test` (run `npm.cmd install` there once):

```powershell
npm.cmd test
```

Only then apply the migration to the Supabase project and run the same test file there. A passing test ends with an error that reads `... all N checks passed` — the error is deliberate, and is what rolls the test data back.

Applying a migration changes the live project, so it needs a person's approval: Codex's Supabase connector will read the project unattended but asks for a click before `apply_migration`. Do it from an interactive Codex session, or paste the file into the Supabase SQL editor.
