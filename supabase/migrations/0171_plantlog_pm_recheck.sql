-- Migration 0171 — Plantlog compliance: mark a PM alert as re-checked.
--
-- The 9:30 crew logs its afternoon round between about 3:30 and 5:30 PM and
-- the tablets upload at the end of the shift or the next morning (12-01: all
-- 13 buildings listed by the 6 PM alert had done the round; 10 uploads
-- arrived by 7 PM, 3 at 7 AM the next day).
--
-- The poller now sends the PM alert from the 7 PM pull, and on the first run
-- of the next weekday reports on every building that alert listed (in,
-- late, or still missing). rechecked_at is the dedupe for that follow-up:
-- the run that flips it from null sends the email.

alter table public.plantlog_compliance_alerts
  add column if not exists rechecked_at timestamptz;

comment on column public.plantlog_compliance_alerts.rechecked_at is
  'PM rows: when the next-morning recheck email for this alert was sent (null = not yet). Unused on AM rows — their recheck rides in the same day''s PM email.';
