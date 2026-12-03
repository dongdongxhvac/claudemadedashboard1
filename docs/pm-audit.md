# PM Audit — build spec for Claude Code

Status: database layer is **live** in Supabase (`iujuibvcahuapzowjtym`). This spec covers the two
remaining pieces: the VM poller hook and the dashboard section. Both sites (UPark + Binney) share
one schema, keyed on `site_code`.

Design canvas (3 artboards: queue → review card → scorecard): `COVE PM Audit UI` in Claude artifacts.

---

## 1. What it does

Every Sunday 23:05 ET a pg_cron job scores last week's closed recurring PMs, builds a review queue
(flagged + 5 random per site), and prunes old task history. Monday morning the manager reviews the
queue in COVE (~15 min), gives each task Pass / Coach / Fail, and the scorecard rolls up per tech.

Evidence comes from Cove's `GetPMTaskDetails` GraphQL query — steps, attachments, history — pulled
per task by the VM and stored in `pm_task_details`.

---

## 2. Database (already applied — do not recreate)

Migrations: `pm_audit_schema`, `pm_audit_flags_batch_close_requires_no_photos`,
`pm_audit_weekly_hours_gate_and_multi_notes`.

### Tables

| Table | Written by | Purpose |
|---|---|---|
| `pm_task_details` | VM (service role) | One row per Cove task: steps, attachments, history, notes, derived timestamps |
| `pm_audit_rules` | manager (UI later) | Photo / note minimums by template regex or pm_type |
| `pm_audit_note_stoplist` | seed | Boilerplate notes that count as empty |
| `pm_audit_queue` | cron | `(week_start, task_no)` → reason `flagged`/`good`/`random`, `flags[]` |
| `pm_audit_reviews` | UI | `(week_start, task_no)` → verdict, reason_tags[], note, reviewer_id |

### Views

| View | Grain | Use |
|---|---|---|
| `v_pm_task_details_backlog` | task | VM: closed recurring PMs with no (or stale) detail row |
| `v_tech_week_hours` | tech × week | latest weekly labor total from `labor_rows` |
| `v_pm_audit_flags` | close event | **UI reads this for the queue and review card** |
| `v_pm_audit_scorecard` | site × tech × week | **UI reads this for the scorecard** |

### Functions / cron

- `classify_pm(name)` — SQL twin of `classifyPM` (JS) / `classify_pm` (Python). Keep all three in sync.
- `build_pm_audit_queue(week_start date, random_per_site int = 5, flagged_per_tech int = 2, flagged_per_site int = 20,
  good_per_site int = 5)` — idempotent; random picks are seeded by week. Flagged rows are capped (0162) and the
  best good PMs are added, every tech's best one first (0163). See §8.
- `prune_pm_task_history(days)` — nulls `history` JSONB after 180 d unless the task was ever queued.
- cron `pm_audit_weekly` — `5 4 * * 1` UTC = Sunday 23:05 ET. Runs both of the above.

### `v_pm_audit_flags` columns the UI needs

```
task_no, site_code, building_code, equipment, task_name, assigned_to_name,
completed_on, completed_date_local, week_start, pm_type,
labor_hours, est_labor_hours, tech_week_hours,
has_details,                      -- false = detail row not loaded yet; photo/steps/note columns are null
cove_task_id, started_at, completed_at, close_note, note_count, note_chars,
steps_total, steps_checked, photo_count, attachment_count,
first_attachment_at, last_attachment_at,
min_photos, min_note_chars, note_must_match,
f_low_photos, f_steps_incomplete, f_thin_note, f_desk_close, f_low_labor, f_batch_close,
flags text[], flag_count
```

### Flag rules (v2 — migration 0163, manager's call 2026-11-17)

| Flag | Fires when |
|---|---|
| `no_photos` | has_details AND the PM expects photos (min_photos > 0) AND no photo AND no thick note |
| `steps_unexplained` | has_details AND steps_checked < steps_total AND the note does not say why (under `greatest(min_note_chars, 15)`, on the stoplist, or fails `note_must_match`) |
| `low_labor` | est ≥ 0.5 h AND labor < 25 % est **AND tech_week_hours < 30** |
| `batch_close` | est ≥ 0.5 h AND ≥ 4 other closes by same tech within ±5 min AND no photo AND no thick note |

- **Thick note** = 100+ characters across every note on the task (`note_thick`). It is evidence on its own.
- **Good PM** (`good`) = a photo or a thick note, and no flag. Model: PM-UNP-23356 (no photos, 7 of 8 steps,
  499-character note saying what was done and why the strainer waits).
- One photo is enough; the per-type minimum counts in `pm_audit_rules` now only mean "expects photos" (> 0).
- `desk_close` is gone — nobody runs the Cove timer (median start → complete was 0.7 min). A thin note alone
  (`note_thin`) and unchecked steps with a real note (`steps_open`) are shown, not flagged.
- v1 (until 2026-11-17) was: `low_photos` (count < minimum), `steps_incomplete`, `thin_note`, `desk_close`.

Scope: `pm_close_events.cmms_type = 'recurring'` only. On-demand tasks are excluded.

Rule lookup: first active `pm_audit_rules` row with `match_kind='template'` whose regex matches
`task_name` (by `priority`), else the `pm_type` row, else 1 photo / 15 chars.

### RLS

- `pm_task_details`: admin/manager/director/lead read all; engineer reads own (`assignee_name = current_user_cmms_name()`).
- `pm_audit_queue`, `pm_audit_reviews`: admin/manager/director/lead read; admin/manager/lead write reviews.
- `pm_audit_rules`: everyone reads; admin/manager write.
- Views inherit the underlying tables' RLS. Engineers will see their own rows in `v_pm_audit_flags` only.

---

## 3. VM — wire `cove_task_details.py` into `pm12_poller.py`

File: `cove_task_details.py` (in repo). Already handles fetch, normalize, upsert, backfill.

1. Import it in `pm12_poller.py`.
2. After the poller inserts new `pm_close_events` rows, collect their `cove_task_id`s (from `pm_rows`,
   same `task_no`) and call `on_close_events(session, supabase_client, ids)`.
   `session` must be the `requests.Session` that already carries the Cove auth cookie.
3. One-time: `python cove_task_details.py backfill 5000` drains `v_pm_task_details_backlog`
   (~5,900 tasks at 0.5 s each ≈ 50 min). Run it detached.
4. Verify: `select count(*), count(*) filter (where photo_count > 0) from pm_task_details;`

GraphQL endpoint `https://api.cove.is/gql`, operation `GetPMTaskAudit` (trimmed from the browser's
`GetPMTaskDetails`). Variable `{"id": "<cove_task_id>"}`. Auth rides in the `cove_manage_auth` cookie.

Photo URLs are plain Parse-server links (`https://api.cove.is/parse/files/<app>/<hash>.jpg`).
**Verified public (loads in incognito, no cookie).** Use `<img src>` directly; no proxy or Storage mirror.
Because they are unauthenticated, never put photo URLs in emails, exports or the client report.

---

## 4. Dashboard — new section "05 PM Audit" in `web/src/`

Three screens, matching the design canvas. Site toggle (UPark / Binney / Both) at the top of each.

### 4.1 Queue (`/audit`)

Data: `pm_audit_queue` for the selected `week_start`, joined to `v_pm_audit_flags` and
left-joined to `pm_audit_reviews`.

```sql
select q.*, f.*, r.verdict, r.reviewed_at
from pm_audit_queue q
join v_pm_audit_flags f on f.task_no = q.task_no and f.week_start = q.week_start
left join pm_audit_reviews r on r.task_no = q.task_no and r.week_start = q.week_start
where q.week_start = $1 and ($2 is null or q.site_code = $2)
order by (r.id is null) desc, q.reason, f.assigned_to_name, f.completed_on desc;
```

- Stat tiles: closed this week (from `v_pm_audit_flags` count), flagged, random, reviewed n/N, photo rate
  (`v_pm_audit_scorecard` aggregate; show “—” when `with_details = 0`).
- Filter pills: All / Flagged / Random / Open (unreviewed). Tech and Flag selects.
- Table columns: Task · PM + equipment/building · Tech · Closed (local, `Thu 2:54 PM`) · Labor `x / est` ·
  Photos `count / min_photos` · Steps `checked / total` · Note (`note_chars`, or the boilerplate word in red) · Flags (chips) · Verdict · action.
- When `has_details = false`: Photos/Steps/Note show “—” in grey, never red.
- Flag chip colors: red for `low_photos` with 0 photos and `desk_close`; orange for the rest; blue for Random sample.
- Week picker: ← / → by `week_start`. Default = most recent `week_start` in `pm_audit_queue`.

### 4.2 Review card (`/audit/:week/:task_no`)

Data: one `v_pm_audit_flags` row + `pm_task_details` (steps, attachments, notes, history) +
prior notes on the same equipment (`pm_task_details where equipment_id = $eq and task_no <> $task order by completed_at desc limit 3`) + existing `pm_audit_reviews` row.

Layout (left 60 % / right 40 %, stacks at phone width):

- Header: task_no, flag chips, task name, equipment · building, Tech / Closed / Labor / “Open in Cove” link (`https://manage.cove.is/` — exact task URL TBD; see §6).
- **Photos**: grid, `photo_count` thumbnails + dashed “missing” slots up to `min_photos`. Caption: uploaded time + uploader from `attachments[].uploadedAt/uploadedBy`. Click → lightbox.
- **Checklist**: `steps[]` with checked state; unchecked rows highlighted.
- **Timeline**: `history[]` sorted by `createdAt`; render `opened`, `assignee_changed`, `attachment_added` (n photos), `status_changed`, `labor_item_added`. Highlight the `in_progress`→`completed` pair when < 2 min.
- **Notes**: all `notes[]` entries with source badge; show `note_chars` vs `min_note_chars` and the Thin-note chip when `f_thin_note`.
- **Prior notes on this equipment**: up to 3, date + tech + task_no.
- **Verdict box**: Pass / Coach / Fail; reason pills (`missing_photos`, `wrong_photo`, `note_too_thin`, `steps_skipped`, `timing`, `follow_up_wo`); note textarea; **Save & next** → upsert `pm_audit_reviews` (`reviewer_id` = current `users.id`), then navigate to next unreviewed row in the same filter. Enter = Save & next.
- Prev / Skip in the header.

### 4.3 Scorecard (`/audit/scorecard`)

Data: `v_pm_audit_scorecard` for the last 4 / 8 / 13 weeks.

- Team tiles: photo rate, steps rate, note rate, flag rate, reviewed · pass %.
- Per-tech table: closed, photo %, steps %, flagged %, week_hours, pass %, 8-week sparkline of photo %, `top_flag`.
- Bars: flags by reason (unnest `flags` from `v_pm_audit_flags` over the window), photo rate by `pm_type`.
- Everything greys out with “needs backfill” while `with_details = 0`.

### 4.4 Rules editor (later, admin only)

CRUD on `pm_audit_rules`. Not in scope for the first PR.

---

## 5. Manager workflow (so the UI serves it)

1. Sunday night: cron builds the queue. Nothing for the manager to do.
2. Monday: open queue, work through Open rows. 30–60 s each. ~40 rows the first weeks, dropping as behavior changes.
3. Feedback to the tech happens in a 1:1 or message, not in the tool. The note field is for the manager.
4. Scorecard is manager-only for the first month; expose per-tech self-view after that.
5. Monthly: photo rate + pass rate → “PM quality verification” line in the BMR client report.

---

## 6. Open items / decisions already made

- **Photo minimums**: by pm_type (Major 3 / Filter 1 / Minor 1 / Test 0) with four template overrides
  (belt|sheave 3, lubricat|greas 2, check valve|strainer 2, water readings must contain a digit). Add rows as needed.
- **Note minimums**: Major 40 chars, others 15, stoplist applies. Combined across all notes on the task.
- **Low labor** is gated on the tech's week < 30 h (manager's call). Brandon G. and Austin M. sit at 31–32 h with 7 short closes each — borderline by design.
- **Batch close** only counts when the batch lacks photos; normal end-of-day paperwork closes are not flagged.
- **Cove task URL**: `https://manage.cove.is/networks/{network_id}/pm-tasks/{cove_task_id}?tab=task_steps`
  (tabs: `overview`, `task_steps`). Binney network = `moBABfC2ZR`; UPark network = `OoxMP8BZJF`.
  Add `sites.cove_network_id` and build the link from it.
- **Photo lightbox**: Cove opens photos in an overlay with prev/next + filmstrip; the review card should match.
- **Duplicate uploads**: PM-ROG-7497 appears to have the same 6 photos uploaded twice (12 attachments).
  Consider deduping by content hash in the poller so `photo_count` isn't inflated.
- **Photo URL auth**: public, verified (see §3).
- **`pm_type` on `pm_close_events`** is wrong (annuals typed Minor). The audit uses `classify_pm()` instead; the poller's classifier should be fixed separately.
- **Vision pass** (is the photo actually a sheave?) is phase 3, only on queued tasks.

---

## 7. Acceptance

- [ ] `pm_task_details` has rows for ≥ 95 % of `pm_close_events` where `cmms_type='recurring'` in the last 90 days.
- [ ] `select * from build_pm_audit_queue(<last Monday>, 5)` returns both sites.
- [ ] Queue page loads for the current week in < 1 s on Nano.
- [ ] Review card: all 12 photos for PM-ROG-7497 render; Save & next writes `pm_audit_reviews` and advances.
- [ ] Engineer login sees only their own rows; director sees everything read-only.
- [ ] Cron ran Sunday night (check `cron.job_run_details` for `pm_audit_weekly`).

---

## 8. As built (2026-11-17)

- **Hook**: `pm12_poller.py` calls `pull_close_details()` after the snapshot's bookkeeping; it takes the Cove
  ids straight from the closed fetch (no `pm_rows` lookup) and is capped at 150 tasks per run.
- **Backfill**: `v_pm_task_details_backlog` only sees closes whose task appeared in `pm_rows` after
  `cove_task_id` was added (0156, 2026-11-06) — 472 tasks, not ~5,900. Older closes are covered by
  `pm12_poller.py backfill-details [days]` (per site: `COVE_SITE=binney …`), which re-reads the closed list
  from Cove to get the ids. Safe to re-run; it fetches only what is still missing.
- **UI**: `web/src/routes/audit/` (`Queue`, `Review`, `Scorecard`), logic in `web/src/lib/pmAudit.ts`
  (tests: `node --experimental-strip-types web/src/lib/pmAudit.test.ts`), data in `web/src/hooks/usePmAudit.ts`.
  Routes `/audit`, `/audit/:week/:taskNo`, `/audit/scorecard`; the manager pages carry a `§05 PM audit` card.
- **Cove link**: network ids are a constant in `pmAudit.ts` (`COVE_NETWORK`), not a `sites` column — no schema change.
- **Review card** opens any closed recurring PM of the week, queued or not ("spot check").
- **Flags shown are live** (`v_pm_audit_flags`), so a queue frozen before the backfill shows more flags per
  row than it was queued for. The queue itself is not rebuilt by the UI.
- **Queue cap** (migration `0162_pm_audit_queue_cap`, applied 2026-11-17): with details loaded, 322 of the 338
  closes in the week of Nov 9 carried a flag, so the builder now queues each tech's worst 2 flagged closes and at
  most 20 per site (every tech's worst one first; worst = most flags, then Majors, then longest estimate), plus the
  5 random per site. That week comes to 45 rows. Re-runs no longer add rows. The scorecard still counts every close.
- **Rules v2** (migration `0163_pm_audit_flag_rules_v2`): see "Flag rules" in §2. Week of Nov 9 under v2: 272 of 338
  flagged, 46 good, 20 neither; the queue builds to 55 rows (35 flagged, 10 good, 10 random). Both audit views are
  now `security_invoker` with no `anon` grant — before, the public key could read them without a login — and the
  scorecard view no longer counts a close once per flag.

---

## 9. How the week was spent (2026-11-19)

Manager's two asks: expect photos only on Majors for now, and have the audit show how everyone spends their week.

- **Photos**: `pm_audit_rules` Minor and Filter Swap `min_photos` 1 → 0 (data change, noted on the rows). Over the last
  five weeks that takes `no_photos` from 1,047 closes to 171 and flagged closes from 1,137 to 396 of 1,414.
- **Week tab** (`/audit/week`, `web/src/routes/audit/Week.tsx`): per person and site — the labor report's total for the
  week, where those hours went by kind of work, hours per day, and how that person's closed PMs audited.
- **Why labor entries, not closes**: Cove logs labor as entries on a task (hours, day worked, who worked). Half of all
  entries are on a task assigned to someone else, and the big buckets (Binney's monthly `CAM-BLDRDS-…` building rounds,
  UPark's monthly "Unscheduled Tasks") stay open all month. So hours are counted on the performer and the day worked.
- **Migration `0166_pm_audit_week_time`**: `pm_task_details.site_code` / `cmms_type`; `v_audit_labor_items` (one row per
  labor entry on a PM task, plus one per closed work order — Cove gives WO hours only as a total at close);
  `v_tech_week_site_hours` (labor report total per person, site and week). Both views `security_invoker`, no `anon`.
- **Poller**: `pm12_poller.py` now also pulls details for any task, open or closed, recurring or on-demand, whose logged
  labor changed since the last pull (`pull_task_details`), capped at 150 per run; `backfill-details` catches up.
- **Kind of work** is read from the task name in the view (`bucket`): BMS, rounds, escort, meeting/training/coverage,
  unscheduled, else scheduled PM (recurring) or on-demand. The page folds these into six (`BUCKETS` in `pmAudit.ts`).
- **Limits**: "Logged" is the labor report as of that week's last poll, so late entries are missing from it; work-order
  hours land on the assignee in the week the WO closed; time on open work orders is not placed at all.
- **Scorecard hours split** (2026-11-19): a "Hours by engineer · PM / ODT / WO" table under the quality table, for the
  4 / 8 / 13-week window. PM = Cove type `recurring` (monthly rounds tasks included), ODT = `on_demand` (the shop's NPM),
  WO = work orders at close. It adds up `v_audit_labor_items` in the browser, a week at a time (`useAuditHoursSplit`);
  a grouped view would be lighter if it ever feels slow.
- **Catch-up pull** (2026-11-19): `backfill-details 180` for both sites pulled 4,609 tasks with no errors. The week of
  Nov 9 then placed 997 h against 993 h logged.

### Engineers only (2026-11-22)

The Week tab and the scorecard's "Hours by engineer" table show only people whose roster role is
`engineer` (leads included; people who have left are kept so past weeks stay whole). The labor report
also carries porters, managers and vendors. A Cove name is matched, ignoring case and spacing, against
`engineer_profiles.cmms_assignee_name` or the user's full name (`engineerKeys` / `rosterKey` in
`pmAudit.ts`, `useAuditEngineers`). Everyone left off is named under the Week table with their hours
and closes, and their hours are out of the tiles — so an engineer missing from the roster shows up
there, and is fixed in Admin › User Profiles, not in code. The queue and the scorecard's quality table
are not filtered: a PM closed under a manager's name is still a PM to audit.

The Week table's last column is three columns (PMs closed · Flagged · Good), and the bar colours are an
underline on the bucket headers, which keeps the table inside the 1280 px card; the header row locks to
the page from 1360 px wide, and inside the scrolling box below that.

### Binney's week runs Sunday to Saturday (2026-11-23, migration 0167)

Binney works Sun–Wed and Wed–Sat shifts, so the manager asked for Binney's Week tab, review queue and
scorecard to count Sunday–Saturday. UPark stays Monday–Sunday.

**The week key does not change.** `week_start` is still a Monday everywhere — the address, `pm_audit_queue`,
`pm_audit_reviews`, every view — at both sites. What differs is which days fall under a key:

| site | key `2026-11-09` covers |
|---|---|
| UPark | Mon Nov 9 … Sun Nov 15 |
| Binney | Sun Nov 8 … Sat Nov 14 (starts the day before the key) |

- SQL `audit_week_key(site, instant)` is the one place that says so. `v_pm_audit_flags` (so
  `v_pm_audit_scorecard` and `build_pm_audit_queue`, which read it) and `v_audit_labor_items` use it. The
  queue builder and the cron are unchanged: Sunday 23:05 ET still builds the key that just ended at both sites.
- Labor-report totals: `labor_rows` holds running totals per Monday week and other panels read it, so it is
  untouched. For Binney `watcher/labor_poller.py` also asks Cove for the Sunday–Saturday window each hour
  (and once more for the week that just ended, on Sunday and Monday) and upserts `audit_week_hours`
  (site, key, person). `v_tech_week_site_hours` and the flags' `tech_week_hours` take a site's week from
  that table when it has it, else from the polls. Backfill: `COVE_SITE=binney labor_poller.py
  backfill-audit-weeks [26]`. Read-only toward Cove.
- Client (`pmAudit.ts`): `weekFirstDay`, `auditWeekLabel`, `weekDays`, `auditWeekKeyOf`. Queries are the
  same for both sites; only labels and day columns differ. The Week tab shows Sun…Sat for Binney, Mon…Sun
  for UPark, and with both sites eight columns Sun…Sun (the first Sunday is Binney's, the last UPark's).
- Done once on 2026-11-23: 26 weeks of `audit_week_hours` backfilled; Binney's six queues deleted and
  rebuilt (26 / 21 / 30 / 30 / 30 / 27 rows; no reviews existed; UPark's queues unchanged).

Checked on real rows, week key 2026-11-09: Binney Nov 8 – 14, 21 engineers, logged 774 h, placed 764 h,
238 PMs closed; UPark Nov 9 – 15 unchanged (276 h logged, 108 closed).

### Week tab: double-booked hours and days against the PTO calendar (2026-11-23)

**Double-booked** (manager: "separate out the double book"). More than one entry by the same person on
the same task on the same day (`buildWeekTime`: `double`, `doubleByDay`, `doubleItems`). The largest entry
stands (the earliest of equals) and the others are the double-booked ones — which was typed first cannot
decide it, entries typed together carry the same time. The hours stay in every total — Cove has them — and are set apart: a tile, a line under the name,
an orange underline on the day, and their own block under the day when a name is opened. Left out: the
catch-all "unscheduled tasks" tasks (bucket `unscheduled`), which take one entry per small job, and work
orders (one total at close). Cove stores no start/end time on an entry — `performedAt` is the moment it was
typed unless someone back-dates it — so hours that overlap in time cannot be detected, and an entry typed
the next morning for yesterday shows as today's second entry.

**PTO marks** (manager: "mark the day green when it is matched the PTO calendar, otherwise red").
`dayMarks` judges each of a person's days before today:

| the day | mark |
|---|---|
| no hours, whole-day approved request on the calendar | green, labelled with its type (Vac, Sick, Hol …) |
| no hours on a scheduled day, nothing approved covers it | red `0` |
| hours logged on a whole-day PTO day (holidays excepted) | red, the hours |
| anything else (a day off, a worked day, part-day PTO) | no mark |

Scheduled days come from the profile's shift (`shifts.crew`, the PTO panel's rule): `sunday` = Sun–Wed,
`saturday` = Wed–Sat, otherwise Monday–Friday. A one-day request under 7 h is part of a day and does not
cover it; pending and denied requests do not count. `useAuditEngineers` now returns each roster name with
its `user_id` and crew; `useAuditPto` reads `pto_requests` for the days on the page. An engineer with no
hours and no closes all week has no row, so a whole week off does not show here.

**Removed entries (migration 0168).** `v_audit_labor_items` used to count every `labor_item_added` event
and ignore `labor_item_removed`, so an entry typed by mistake and deleted still counted (138 so far; one
task had nine added in 30 ms and eight removed) and showed as double-booked. A removal carries the entry's
person, hours and performed-at but no id, so it cancels one added entry with the same three on the same
task. `labor_item_updated` (190 events) has no id either and cannot be tied to the entry it changed; those
still count at the hours first typed. Week key 2026-11-09 after the fix: Binney 756.5 h placed (was 764.0),
double-booked 3.7 h across 5 engineers; UPark 252.6 h placed, double-booked 2.2 h across 3.

### Week is the front page; the shop print (2026-11-23)

- Tabs run Week · Queue · Scorecard. `/audit` is the Week tab (`/audit/week` still answers); the queue
  moved to `/audit/queue`; review cards stay at `/audit/:week/:taskNo` and light the Queue tab.
- **Print** (button beside the date range): the sheet the manager posts in the shop each Wednesday for the
  week before. Two columns of the table only — the engineer and the hours per day — landscape, the selected
  site and week. `PrintSheet` in `Week.tsx` is a portal on `document.body`, hidden on screen; its print CSS
  hides `#root`, so Ctrl-P on the Week tab prints the same sheet. Names run A–Z. A day the PTO calendar
  covers prints "PTO" with no kind of leave (it hangs on a wall), a scheduled day with nothing logged prints
  a boxed 0, days off are blank; no double-booked marks. Type size steps down with the head-count so up to
  26 people fit one page (Binney's 21 at 11 pt). Checked with headless Chrome `--print-to-pdf` against the
  dev server: one Letter-landscape page for Binney and for UPark, two for both sites together.

**Later the same day (manager).** The print sheet gained a **Total** column and a **Double** (double-booked
hours) column after the days, and prints in colour: PTO green, the boxed 0 and hours logged on a PTO day
red, double-booked orange. On screen the double-booked hours left the line under the name for a **Double**
column beside Logged — just the number. A week's total under **32 h** (`LOW_WEEK_HOURS`, `lowWeek`) is
highlighted red on screen (Logged) and on the sheet (Total), never for the week in progress. Total is
`weekTotal`: the labor report's figure, or what the entries add up to where that is more — it can exceed the
sum of the days, because the report also counts hours on work orders still open.

Approved PTO hours that week count toward the 32 (manager, same day): `ptoHoursInWeek` adds every approved
request in the person's week, any kind of leave; a request that runs past the week counts in proportion to
the scheduled days of it that fall inside. The Total shown stays hours worked — only the highlight uses
the sum. Week key 2026-11-09 on real rows: Binney 7 → 4 highlighted, UPark 6 → 5.

**Logged is net of double-booked (manager, same day: "just show logged column and name, total hrs − double
hrs").** The Double column is gone again, on screen and on the sheet. `netTotal` = `weekTotal` − `double`
is what the Logged column and the sheet's Total show, what rows are ordered by, and what the 32 h line is
measured against (plus approved PTO). On screen a reduced Logged is underlined orange and its tooltip gives
the sum ("43.0 h in Cove − 0.4 h double-booked"); the day columns, the bucket columns, Not placed and the
tiles still show hours as Cove has them. On the sheet the day cells are net too, so a row adds up.
The Prior week / Next week buttons sit in the title line between the date range and Print.

**Logged format (manager, same day: "25.8 (bigger) − 1.5 (smaller)").** The Logged cell and the sheet's
Total show the week's total in larger type and, where there are double-booked hours, a small orange "−1.5"
after it in a fixed slot, so the totals stay in a column. The big number is `weekTotal` (as Cove has it);
the tooltip gives the sum. Rows are still ordered by, and the 32 h line still measured against, `netTotal`.
On the sheet the day cells are as Cove has them again, so they add up to the big number.

**Yellow name (manager, same day).** An engineer's name is highlighted yellow, on screen and on the sheet,
when the week's total is flagged (under 32 h net, PTO counted) or a scheduled day has no hours documented
(a red 0) — `needsAttention`, `missingDays`. Hours logged on a PTO day do not turn the name yellow. The sheet
sets `print-color-adjust: exact`, so the yellow and the light red print without "Background graphics".

**Every engineer has a row (manager, same day: "still show someone who doesn't document any hrs").** The
Week table and the sheet list every active engineer whose home site is on the page and who was hired by the
end of the week, hours or not (`expectedEngineers` → the `expected` argument of `buildWeekTime`; the roster
hook now also reads `active`, `hiring_date` and the home site). A person with nothing logged shows 0 in red,
a red 0 on each scheduled day and a yellow name; one on approved leave all week shows PTO on those days and
is not flagged. People who have left get a row only in weeks they have hours. This replaces the earlier note
that a whole week off does not show. Week key 2026-11-09: Binney 21 → 23 rows.

**The sheet is the table alone (manager, same day: "no header, no footnote … bigger as possible, less
margin").** The title block, the "printed" line and the legend are gone; page margins are 0.25 in. The site
and week sit in the first column's heading ("Binney · Nov 8 – 14"). `printFont` picks the largest type that
keeps one landscape Letter page: limited by height for a big crew (about 15 pt for 23 people, 11 pt for 33)
and by the longest name's width for a small one (about 20 pt for 10). All sizes in the sheet's CSS are in em,
so they follow that one number. The colours keep their meaning without a key: green PTO, red boxed 0, red
total, yellow name, small orange minus.

### Day columns come from Cove's labor report (2026-11-23, migration 0169)

The day columns used to be added up from the labor entries on the tasks we hold. An engineer was flagged
for a Wednesday with no hours while Cove's report had 8.5 h for him that day — on work we hold no entry
for (his rounds tasks were up to date and did not carry it; an open work order is the likely place, Cove
gives those hours only at close). That week the whole Binney network's Wednesday was 166 h on the report
against 132 h in entries.

- `audit_day_hours` (site, day, person, hours): the labor report asked one Eastern day at a time. The labor
  poller upserts it for both sites — today and the two days before on every run, two weeks back on the
  first run of the day, so late entries land on the day they were worked. Read-only toward Cove. Backfill:
  `COVE_SITE=<site> labor_poller.py backfill-audit-days [190]` (run for both on 2026-11-23).
- `buildWeekTime(…, dayHours)`: where the table has a site's day, `byDay` is the report's figure for the
  person (0 if they are not on it); a day it does not have falls back to the entries. `entryByDay` keeps the
  entry sums, and a day cell's tooltip says when the report has more than the tasks we hold. So the days of
  a row now add up to Logged, and the red 0 / yellow name / print sheet all rest on Cove's own numbers.
- The columns by kind of work, Not placed and the entries under a name still come from the tasks we hold.
- Logged is the weekly poll, or the daily rows where they add up to more: UPark's weekly figure is as of that
  week's last poll, the daily rows are re-read since and include hours entered late (week key 2026-11-16 at
  UPark: 302 h on the weekly poll, 316 h by day).
- Week key 2026-11-16, Binney, on real rows: red 0 days 21 → 17, and every row's days sum to its Logged.

**Two yellows (manager, same day).** `attentionOf`: strong yellow when the week's total is flagged; very
light yellow when the total is fine but a scheduled day has no hours.

### What "Not placed" was made of, and the unassigned tasks (2026-11-23)

The manager exported Cove's Labor Analytics report for Binney, Nov 15–21 (672 entries, 696 h) and every
entry was matched against what the dashboard holds: 631 h matched, about 65 h did not.

| hours | what | why it was missed |
|---|---|---|
| ~41.5 | on-demand tasks created with no assignee and completed the same day | the roster filter never sees them; the open-unassigned fetch only catches a task while it is open |
| 9 | entries edited in Cove after they were typed | `labor_item_updated` carries no id (see 0168) |
| ~7 | work orders: two open, five never seen | hours arrive at close; the five were not looked into |
| 4 | an on-call task assigned to someone off the roster | roster filter |
| 2.25 | an old on-demand task (due March) that still collects time daily | outside the 60-day due-date window |
| ~1 | small entries on old tasks assigned off the roster | roster filter |

Fixed, with the manager's go-ahead: `fetch_unassigned_closed` in `pm12_poller.py` reads completed tasks
with no assignee inside the due-date window (111 at Binney, 1 at UPark on the day) and hands them to
`pull_task_details(…, labor_only=…)`, so their labor entries land in `pm_task_details`. They are never
written to `pm_rows` or `pm_close_events`. `backfill-details` includes them. The other rows of the table are
left as they are: widening the roster filter would pull other departments' tasks.

**"Not placed" is now "Unknown" (manager, same day)** — the column, the tile and the notes; the field is still
`unplaced`. How it has run, all people on the labor report, as of 2026-11-23 after the unassigned-task pull:
Binney 6–30 h a week (about 1–4 % of ~750 h) over the last seven full weeks; UPark 45–90 h a week
(17–36 % of ~300 h), which has not been looked into.

**UPark's Unknown, and the manager's rounds tasks (2026-11-23).** UPark ran 45–90 h a week Unknown. Read
from Cove's lists: (1) the monthly building-rounds tasks ("730/750MS November Rounds (CW Manager)", "300MA
Nov Rounds", …) are assigned to the UPark engineering manager and the engineers log their rounds on them —
24 tasks, 165 h month to date — and UPark's roster is engineers only, so they were never pulled; (2) 14 open
work orders carry 76 h, which only arrive at close. Fixed (1), with the manager's go-ahead:
`cove_roster.labor_only_assignee_ids` gives the Cove IDs of a site's managers where the roster leaves them
out, and `pm12_poller.fetch_manager_tasks` pulls their tasks for labor entries only (never `pm_rows` or
`pm_close_events`). The UPark manager's `cove_user_id` was filled in from the task list. (2) is left: an
open order's hours are a running total with no day on it.

**On-demand split three ways (manager 2026-11-23): ODT-E · ODT-R · ODT-A.** The Week tab's columns by kind
of work are now PMs · Rounds · ODT-E (escort) · ODT-R (repair) · ODT-A (all other on-demand: the
unscheduled-task tasks, meetings, training and coverage included) · BMS · WOs; the old "Other" column is
gone. `bucketOf(kind, taskName)` does it on the client, no view change. Escort is the view's `escort` kind
(the name says "escort"). Repair has no field in Cove — on-demand tasks are named in free text — so
`REPAIR_RE` reads it from the name: repair, replace, leak, fix, broken, trip, fail, fault, troubleshoot,
rebuild, seal, "not working", "no heat / cool / run / power / status / flow". Only the view's `on_demand`
kind is tested. On real rows (Binney, week keys 11-09 and 11-16): ODT-E 15–17 h, ODT-R 14–35 h, ODT-A
175–195 h; UPark has no ODT-R, its on-demand names say "maintenance", "tube punching", "cleaning". Colours:
seven slots in bar order, validated — escort violet, repair green, all-other keeps on-demand's aqua.

**The manager's rules for the split (2026-11-23, replacing the keyword-only repair rule above).** For a
task of the view's `on_demand` kind, by its title, in this order (`bucketOf`):

1. boiler or chiller opening / closing, tube punching, and (added the same day) any title with maintenance,
   cleaning or inspection, glycol or drip drums (2026-11-24), or with the word PM in it → **PMs** (`PM_LIKE_RE`; "ch1" counts as a chiller;
   "cleaned up" a spill does not; a time of day such as "3 PM" does not);
2. the title names a piece of equipment, or says on-call → **ODT-R** (`EQUIPMENT_RE`, `ONCALL_RE`; a repair
   word from `REPAIR_RE` counts too, so "Gym leak in ceiling" is a repair);
3. everything else → **ODT-A**: training, meetings, van service, the unscheduled-task tasks, and titles that
   say nothing ("650", "home depot").

Escort stays ODT-E; a title with "training" or "meeting" is ODT-A even when it names equipment (the view
calls it `meeting` first). ODT-A is drawn gray (the catch-all); the scorecard's ODT keeps its aqua. The
Unknown column's header is "Unk". Three weeks of real rows (keys 11-02 … 11-16): Binney PMs 695 · Rounds 585
· ODT-E 39 · ODT-R 414 · ODT-A 224 · BMS 202 h; UPark PMs 268 · Rounds 197 · ODT-E 16 · ODT-R 40 · ODT-A 216 h
(194 h of that is its unscheduled-task tasks). To add an equipment word or abbreviation, extend `EQUIPMENT_RE`.

**"Where the hours went" panel (manager 2026-11-24: "format better, layout better").** One bar for the whole
crew, split by kind of work, then a cell per kind under it in the same order: colour square and short name
(PMs, Rounds, ODT-E, ODT-R, ODT-A, BMS, WOs), the hours large with the share beside them, and a one-line
note (`BUCKETS[].note`). The long descriptions moved to tooltips.

**Click a kind's hours for its split (manager 2026-11-24).** Each cell of the panel (and each segment of the
bar) opens a pop-up: the kind's total and share, then **by engineer** (hours, a bar against the largest, how
many tasks) and **by task** (hours, title, task number, building, entries, who) — `bucketSplit` over the
rows on the page, so it follows the site, the week and the engineers-only rule. Closes with Esc, the Close
button or a click outside. It is rendered inside the page, so the print sheet's CSS hides it.

**The engineer's row locks too (manager 2026-11-24).** On the Week table every engineer row is sticky just
under the header row (`.audit-week-row > td` in `index.css`, `top: var(--audit-head-h)`; `Week.tsx` measures
the header with a ResizeObserver and sets the variable on the table). All rows stick at the same line and a
later row paints over an earlier one, so an open engineer's totals stay in view while their entries scroll,
until the next engineer's row arrives and takes the line.

### Company holidays on the Week tab (2026-12-03, manager: "plug in holiday too")

Thanksgiving week showed a red 0 on Thursday and Friday for everyone. The Week tab now reads the BMR
holiday list both sites already share (`web/src/lib/bmrHolidays.ts`, the PTO panel's list; a holiday is a
paid day off at both sites and is never charged to PTO):

- `dayMarks(…, { holidays })`: a holiday on one of the person's scheduled days with no hours is green
  **Hol** (the tooltip names it), never a red 0 — inside a vacation too. A holiday that was worked shows its
  hours as usual; a holiday on a day off stays blank.
- `holidayHoursInWeek`: a full day (`dayLength`: 10 h for the Sun–Wed and Wed–Sat crews, 8 h otherwise) for
  each such holiday counts toward the 32 with approved PTO. `ptoHoursInWeek` leaves holidays out when it
  spreads a request that runs past the week.
- The print sheet prints **HOL** on those days (PTO still prints without its kind).

Real rows, week key 2026-11-23: red 0 days 21 → 3 at UPark and 26 → 4 at Binney; strong-yellow names 8 → 2
and 12 → 5. To change the holidays, edit `BMR_HOLIDAYS`.
