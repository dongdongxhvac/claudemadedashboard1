# Project conventions (read every session)

UPark engineer dashboard: React 19 + Vite + TypeScript (`erasableSyntaxOnly`), Tailwind, TanStack Query,
Supabase project `iujuibvcahuapzowjtym`, Vercel deploys `master`. Work directly on `master` and push it;
the user pulls and hard-refreshes. Before every push: `cd web && node --experimental-strip-types
src/lib/trainingBoard.test.ts && npx tsc -b && npm run lint && npm run build` — lint baseline is
64 problems (32 errors, 32 warnings) and must not grow.

## Cove writes: none from the dashboard (assign controls removed 2026-12-10 by the user)

The dashboard only READS Cove. Its one write was the Binney "Assign PMs · Cove" panel (a manager picked the
engineer for each PM → `pm_assign_requests` → `watcher/pm_assign_watcher.py` → Cove `UpdatePMTask`): off
2026-11-18 (management / liability), back on 2026-12-09, and on 2026-12-10 the user had every write control
removed. The panel is now `BinneyOpenPmsPanel.tsx`, a read-only "Open PMs · Cove" list (search, "unassigned
only" off by default, cluster switch on the same row), and the hooks that inserted requests are deleted.
The backend is untouched and still switched on, with nothing feeding it: the table, Vault
`COVE_WRITE_ENABLED` = `true` (migration 0165, `cove_write_enabled()`) and the VM timer
`binney-pm-assign.timer`. Off = the table refuses inserts (trigger + RLS) and the watcher returns before
contacting Cove (`select set_app_secret('COVE_WRITE_ENABLED', 'false');` and
`systemctl disable --now binney-pm-assign.timer`) — flipping it either way is the user's call. Keep the
gates. Do not add any Cove mutation, or bring the assign controls back, unless the user explicitly asks.

## PM audit weeks (user 2026-11-23)

`/audit` (docs/pm-audit.md). `week_start` is the week KEY and is always a Monday at both sites. UPark's
week under a key is Monday–Sunday; **Binney's is Sunday–Saturday, starting the day before the key**
(Sun–Wed / Wed–Sat shifts). SQL `audit_week_key(site, instant)` (0167) and `weekFirstDay` / `weekDays` /
`auditWeekLabel` in `web/src/lib/pmAudit.ts` are the only places that know; do not "fix" a view back to
`date_trunc('week')`. The Week tab and the scorecard hours table list engineers only (roster role); the
Week tab gives every active engineer of the site a row, hours or not.
The Week tab's day columns are Cove's labor report per day (`audit_day_hours`, 0169, labor poller), not sums of
the task entries we hold — those miss open work orders. `/audit` opens on the Week tab; the queue is `/audit/queue`. The Week tab's Print is the sheet posted in the
shop (the table alone — engineer, hours per day, Total — no title or footnote, 0.25 in margins, type as
large as one landscape page allows, in colour, PTO shown without its kind). Logged / Total reads
"25.8 −1.5": the total bigger, double-booked hours smaller after it; a week under 32 h net, approved PTO
and company-holiday hours (`bmrHolidays.ts`) counted in, is highlighted red, and the name goes yellow for that or for a
scheduled day with no hours (a holiday is green Hol, never a missing day) — verify print changes with a headless Chrome `--print-to-pdf` render.

## Training — 8-week board (Admin › User Profiles › Tracker)

Source of truth: `web/src/lib/trainingBoard.ts` (pure), `trainingBoardPrint.ts` (fills the real
print-station document), `web/src/components/tracker/{TrainingSection,TrainingBoard,WeeklyLog,PlanBoard,
InviteCard,FirstMeetingCard,ResetLog}.tsx`, hooks in `useTrainingBoard.ts`, tables `training_board`
(rows per item × week, week 0..52) and `training_board_log` (one line per changed field). Meta rows
(`meta.weeks`, `meta.plan`, `meta.first_meeting`, `meta.invite`) are never logged.

Rules the user has fixed — keep them unless told otherwise:

- **One pill = grade + status** (user 2026-11-03, replaced the 1–4 score): click cycles none → **R ·
  review** (status next week) → **P · pass** (done) → **P+ · pass plus** (done, beyond the 8-week
  coverage; sections 1, 3, 4, 5 and item 7) → none. Item 8 and section 6 cycle R / P. Item 7 (rounds)
  has the pill *and* its per-round learning / solo / next week notes (user 2026-11-03).
  No "more work". Stored as `value.grade`; legacy `score` 1–3 reads as R, 4 as P (rows were converted
  on 2026-11-03). The log writes one line per click ("grade R → P", field `score`); an R line is Focus
  only. Printed: "✓ P+ W5" / "→ R W6" in the date slot and in each part's header line.
- **Notes**: several per item per week, each with its own mark: ✗ missed · ★ good. On the rounds item
  (7 PlantLog · building round) the marks are ◐ learning · ✓ solo · → next week and the latest note's
  mark is the round's state; the hours box is just hours (whole numbers).
- **Items 7 + 9 are one item**; equipment rows in "Find It & Tag It" (boiler, cooling tower, AHU,
  chiller) are two parts: `a` overview + quiz, `b` find it / tag it. BMS — Find It On Screen is one
  item (user 2026-12-09, 20a removed), keyed as its former `.tagit` part so the saved records stay.
- **Week chips** are review sessions, not calendar weeks. Exactly one selected at a time, click again
  to unselect, nothing is written on click; Save needs a selected week and stamps today's date on it
  the first time. "+ week" adds sessions past 8. "↺ reset W{n}" clears a session's date (and, on a
  second confirm, its rows). Week-0 meta rows (first meeting, invite, plan) save without a week.
- **Weekly log**: Review lists every logged change *except* anything set to next week (that is Focus
  only). Focus carries forward (user 2026-11-04): every item still under review at the end of the week
  shows, with "· since W5" when it was set earlier; it drops out once it passes, and weeks past the
  latest session reached (highest saved row or stamped date) stay empty. The invite uses the same list. Note lines read "note: missed · text" (mark as a word), highlighted with the mark's colour and
  the text underlined. Every line is `10/30·32` (compact date·item number, small mono) then the item
  name bold, then the rest. Section tallies are **accrued**: items done by the end of the week over the
  section total ("2/5"), count large, with the delta vs the previous week ("+2"). COVE = hours that
  week, PlantLog = "10 h · solo". Columns: Done wide, Focus narrow.
- **Invite** (page 4): Focus = next-week items with notes; To do = that week's unmarked or missed notes
  on items not on next week; Review with Jie = done items + notes; Done = n / total.
- **Plan tab**: blank board, pick a plan week, click items to assign them (one week per item), note per
  item and per week, "+ week"; the review column shows each item's *board status*, not its notes.
- **Section 0 · First meeting**: bookmark header above section 1 on the Board tab; the checklist and the
  three report dates sit at the bottom of the board (not on the Invite tab).
- **Print** = the real tracker document filled in: board (page 1) + weekly log (pages 2–3) only; page 4
  (invite) is dropped. The first meeting prints as section 0 under section 2 in the board's row style.
  Under each item: a bold header per part ("overview · ✓ P+ W5"), then its notes indented with a
  hanging indent ("W5 ★ text"), proportional 0.78rem font (user: "a bit bigger" than 0.7) — compact, no wasted rows. Mark symbols print
  in their colours; next-week items show "→ W5" in the date slot; hours past week 8 print under item 1.
  Page flow (user 2026-11-02, "real print wastes space"): the board prints as 3 flowing newspaper
  columns (`column-count:3`, sections 1 · 2 · 0 · 3 · 4 · 5 · 6, long sections continue in the next
  column/page, single items never split); weekly-log rows may break across pages, lines never do; one
  page break before the log, none between its two tables. Verify print changes with a Chromium render
  (esbuild bundle of the lib + Playwright, `page.pdf({landscape:true, preferCSSPageSize:true})`) before pushing.
- **Progress reports** (PDF per engineer) are generated from the same lib (generator script lives in the
  session scratchpad, rebuilt on request); header = trainee, title, hired, schedule; KPIs incl. P+ count;
  progress by section; summary (focus, missed, good, hours, rounds); every item with its grade; weekly log;
  signature lines.
- Visibility: the board is for managers / directors / admins (`current_user_can_manage_users`), never
  leads or the engineer. Profile and tracker pages use the light theme.

Deeper history of every decision is in `seed/training/new-hire/README.md`.
