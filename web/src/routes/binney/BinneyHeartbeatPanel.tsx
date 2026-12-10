// Binney St — BMS heartbeats (user 2026-12-10). Read only.
//
// The "Daily Heartbeat Report" email Power Automate sends once a day — every
// BMS property with an X under "Heartbeat Received" or "Missing Heartbeat" —
// as a panel, so nobody has to open the email. Same rules as the wall's
// tile (lib/bmsHeartbeatReport.ts): the latest report, missing properties
// first with the report they went missing in, and an old report flagged
// instead of read as an all-clear.
//
// "Log" (user 2026-12-10: "keep the log so we can look back to see which
// building and how often is no heart beat") opens the look-back: one row per
// building, a cell per day for the last 30 / 90 / 365 days, how many reports
// it missed and when it last did. Every report is kept in
// bms_heartbeat_reports; nothing prunes it.
import { useMemo, useState } from 'react';
import { heartbeatBoard, heartbeatHistory, fmtReportWhen, fmtIsoDay, missingLabel, type HistoryCell } from '../../lib/bmsHeartbeatReport';
import { useBinneyHeartbeatReports, useBinneyHeartbeatLog } from './hooks/useBinneyHeartbeat';

const LOG_RANGES = [30, 90, 365] as const;
const CELL_COLOR: Record<HistoryCell, string> = {
  ok: 'var(--color-ok)',
  missing: 'var(--color-danger)',
  none: 'var(--color-border)',
  absent: 'transparent',
};
const CELL_TITLE: Record<HistoryCell, string> = {
  ok: 'heartbeat received',
  missing: 'NO heartbeat',
  none: 'no report that day',
  absent: 'not listed in that report',
};

/** The look-back: which building had no heartbeat, on which days, how often. */
function HeartbeatLog() {
  const [range, setRange] = useState<(typeof LOG_RANGES)[number]>(30);
  const q = useBinneyHeartbeatLog(range, true);
  const hist = useMemo(() => heartbeatHistory(q.data ?? [], range, new Date()), [q.data, range]);
  const everMissed = hist.rows.filter((r) => r.missed > 0).length;
  const noReport = hist.days.length - hist.reportDays;
  // A cell per day: narrower the longer the stretch, so a year still fits.
  const cell = range <= 30 ? 14 : range <= 90 ? 8 : 3;
  const gap = range <= 90 ? 2 : 0;

  return (
    <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--color-border-soft)' }}>
      <div className="flex items-center gap-3 flex-wrap mb-2">
        <span className="t-small t-muted uppercase tracking-wider" style={{ fontSize: 10 }}>Log · last</span>
        <span className="inline-flex" style={{ border: '1px solid var(--color-border)', borderRadius: 6, overflow: 'hidden' }}>
          {LOG_RANGES.map((d) => (
            <button key={d} type="button" onClick={() => setRange(d)} className="t-small px-2 py-0.5"
              style={{ background: d === range ? 'var(--color-accent)' : 'transparent', color: d === range ? '#fff' : 'var(--color-text)', fontWeight: d === range ? 700 : 400 }}>
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          ))}
        </span>
        {hist.days.length > 0 && (
          <span className="t-small t-muted">
            {fmtIsoDay(hist.days[0])} – {fmtIsoDay(hist.days[hist.days.length - 1])} · <b className="t-text">{hist.reportDays}</b> report{hist.reportDays === 1 ? '' : 's'}
            {noReport > 0 && <> · <b style={{ color: 'var(--color-warn)' }}>{noReport}</b> day{noReport === 1 ? '' : 's'} with no report</>}
            {' '}· <b style={{ color: everMissed > 0 ? 'var(--color-danger)' : 'var(--color-ok)' }}>{everMissed}</b> building{everMissed === 1 ? '' : 's'} missed at least once
          </span>
        )}
      </div>

      {q.isError ? (
        <p className="t-small t-danger">Could not load the log.</p>
      ) : q.isLoading ? (
        <p className="t-small t-muted">Loading…</p>
      ) : hist.rows.length === 0 ? (
        <p className="t-small t-muted">No reports in this stretch yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="t-small" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr className="t-muted" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                <th className="text-left pr-4 pb-1" style={{ fontWeight: 600 }}>Building</th>
                <th className="text-right pr-4 pb-1" style={{ fontWeight: 600 }}>No heartbeat</th>
                <th className="text-left pr-4 pb-1" style={{ fontWeight: 600 }}>Last time</th>
                <th className="text-left pb-1" style={{ fontWeight: 600 }}>
                  Day by day · {fmtIsoDay(hist.days[0])} → {fmtIsoDay(hist.days[hist.days.length - 1])}
                </th>
              </tr>
            </thead>
            <tbody>
              {hist.rows.map((r) => (
                <tr key={r.property} style={{ borderTop: '1px solid var(--color-border-soft)' }}>
                  <td className="pr-4 py-0.5 t-text" style={{ whiteSpace: 'nowrap', fontWeight: r.missed > 0 ? 700 : 400 }}>{r.property}</td>
                  <td className="pr-4 py-0.5 text-right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {r.missed > 0
                      ? <><b style={{ color: 'var(--color-danger)' }}>{r.missed}</b><span className="t-muted"> of {r.listed}</span></>
                      : <span className="t-muted">0 of {r.listed}</span>}
                  </td>
                  <td className="pr-4 py-0.5 t-muted" style={{ whiteSpace: 'nowrap' }}>{r.lastMissed ? fmtIsoDay(r.lastMissed) : '—'}</td>
                  <td className="py-0.5">
                    <span style={{ display: 'inline-flex', gap, verticalAlign: 'middle' }}>
                      {r.cells.map((c, i) => (
                        <span key={hist.days[i]} title={`${fmtIsoDay(hist.days[i])} · ${CELL_TITLE[c]}`}
                          style={{ width: cell, height: 14, borderRadius: range <= 90 ? 2 : 0, background: CELL_COLOR[c], opacity: c === 'ok' ? 0.45 : 1 }} />
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="t-small t-muted mt-2" style={{ fontSize: 10 }}>
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: CELL_COLOR.missing, verticalAlign: 'middle' }} /> no heartbeat
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: CELL_COLOR.ok, opacity: 0.45, verticalAlign: 'middle', marginLeft: 12 }} /> received
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: CELL_COLOR.none, verticalAlign: 'middle', marginLeft: 12 }} /> no report that day
            <span style={{ marginLeft: 12 }}>Hover a square for its date. Most missed first.</span>
          </p>
        </div>
      )}
    </div>
  );
}

export function BinneyHeartbeatPanel() {
  const q = useBinneyHeartbeatReports();
  const [logOpen, setLogOpen] = useState(false);
  // dataUpdatedAt moves on every refetch, so the report's age is re-judged then.
  const board = useMemo(() => heartbeatBoard(q.data ?? [], new Date()), [q.data, q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const tone = !board.report ? 'var(--color-border)' : board.stale ? 'var(--color-warn)' : board.missing > 0 ? 'var(--color-danger)' : 'var(--color-ok)';
  const when = board.report ? fmtReportWhen(board.report.report_at_utc, new Date()) : '';

  return (
    <section className="t-card" style={{ padding: '1rem 1.25rem', borderTop: `3px solid ${tone}` }}>
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title" style={{ letterSpacing: '0.04em' }}>BMS heartbeats</h2>
          {board.report && (
            <>
              {/* The time of the check sits right after the title, before the
                  status it dates (user 2026-12-10: "move the date there"). */}
              <span className="t-small t-muted">last check <b className="t-text" style={{ fontSize: 14 }}>{when}</b></span>
              <span style={{ fontWeight: 700, color: board.stale ? 'var(--color-text-muted)' : board.missing > 0 ? 'var(--color-danger)' : 'var(--color-ok)' }}>
                {board.missing > 0 ? `${board.missing} missing` : 'All online'}
              </span>
              <span className="t-small t-muted">{board.online} / {board.total} online</span>
              {board.stale && (
                <span className="t-small" style={{ fontWeight: 600, color: 'var(--color-warn)' }}>
                  no new report · status is from {when}
                </span>
              )}
            </>
          )}
        </div>
        {/* Log stays at the end of the row, bigger and bold (user 2026-12-10). */}
        {board.report && (
          <button type="button" onClick={() => setLogOpen((v) => !v)} className="t-accent hover:underline"
            style={{ fontSize: 15, fontWeight: 700, letterSpacing: '0.04em' }}>
            {logOpen ? 'HIDE LOG' : 'LOG'}
          </button>
        )}
      </div>

      {q.isError ? (
        <p className="t-small t-danger">Could not load the heartbeat reports.</p>
      ) : !board.report ? (
        <p className="t-small t-muted">{q.isLoading ? 'Loading…' : 'Waiting for the first Daily Heartbeat Report email.'}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '4px 10px' }}>
          {board.rows.map((r) => {
            const dot = r.ok ? (board.stale ? 'var(--color-text-muted)' : 'var(--color-ok)') : 'var(--color-danger)';
            return (
              <li key={r.property} className="t-small t-text"
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '2px 6px', borderRadius: 4, minWidth: 0,
                  ...(r.ok ? {} : { border: '1px solid var(--color-danger)', fontWeight: 700 }),
                }}>
                <span style={{ flex: '0 0 auto', width: 8, height: 8, borderRadius: '50%', background: dot }} />
                <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.property}>{r.property}</span>
                {!r.ok && (
                  <span style={{ marginLeft: 'auto', flex: '0 0 auto', fontSize: 10, fontWeight: 600, color: 'var(--color-danger)' }}>
                    {missingLabel(r, board) || 'missing'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {logOpen && board.report && <HeartbeatLog />}
    </section>
  );
}
