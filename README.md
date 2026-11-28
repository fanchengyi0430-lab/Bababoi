# Bababoi

A private shared space for two people: a photo journal on a calendar, shared to-dos you finish together, and a dashboard of projects you work on together. The plan and its milestones are in [Goals ideas outlines/execution plan.md](Goals%20ideas%20outlines/execution%20plan.md).

## What is where

| Folder | Contents |
|---|---|
| `mobile/` | The app (Expo SDK 58, React Native, TypeScript). Runs on Android, later iPhone, and in a browser for previewing. |
| `supabase/migrations/` | The database structure and access rules, as SQL applied in filename order. |
| `supabase/tests/` | SQL tests for those rules. Each one rolls itself back, so it is safe on the live database. |
| `Goals ideas outlines/` | The original idea and the execution plan. |

Inside `mobile/src/`:

| Path | Contents |
|---|---|
| `app/` | Screens. Each file is a screen; folders in brackets are groups: `(auth)` sign-in and sign-up, `(setup)` create or join a space, `(tabs)` the main app. `day/[date].tsx` is one day's journal page, `project/[id].tsx` one project's page, `project/new.tsx` the form for starting one, and `special-days.tsx` the list of your own special days with the form to add or change one. `_layout.tsx` at the top decides which group is reachable and how one page slides over another. |
| `components/ui/` | Shared building blocks: `Screen`, `Button`, `IconButton`, `ChipButton`, `TextField`, `Card`, `Notice`, `EmptyState`, `AppIcon`, `IconBadge`, `MonthGrid` (a tappable calendar month), `MonthYearPicker` and `MonthChoice` (jump to any month of any year; pick one of the twelve months), `ExpandableText` (show all / show less, tappable links), `CommentsToggle` and `CommentThread` (a folded comment thread), `solid-shapes.tsx` (the filled heart and star), `FinishedShelf` (the folded "Finished together" list at the bottom of the To-dos and Projects pages; each line opens its day in the journal). Also the decoration: `sticker.tsx` (the drawings) and `falling-stickers.tsx` (the places in the fall: what each one is for, how big, how fast). |
| `features/` | One folder per part of the app (`todos/`, `journal/`, `projects/`, `special-days/`, `pending/`, `look-back/`, `stickers/` and `settings/`): its database calls, its data and its screens' pieces. In `todos/`, `todos.ts` holds the rules (two ticks to finish, who may edit or remove what, the recycle bins, due dates), `todos-provider.tsx` loads the to-dos and comments once for every screen that shows them, `two-ticks.tsx` is the animated pair of marks (one per person) used for finishing and for agreeing to remove, `todo-detail-fields.tsx` is the due-date chip, location box and description shared by adding and editing, and `recycle-bin.tsx` is the bin shown at the bottom of the To-dos and Journal pages. In `journal/`, `journal.ts` holds the rules and database calls (a day's entries, each with its own photos, note and comments; the two hearts that make an entry a favourite; removal by two people), `journal-provider.tsx` loads the journal once for every screen, `pick-photos.ts` opens the phone's photo picker and shrinks each photo before upload, `journal-calendar.tsx` is the calendar card (swipe to turn the month, tap its name to jump to another, the month's special days under it) and `journal-month.tsx` the month of photos inside it, `use-beat.ts` is the clock that turns a day's photos (how often a picture changes is set at the top of that file; Home's idea card turns its photos by the same clock), `entry-card.tsx`, `entry-photos.tsx`, `entry-note.tsx` and `new-entry.tsx` are the parts of a day's page, `photo-viewer.tsx` shows a photo large (swipe, pinch to zoom, save; also used for project photos) and `save-photo.ts` saves one to the phone's gallery. `use-filed.ts` gathers what else is filed under each day: the to-dos and the projects finished then. `sample-journal.ts` is what the preview shows. In `projects/`, `projects.ts` holds the rules and database calls (the goal and how far along it is, which way the number goes, updates that add to the number (or take away from it) or state its new total, the two "finished" ticks, removal by two people, how numbers are read and written out), `projects-provider.tsx` loads the projects and their updates once for every screen, `project-card.tsx` is a project on the Projects tab, and `project-summary.tsx`, `update-composer.tsx`, `update-item.tsx`, `project-marks.tsx` and `project-form.tsx` are the parts of a project's page. In `special-days/`, `special-days.ts` holds the rules and database calls (when a day comes round, "turns 28", and the list of US holidays, which is worked out there and not stored), `special-days-provider.tsx` loads your own special days once for every screen, `occasion-line.tsx` is one special day or holiday as a line, and `special-day-form.tsx` is the form. In `pending/`, `use-pending.ts` gathers everything that takes both of you and is only half done, and `pending-card.tsx` shows it at the top of Home. In `look-back/`, `look-back.ts` holds the questions ("Feeling bored?") and how the next pick is chosen, and `look-back-card.tsx` is Home's idea card, which shows a random journal entry or finished to-do (how long each one stays up is set at the top of that file). In `stickers/`, `sticker-words.ts` is the list of words and the sticker each one brings out (add or change words there), `sticker-mix.ts` finds them in what is written, weighs them (newer counts for more) and makes each screen's pick, `stickers-provider.tsx` gathers the journal's words and photos once for every screen, and `sticker-art.tsx` draws an emoji or a photo as a round sticker. |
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

## Backend

The app talks to a Supabase project. Its URL and publishable key live in `mobile/.env.local` (ignored by Git; see `mobile/.env.example`). Without that file the app still opens and offers a look-around preview with nothing saved.

Sign-in is email and password. "Confirm email" is turned off in the Supabase project because Supabase's built-in mailer only delivers to the project's own team and is limited to two emails an hour; turn it back on, with a real mail provider, before opening the app to other couples.

Database changes are never typed into the dashboard by hand. Add a new file to `supabase/migrations/` and a matching test to `supabase/tests/`, then check both on a throw-away local database before touching the real one. From `supabase/local-test` (run `npm.cmd install` there once):

```powershell
npm.cmd test
```

Only then apply the migration to the Supabase project and run the same test file there. A passing test ends with an error that reads `... all N checks passed` — the error is deliberate, and is what rolls the test data back.

Applying a migration changes the live project, so it needs a person's approval: Codex's Supabase connector will read the project unattended but asks for a click before `apply_migration`. Do it from an interactive Codex session, or paste the file into the Supabase SQL editor.
