# Couples app — execution plan

Drafted 2026-11-27 from `initial idea.txt` plus two rounds of questions. Nothing is built yet; items marked **(proposed)** await your approval.

## 1. The goal, as I understand it

A private shared space for the two of you that is both **practical** (you open it daily to coordinate) and **visual** (it shows your life and progress back to you). Three pillars of equal weight:

| Pillar | From your idea | What it is |
|---|---|---|
| Memories | features 1, 2, 5 | Calendar journal with photos, captions, comments; both can edit; later turns into an exported video |
| Coordination | features 3, 4 | Shared to-do list that you finish together with two ticks, one each: due dates, descriptions (links go there), comments, a recycle bin. It also covers what "requests" were going to be |
| Projects | feature 6 | Dashboard of things you do together (gym, coding…), each with a stream of progress updates |

## 2. Decisions you've made

- **Audience:** you two first; keep the door open for other couples later.
- **Phones:** both Android.
- **Looking back:** an exported video file.
- **Visuals wanted:** photo calendar, progress charts, timeline feed, home dashboard (exact designs still open).
- **Cost:** small monthly cost is fine; you also have 15 GB of Google Drive.
- **Roles:** you give direction and test; Claude designs, builds and verifies; Codex takes easier tasks to save Claude's tokens.
- **Name and look:** the app is called **Bababoi**. Cute and fluffy, on a pink gradient (changed on 2026-11-27 from the first warm-minimal version after seeing it on the phones). Pink stays the main colour but is not the only one: each part of the app has its own candy colour (to-dos mint, memories lilac, projects sky; butter marks something waiting on one of you). Little stickers drift down behind every screen: dog, broccoli, ice cream, protein powder, hiking, steak, UNO card. Since 2026-11-28 the fall also picks up the journal: words in your notes, comments, finished to-dos and finished projects bring out matching stickers (ramen, a film, a beach; an emoji you typed falls as itself), and favourite entries' photos fall as small round cut-outs. Recent things come up more often, a special day that is nearly here joins in, and each screen makes its own mix. The seven drawings always fall too.
- **Sign-in:** by email and password.
- **Journal:** a day can hold several entries (changed on 2026-11-28 from one entry per day), so different moments keep their photos apart. Each entry has its own set of photos, one note that you both edit, and its own comments, with small authorship marks (who added it, who last edited the note, who added each photo and comment).
- **Journal pages (built 2026-11-28):** the Journal tab is a photo calendar of the month; a day with photos shows a picture, a day with only words, finished to-dos or finished projects shows a dot. A day with several photos turns through them, a new one about every four seconds (it starts with the first photo of its first favourite entry, then takes one from each entry in turn, six at most; the days change a few at a time rather than all at once). Swipe sideways for the month before or after, months to come included; tap the month's name to jump to any month of any year. Under the calendar are two pages to jump back to: yesterday's, and the one with the latest favourite. Tapping a day opens its page: its entries one under another, a card to start another entry (from photos, up to 10 at a time, each shrunk to 1600 pixels before upload, or from a note), and the to-dos and projects finished that day. If you both edit a note at once, the second person is shown the other's version and chooses which to keep.
- **Photos (decided 2026-11-28):** tapping a photo shows it large; swipe sideways for the entry's other photos, pinch with two fingers or double-tap to zoom, and save it to the phone's own gallery. Photos have no captions. A single photo can be removed only by the person who added it, and is then gone for good.
- **Favourites and removal in the journal (decided 2026-11-28):** a favourite is an entry, not a photo. Each of you has your own heart on every entry and only you can switch yours; the entry is a favourite once both hearts are on. Removing an entry works the same two-mark way: one asks, the other agrees, and it is then gone for good with its photos and comments (entries have no recycle bin).
- **Special days (built 2026-11-28):** either of you can add days of your own (a birthday, an anniversary, anything else), each with a name, a month and day, and, if you like, the year it began; it then comes round every year, and with the year the calendar can say "turns 28" or "3 years". Either of you can change or remove one. The calendar marks your own special days with a small heart and eight US national holidays with a small star (New Year's Day, Martin Luther King Jr. Day, Memorial Day, Juneteenth, Independence Day, Labor Day, Thanksgiving and Christmas Day; Presidents' Day, Columbus Day and Veterans Day were taken out on 2026-11-28). On a day with a photo the mark sits under the picture, never on it. The calendar lists the month's special days under the days, and names them at the top of that day's page. A day's page also has "Make this a special day".
- **Pending (built 2026-11-28):** the top of Home lists everything that takes both of you and that one of you has started: a to-do or a project with one tick, an entry with one heart, a request to remove an entry, a finished to-do or a project. What waits for you comes first (a tick or a heart can be answered right there); what waits for your partner is folded under it.
- **Looking back, for ideas (built 2026-11-28):** under Pending, Home has a card headed by a question ("Feeling bored?", "What should we do today?", "What are we feeling today?" and seven more, a different one each time). It shows one thing you already did, picked at random: a journal entry or a finished to-do, each equally likely, and every one comes up once before any comes up again. It moves on by itself every 20 seconds, and a round button asks for another straight away. An entry with several photos turns through them, by the same clock as a day on the calendar. A favourite gets a candy-coloured ring and twinkling stars. Tapping the pick opens its day in the journal.
- **Installable app:** built on 2026-11-28 and installed on both phones (section 10, item 13). Expo Go on the same Wi-Fi as the PC is still how a change is tried before it is sent to the installed app.
- **To-dos (decided 2026-11-27, replacing requests):** each has a title, an optional due date (an exact day, or roughly a week or a month), an optional location (a short line you type; it is not looked up on a map), an optional description (links go in it, unchecked), who added it and when, and a comment thread you both write in. A to-do is finished only when you both say it is done; it then moves to the journal under that day. At the bottom of the To-dos page, above the recycle bin, a "Finished together" list (folded shut until tapped) names the finished ones; tapping one opens its day in the journal.
- **Two ticks and recycle bins (decided 2026-11-27):** every to-do shows two ticks, one for each of you. You switch your own on or off; your partner's lights up from their phone. Both lit means finished, always, however many people are in the space. Removing never deletes outright: a to-do goes to a recycle bin, from which either of you can restore it. On the To-dos page only the person who added a to-do can remove it. In the Journal a finished to-do is removed only when you both ask, the same two-mark way. The To-dos page and the Journal each have their own bin; a bin keeps the last 4, and a fifth pushes the oldest out for good.
- **Editing a to-do (decided 2026-11-28):** the person who added a to-do can change its title, due date, location and description until it is finished. After that it is final. An edit keeps any tick already on it, and the card shows when it was last edited.
- **Requests:** removed on 2026-11-27. The to-do list does that job.
- **Projects:** quantifiable. Each project has a progress-percentage bar driven by a metric you define yourselves.
- **Project pages (built 2026-11-28):** the Projects tab lists what is under way; at the bottom, a "Finished together" list (folded shut until tapped) names the finished ones, and tapping one opens the journal page of the day you finished it, where the project's card is kept (the card opens the project's own page). Each card shows where the number stands, the bar and the latest update. A project has a name, what you count and its unit, which way the number goes ("Build it up" for sessions or savings, "Bring it down" for weight or a 5K time; added 2026-11-28), a start, a goal, and whether an update adds to the number (takes away from it when the number goes down: you type 1.5 and it counts as −1.5) or states its new total (this cannot be switched once updates carry numbers). Its page shows the bar, a box to post an update (a number, a few words, a photo: any one is enough), and the stream of updates; the photos open in the same viewer as the journal's. Either of you can edit the project; only the person who posted an update can remove it. A project is finished when you have both switched on your tick (taking yours back reopens it); it is then filed in the journal under that day, like a finished to-do. It is removed only when you both ask, for good.
- **Privacy between you:** nothing is hidden from the other person.

## 3. Technical approach (proposed)

- **App: React Native with Expo, in TypeScript.** One codebase gives Android now and iPhone later without a rewrite, which is what "public later" needs. It builds fine from Windows, and fixes can be pushed to both phones over the air instead of reinstalling. Alternatives considered: native Android/Kotlin (rewrite needed for iPhone), Flutter (equally capable; Expo chosen for the over-the-air updates and one language across app and backend), web app (weak for photos, notifications and video).
- **Backend: Supabase** (hosted Postgres database, sign-in, file storage, live sync). Your data is relational — entries, photos, comments, to-dos, projects, updates — and a real database makes the charts and timeline straightforward. Every row belongs to a "couple space" and access rules are enforced in the database, so adding other couples later is a sign-up flow, not a redesign.
- **Photos:** the app stores each photo shrunk to 1600 pixels on its long side (a few hundred kilobytes), not the multi-megabyte original. The first plan said about 2560 px; on 2026-11-28 you chose to keep 1600, knowing that a landscape photo shown full-screen in a 1080p video will be slightly soft.
- **Google Drive: archive, not live storage.** Drive is tied to one personal account and is slow for thumbnails and live sync, so it is a poor primary store. It is a good home for a human-readable backup: dated folders of full originals plus a captions file. That also satisfies "saved in a way that's easy to organize".
- **Co-editing:** both of you can edit anything; the latest save wins and each item shows who last edited it and when. True simultaneous typing (Google-Docs style) is left out as overkill for two people.

## 4. Data shape

```
couple space
├── members (you, her)
├── journal entries  (several a day; shared text, last editor;
│   │                 two hearts, one per person: both on → a favourite;
│   │                 removal asked by one, agreed by the other → gone)
│   ├── photos       (file, taken-at, order, who added it)
│   └── comments
├── to-dos           (title, description, location, who added it and when, when it was last edited;
│   │                 due: an exact date, or a rough one such as "that week" / "that month";
│   │                 two ticks, one per person: both on → finished, filed in the journal under that day;
│   │                 removed → that page's recycle bin (the last 4 are kept, and can be restored))
│   └── comments     (text, who, when)
├── special days     (name, kind: birthday / anniversary / other, month and day, the year it began if known;
│                     comes round every year. US holidays are worked out by the app, not stored)
├── projects         (name, description; metric name and unit, start value, target value;
│   │                 updates add to the number or state its new total;
│   │                 two ticks, one per person: both on → finished; removal asked by one, agreed by the other → gone)
│   └── updates      (text, one photo, a number, who and when) → progress % = (current − start) ÷ (target − start)
└── activity         (derived: everything above in date order → timeline feed and home dashboard)
```

**Favourite entries** are what makes the future video good: the video is built from favourites instead of everything.

## 5. Milestones

Because the three pillars matter equally, the first usable version is a thin slice of all three rather than one finished pillar.

| # | Milestone | Contents | Done when |
|---|---|---|---|
| 0 ✅ done 2026-11-27 | Foundations | Git repo; app skeleton with tabs (Home, Journal, Lists, Projects); backend project; email-and-password sign-in; couple space with invite code; colour theme. Android Studio is deferred: Expo Go and cloud builds cover testing for now | Both of you sign in on your own phones and land in the same empty space |
| 1 (all three parts built 2026-11-28; in testing) | Thin slice of all three | Journal entries with photos, a note, comments, favourites by two hearts; month photo calendar. Shared to-dos (due dates, locations, descriptions, comments, edits by the person who added it, finished with two ticks, filed in the journal, recycle bins). Projects with a goal, a progress bar and text/photo updates. A "Pending" list and a look-back idea card on Home. Live sync between phones | You both use it for a week and tell me what's annoying |
| 2 | Daily-use polish | Push notifications (built early, on 2026-11-28: see section 10, item 11; the ones from your partner work in the installed app, since 2026-11-28); home dashboard; timeline feed; "Share to app" from the browser to save a link; link previews; uploads that survive bad signal | Saving a link or adding a to-do takes seconds and the other phone buzzes |
| 3 | Visualization | Tracked numbers and charts per project; streaks; "on this day" memories; photo highlights | Opening a project shows progress at a glance |
| 4 | Looking back | Recap builder (pick a date range → highlights, captions, dates) → exported video file; Google Drive archive | You hold an .mp4 of a month of memories |
| 5 | Public-ready (optional) | Onboarding for other couples; data export/delete; privacy policy; Play Store listing; iPhone build | A second couple can join without my help |

Milestones 0–1 are the bulk of the risk reduction. After each milestone you test on your phones and redirect before the next begins.

## 6. How we work

- **You:** direction, design taste, testing on real phones, account sign-ups (I don't create accounts or enter passwords for you).
- **Claude:** architecture, data model, security rules, tricky parts (sync, uploads, video), checking each change in an Android emulator before you see it.
- **Codex:** well-specified, repetitive work — form screens, list screens, tests that follow an existing pattern — which Claude reviews before it counts as done.

## 7. This PC today

| Tool | Status |
|---|---|
| Node.js 26, Git 2.56, Codex CLI | Installed |
| Android Studio, Android SDK, emulator, adb, Java | Not installed — deferred; only needed if an emulator on the PC becomes necessary |
| GitHub CLI | Not installed — optional |

Accounts: Supabase (project "Bababoi" exists; reached through Codex's Supabase connector) and Expo (logged in on this PC with `npx.cmd eas-cli@latest login`). A private GitHub repo for backup is still to do.

On this PC, PowerShell blocks the `npx` script shim: use `npx.cmd` instead.

## 8. Running cost (from memory — verify at setup)

- Development and early use: $0 on Supabase's free plan (about 1 GB of files ≈ 1,000 photos at the proposed size; free projects pause after about a week with no activity; no automatic backups).
- Once you rely on it: about $25/month for Supabase Pro (roughly 100 GB of files and daily backups), or keep the free plan and move photos to cheaper object storage for a dollar or two a month at the price of more setup.
- Play Store, only if going public: one-time developer fee of about $25.

## 9. Risks

1. **Video export is the hardest feature.** Rendering video on a phone is finicky. It is scheduled last on purpose; clean dates, captions and highlights from day one mean the renderer can be chosen later (on the phone, or in the cloud) without touching your data.
2. **Photo storage grows forever** and is the only real cost driver; the photo size above keeps it modest.
3. **Privacy.** This is intimate data on a hosted service. Database rules keep other users out. If the app goes public, whether to encrypt so that even the operator cannot read entries is a decision to make *before* launch — it conflicts with cloud video rendering and link previews.
4. **Scope.** Six features is a lot; the thin-slice order is what keeps it from stalling before anything is usable.
5. **Backups on the free plan** are your responsibility until the Drive archive exists (milestone 4) or the plan is upgraded.

## 10. Open questions

The first round (name, mood, sign-in, journal, requests, projects, privacy) was answered on 2026-11-27 and is recorded in section 2.

Decided for milestone 1 without asking (say so if you want any changed):
1. Project metric: each project chooses whether an update sets the new total ("now at 75 kg") or adds to it ("+3 sessions"). Goals that go down (80 kg to 70 kg) work too; since 2026-11-28 the form asks which way the number goes.
2. To-do due dates: an exact day, or roughly "that week" / "that month", or none.
3. To-dos: once both ticks are on, a to-do is final (the two of you can still agree to remove it from the journal). Before that you can switch your own tick off again, but never your partner's. One person alone can never finish a to-do, so nothing can be finished until your partner has joined the space. (Changed on 2026-11-27: before, one tick finished it while you were alone, and you could answer "not yet" to your partner's tick.)
6. Recycle bins and edits: if the person who added a to-do is no longer in the app at all, either of you may remove it or edit it. When a bin is already full, the app warns before a removal pushes the oldest one out for good.
4. If you both edit an entry's note at once, the second save is stopped with a warning instead of silently replacing the first.
5. Journal (2026-11-28): the entries that existed before became the first entry of their day. The old photo-level favourite marks and captions are no longer shown. "Pending" is a section at the top of Home rather than a tab of its own.
8. Calendar and special days (2026-11-28): the "latest favourite" under the calendar is the favourite entry with the latest date (not the one most recently hearted). The calendar can now be turned to months that have not come yet, to see special days ahead; their days still cannot be opened. A special day always comes round every year (there are no one-off ones), either of you can change or remove it without the other agreeing, and one on 29 February shows on the 28th in other years. Holidays are shown on the day itself, not on the Monday or Friday off work when they fall on a weekend, and they cannot be switched off yet.
7. Projects (2026-11-28): finishing a project takes both ticks and removing one takes both of you, the same as to-dos and journal entries; neither can be done until your partner has joined. A finished project can be reopened by taking your own tick back. Either of you can edit a project's name and goal. Numbers keep at most two decimals.
5. The tab that was "Lists" is now called "To-dos", since the to-do list is the only thing in it.
9. Finished things and the look-back card (2026-11-28): the journal day of a finished project is worked out on each phone from the moment its second tick went on; it is not stored. (Two phones in different time zones could therefore file one project under different days. A finished to-do's day is stored, so it cannot differ.) The "Finished together" lists show 8 at first, with "Show all". On the look-back card, finished projects do not come up (only journal entries and finished to-dos), the card stops moving on by itself while Home is not showing, and it does not move on by itself at all on a phone set to reduce motion (the button still works).
10. Stickers, page turns and projects that go down (2026-11-28): the falling stickers match English words only, from a list kept in the app; nothing outside the app reads the journal. Four places in the fall are for word stickers and three for photos; where the journal has nothing for a place, one of the drawings falls there. The photos that fall are the first photo of each favourite entry and, less often, of entries from the last 30 days. A special day counts from 7 days before it to 2 days after. Stickers carry on from where they were when you come back to a screen. Pages now slide over one another (Android's own fade let the empty window flash through when leaving a journal page). A project that goes down is simply one whose goal is below its start, so the database did not change and earlier projects work the same.
11. Notifications and leaving a page (2026-11-28): there are two sorts of notification. From your partner: a new journal entry, a comment, a new favourite; a new to-do, a comment on one, one finished together; a new project, an update, one finished together; and anything waiting for your answer (a tick, a heart, a request to remove). Reminders, which each phone sets for itself: the morning before and the morning of each of your own special days (not holidays), and the morning a to-do with an exact day is due, all at 9:00. Each person has six switches in Settings, all on to begin with; your partner's switches are their own. The phone asks once, the first time you are signed in, whether it may show notifications; after that it is a button in Settings. You are never notified of what you did yourself. Reminders are set up to 60 days ahead, so they keep coming as long as the app is opened now and then. Signing out stops your partner's notifications to that phone. Notifications from your partner cannot reach Expo Go on Android: they start with the installable build. Their text (who did what, and the first line of what was written) passes through Expo's and Google's notification services on its way to the phone, as every Android notification does. Leaving a page: the slide alone did not cure the white flash. Android took the tab screen apart whenever a page covered it and put it together again on the way back; pages now lie on top of the tabs instead, so nothing is rebuilt.
12. Nudges (2026-11-28): the notification one of you sends by hand is called a nudge, to keep it apart from the reminders a phone sets for itself. There is a bell on every journal entry, every to-do, a project's page, and each line of "Waiting for your partner" in Pending. The notification reads "Robin nudged you" with what it is about ("To-do: Buy apples"), adds "waiting for your answer" when your own tick, heart or removal request on it is still unanswered, and opens that thing when tapped. The same nudge can go once a minute and one person can send 30 an hour. Nudges have their own switch in Settings, on to begin with. The person who presses the bell is always told what became of it: sent, or that the partner has nudges switched off, or that the partner has no phone signed up for notifications (nothing is hidden between the two of you). Like every notification from your partner, a nudge cannot reach Expo Go on Android.
13. Installable build (2026-11-28): the app's permanent id is `com.bababoi.app`, all lowercase as such ids are by convention; it is never shown, and the name under the icon is "Bababoi". Fixes to the app's own code can be sent over the air to installed phones. The icon was settled separately (see 15), and you set up the Firebase project (`bababoi-64698`) yourself. Expo Go on Android cannot make notification channels (a fault in Expo Go 58), so reminders there come through Android's general channel; the installed app has its own two, "From your partner" and "Reminders". The project is registered with Expo under your personal account (`@societyvictor/bababoi`), and Expo holds the Supabase address and publishable key it needs to build the app. The first build (version 1.0.0) was made on 2026-11-28 with Firebase and the icon in it, and installed on both phones the same day. You reported that everything works as intended, which covers what had only been tried in Expo Go or in the preview until then: notifications from your partner, nudges, and going back from a page without the white screen.
14. Backup (2026-11-28): the code is kept in a private GitHub repository, `fanchengyi0430-lab/Bababoi`. Both branches are there. A later commit reaches it only when it is pushed.
15. App icon (2026-11-28): the two b's of the name, each with a heart-shaped hole, as the picture in a taped instant photo, with a second photo behind it and a star and a flower stuck on the print. The colours are macaron colours: a rose b and a sky-blue b on a soft pink background. You asked for it to look sweet and everyday, not romantic, which ruled out hot pink and raspberry. On Android the photos are drawn a little smaller, so that a round icon does not clip their corners, and the one-colour icon Android can show keeps only the front photo. The icon is drawn by `mobile/scripts/make-icons.mjs`; change it there.

Still open:
1. Exact visual designs for the photo calendar, charts, timeline and home dashboard.
2. The falling stickers know English words only. Say so if words in another language should be added.