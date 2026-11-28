# Couples app — execution plan

Drafted 2026-11-27 from `initial idea.txt` plus two rounds of questions. Nothing is built yet; items marked **(proposed)** await your approval.

## 1. The goal, as I understand it

A private shared space for the two of you that is both **practical** (you open it daily to coordinate) and **visual** (it shows your life and progress back to you). Three pillars of equal weight:

| Pillar | From your idea | What it is |
|---|---|---|
| Memories | features 1, 2, 5 | Calendar journal with photos, captions, comments; both can edit; later turns into an exported video |
| Coordination | features 3, 4 | Shared to-do list with saved links, plus requests one person sends the other |
| Projects | feature 6 | Dashboard of things you do together (gym, coding…), each with a stream of progress updates |

## 2. Decisions you've made

- **Audience:** you two first; keep the door open for other couples later.
- **Phones:** both Android.
- **Looking back:** an exported video file.
- **Visuals wanted:** photo calendar, progress charts, timeline feed, home dashboard (exact designs still open).
- **Cost:** small monthly cost is fine; you also have 15 GB of Google Drive.
- **Roles:** you give direction and test; Claude designs, builds and verifies; Codex takes easier tasks to save Claude's tokens.
- **Name and mood:** the app is called **Bababoi**; warm, minimal and clean.
- **Sign-in:** by email.
- **Journal:** one shared entry per day; both of you contribute to it and edit it.
- **Requests:** can be accepted or declined, and carry a due date that is either specific or a rough estimate.
- **Projects:** quantifiable. Each project has a progress-percentage bar driven by a metric you define yourselves.
- **Privacy between you:** nothing is hidden from the other person.

## 3. Technical approach (proposed)

- **App: React Native with Expo, in TypeScript.** One codebase gives Android now and iPhone later without a rewrite, which is what "public later" needs. It builds fine from Windows, and fixes can be pushed to both phones over the air instead of reinstalling. Alternatives considered: native Android/Kotlin (rewrite needed for iPhone), Flutter (equally capable; Expo chosen for the over-the-air updates and one language across app and backend), web app (weak for photos, notifications and video).
- **Backend: Supabase** (hosted Postgres database, sign-in, file storage, live sync). Your data is relational — entries, photos, comments, to-dos, projects, updates — and a real database makes the charts and timeline straightforward. Every row belongs to a "couple space" and access rules are enforced in the database, so adding other couples later is a sign-up flow, not a redesign.
- **Photos:** the app stores video-quality copies (about 2560 px, roughly 1 MB each) — enough for a sharp exported video — rather than multi-megabyte originals.
- **Google Drive: archive, not live storage.** Drive is tied to one personal account and is slow for thumbnails and live sync, so it is a poor primary store. It is a good home for a human-readable backup: dated folders of full originals plus a captions file. That also satisfies "saved in a way that's easy to organize".
- **Co-editing:** both of you can edit anything; the latest save wins and each item shows who last edited it and when. True simultaneous typing (Google-Docs style) is left out as overkill for two people.

## 4. Data shape

```
couple space
├── members (you, her)
├── journal entries  (exactly one per day; shared text, last editor)
│   ├── photos       (file, caption, taken-at, order, highlight flag, who added it)
│   └── comments
├── to-dos           (title, notes, link, done, who added it)
├── requests         (from, to, title, details; open → accepted / declined → done;
│                     due: an exact date, or a rough one such as "this week" / "this month")
├── projects         (name, cover, status; metric name and unit, start value, target value)
│   └── updates      (text, photos, new metric value, date) → progress % = (current − start) ÷ (target − start)
└── activity         (derived: everything above in date order → timeline feed and home dashboard)
```

The **highlight flag** on photos is cheap to add now and is what makes the future video good: the video is built from highlights instead of everything.

## 5. Milestones

Because the three pillars matter equally, the first usable version is a thin slice of all three rather than one finished pillar.

| # | Milestone | Contents | Done when |
|---|---|---|---|
| 0 | Foundations | Git repo; app skeleton with tabs (Home, Journal, Lists, Projects); backend project; email-and-password sign-in; couple space with invite code; colour theme. Android Studio is deferred: Expo Go and cloud builds cover testing for now | Both of you sign in on your own phones and land in the same empty space |
| 1 | Thin slice of all three | Journal entry with photos, caption, comments, edit by either person; month photo calendar. Shared to-do with links. Requests (send → done). Projects with text/photo updates. Live sync between phones | You both use it for a week and tell me what's annoying |
| 2 | Daily-use polish | Push notifications (requests, comments, new entries); home dashboard; timeline feed; "Share to app" from the browser to save a link; link previews; uploads that survive bad signal | Saving a link or sending a request takes seconds and the other phone buzzes |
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

For milestone 1:
1. Journal: is the day's text one shared note you both edit, or a section each ("his words / her words")? (Assumed: one shared note; photos and comments show who added them.)
2. Project metric: does an update set the new total ("now at 80 kg") or add to it ("+3 sessions")? (Assumed: you choose per project.)
3. Exact visual designs for the photo calendar, charts, timeline and home dashboard.
