// BMS heartbeat daily report (Binney St, 2026-12-10) — the rules, no drawing.
//
// Binney's Power Automate flow sends one "Daily Heartbeat Report" email a
// day: every BMS property with an X under "Heartbeat Received" or "Missing
// Heartbeat". The Gmail poller stores each report as one row of
// bms_heartbeat_reports (0173). The wall tile (/binney/tv) and the manager
// page's panel both draw what heartbeatBoard() returns, so a rule changed
// here changes both.
//
// Rules:
//  - The board is the LATEST report. A property missing there also carries
//    the report it first went missing in (walking back through consecutive
//    reports), so the wall can say "since 12/7".
//  - A report that is too old is not an all-clear: `stale` is true and the
//    surfaces say so. Binney's report comes every day, weekends included
//    (user 2026-12-10: "binney is 7 days a week"), at about the same time
//    (2:34 PM), so the tolerance is a flat REPORT_STALE_HOURS: 24.5 h after
//    the last report (user 2026-12-10: "make it 24.5hrs after the last one").
//    The poller emails an alert at the same 24.5 h (watcher/
//    bms_heartbeat_alert.py, LATE_HOURS) — keep the two numbers together.
//    UPark's per-BMS heartbeats are Mon–Fri and keep their own rule.
//  - The time of the check is always written with its day in words —
//    "today 2:34 PM" / "yesterday 2:34 PM" (user 2026-12-10: "how to tell if
//    the status from yesterday email or today's email") — never a bare date.

export type HeartbeatResult = { property: string; ok: boolean };

export type HeartbeatReport = {
  gmail_msg_id: string;
  site_code: string;
  report_at_utc: string;
  received_at_utc: string;
  results: HeartbeatResult[];
};

export type HeartbeatRow = {
  property: string;
  ok: boolean;
  /** Missing only: time of the first report of the current missing run. */
  missingSince: string | null;
  /** Missing only: consecutive reports it has been missing in (latest included). */
  missingReports: number;
  /** Missing only: true when it was missing in every report we hold. */
  missingAllHistory: boolean;
};

export type HeartbeatBoard = {
  report: HeartbeatReport | null;
  /** Missing first (longest missing first), then online, each in report order. */
  rows: HeartbeatRow[];
  total: number;
  missing: number;
  online: number;
  hoursSince: number | null;
  stale: boolean;
};

/** Reports to keep on hand for the "missing since" walk. */
export const HEARTBEAT_HISTORY = 21;

/** A report is due every day of the week at about the same time; past this
 *  many hours the newest one is stale (yesterday's 2:34 PM report → flagged
 *  from 3:04 PM today). Same number as the alert email's LATE_HOURS. */
export const REPORT_STALE_HOURS = 24.5;

/** True when the newest report is older than the tolerance. */
export function isReportStale(hoursSince: number): boolean {
  return hoursSince > REPORT_STALE_HOURS;
}

const keyOf = (property: string) => property.trim().toLowerCase();

export function heartbeatBoard(reports: HeartbeatReport[], now: Date): HeartbeatBoard {
  // Newest first; a forwarded copy of the same report (same report time) counts once.
  const seen = new Set<string>();
  const sorted = [...reports]
    .sort((a, b) => b.report_at_utc.localeCompare(a.report_at_utc))
    .filter((r) => {
      const k = new Date(r.report_at_utc).toISOString();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  const report = sorted[0] ?? null;
  if (!report) return { report: null, rows: [], total: 0, missing: 0, online: 0, hoursSince: null, stale: false };

  const okIn = sorted.map((r) => new Map(r.results.map((x) => [keyOf(x.property), x.ok])));
  const rows: HeartbeatRow[] = report.results.map((x) => {
    if (x.ok) return { property: x.property, ok: true, missingSince: null, missingReports: 0, missingAllHistory: false };
    let n = 1;
    while (n < sorted.length && okIn[n].get(keyOf(x.property)) === false) n++;
    return {
      property: x.property, ok: false,
      missingSince: sorted[n - 1].report_at_utc,
      missingReports: n,
      missingAllHistory: n === sorted.length && sorted.length > 1,
    };
  });
  const order = new Map(rows.map((r, i) => [r, i]));
  rows.sort((a, b) =>
    Number(a.ok) - Number(b.ok) || b.missingReports - a.missingReports || order.get(a)! - order.get(b)!);

  const missing = rows.filter((r) => !r.ok).length;
  const hoursSince = (now.getTime() - new Date(report.report_at_utc).getTime()) / 3_600_000;
  return {
    report, rows, total: rows.length, missing, online: rows.length - missing,
    hoursSince, stale: isReportStale(hoursSince),
  };
}

/** "12/9 2:34 PM" in Eastern time — the report's own clock. */
export function fmtReportTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).replace(',', '');
}

const etDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** "today 2:34 PM" / "yesterday 2:34 PM" / "12/7 2:34 PM" — the report's
 *  time with its day said in words, Eastern time. */
export function fmtReportWhen(iso: string, now: Date): string {
  const at = new Date(iso);
  const days = Math.round((Date.parse(etDay(now)) - Date.parse(etDay(at))) / 86_400_000);
  if (days !== 0 && days !== 1) return fmtReportTime(iso);
  const time = at.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
  return `${days === 0 ? 'today' : 'yesterday'} ${time}`;
}

/** "12/7" in Eastern time. */
export function fmtReportDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric' });
}

/** "since 12/7" for a property missing in more than one report in a row;
 *  empty for one that went missing in the latest report. */
export function missingLabel(row: HeartbeatRow, board: HeartbeatBoard): string {
  if (row.ok || !row.missingSince || !board.report) return '';
  if (row.missingReports <= 1) return '';
  return `${row.missingAllHistory ? 'since before' : 'since'} ${fmtReportDay(row.missingSince)}`;
}
