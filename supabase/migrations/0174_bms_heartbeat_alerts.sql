-- Migration 0174 — Binney BMS heartbeat alert emails: the dedupe / log table.
--
-- User 2026-12-10: "send me a email when no email or buildings has no
-- heartbeat. make it 24.5hrs after the last one". watcher/
-- bms_heartbeat_alert.py (run at the tail of gmail_alarms_poller.py) sends:
--   kind 'missing' — the latest daily report lists buildings with no
--                    heartbeat; one email per report. alert_key = the
--                    report's time.
--   kind 'late'    — no report 24.5 h after the last one; one email, then a
--                    reminder every 24 h. alert_key = "<last report time>#<n>".
-- The INSERT is the claim: UNIQUE(site_code, kind, alert_key) lets exactly
-- one poller run send each email. A row whose send failed is deleted by the
-- poller so the next run retries. Same pattern as plantlog_compliance_alerts
-- (0071).
--
-- Rollback: drop table public.bms_heartbeat_alerts;

create table if not exists public.bms_heartbeat_alerts (
  id            bigint generated always as identity primary key,
  site_code     text not null,
  kind          text not null check (kind in ('missing', 'late')),
  alert_key     text not null,
  report_at_utc timestamptz,
  detail        jsonb,
  recipient     text not null,
  sent_at       timestamptz not null default now(),
  unique (site_code, kind, alert_key)
);

create index if not exists bms_heartbeat_alerts_sent_idx
  on public.bms_heartbeat_alerts (site_code, sent_at desc);

-- Read-only for signed-in users; the poller writes with the service role.
alter table public.bms_heartbeat_alerts enable row level security;
drop policy if exists bms_heartbeat_alerts_read on public.bms_heartbeat_alerts;
create policy bms_heartbeat_alerts_read
  on public.bms_heartbeat_alerts for select to authenticated using (true);
