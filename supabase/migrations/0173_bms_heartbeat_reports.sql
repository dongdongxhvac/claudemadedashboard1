-- Migration 0173 — BMS heartbeat daily reports (Binney St, 2026-12-10).
--
-- UPark's heartbeats (0029) are one email per BMS per day, one row each in
-- bms_heartbeats. Binney St works differently: a Power Automate flow reads
-- every BMS heartbeat email of the day and sends ONE summary email,
-- "Daily Heartbeat Report- Binney" — a table of properties with an X under
-- "Heartbeat Received" or "Missing Heartbeat". Everyone opens that email once
-- a day to see which BMS is online.
--
-- That email now also reaches the pollers' Gmail account under its own label
-- (env GMAIL_BINNEY_HB_REPORT_LABEL); gmail_alarms_poller.py parses it with
-- watcher/bms_heartbeat_report.py and lands one row per report here. The
-- Binney wall (/binney/tv) and the Binney manager page read the latest
-- reports and draw the same table: who is online, who is missing and since
-- which report.
--
-- results = [{"property": "21 Erie", "ok": true}, …] in the report's order.
-- total / missing are denormalised counts of that array.
-- report_at_utc is the time written in the email body (Eastern → UTC);
-- received_at_utc is Gmail's INTERNALDATE.
--
-- Rollback: drop table public.bms_heartbeat_reports;

create table if not exists public.bms_heartbeat_reports (
  gmail_msg_id    text primary key,                 -- X-GM-MSGID
  site_code       text not null default 'binney',
  report_at_utc   timestamptz not null,
  received_at_utc timestamptz not null,
  results         jsonb not null,
  total           integer not null,
  missing         integer not null,
  subject_raw     text,
  inserted_at     timestamptz not null default now()
);

create index if not exists bms_heartbeat_reports_site_time_idx
  on public.bms_heartbeat_reports (site_code, report_at_utc desc);

alter table public.bms_heartbeat_reports enable row level security;
drop policy if exists bms_heartbeat_reports_read on public.bms_heartbeat_reports;
create policy bms_heartbeat_reports_read
  on public.bms_heartbeat_reports for select to authenticated using (true);

comment on table public.bms_heartbeat_reports is
  'One row per "Daily Heartbeat Report" email (Binney St): which BMS properties sent their daily heartbeat. Written by gmail_alarms_poller.py (service role); read by /binney/tv and the Binney manager page.';
