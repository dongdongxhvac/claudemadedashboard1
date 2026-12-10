// Binney St — BMS heartbeats (user 2026-12-10). Read only.
//
// The "Daily Heartbeat Report" email Power Automate sends once a day — every
// BMS property with an X under "Heartbeat Received" or "Missing Heartbeat" —
// as a panel, so nobody has to open the email. Same rules as the wall's
// tile (lib/bmsHeartbeatReport.ts): the latest report, missing properties
// first with the report they went missing in, and an old report flagged
// instead of read as an all-clear.
import { useMemo } from 'react';
import { heartbeatBoard, fmtReportTime, missingLabel } from '../../lib/bmsHeartbeatReport';
import { useBinneyHeartbeatReports } from './hooks/useBinneyHeartbeat';

export function BinneyHeartbeatPanel() {
  const q = useBinneyHeartbeatReports();
  // dataUpdatedAt moves on every refetch, so the report's age is re-judged then.
  const board = useMemo(() => heartbeatBoard(q.data ?? [], new Date()), [q.data, q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const tone = !board.report ? 'var(--color-border)' : board.stale ? 'var(--color-warn)' : board.missing > 0 ? 'var(--color-danger)' : 'var(--color-ok)';
  const days = Math.floor((board.hoursSince ?? 0) / 24);

  return (
    <section className="t-card" style={{ padding: '1rem 1.25rem', borderTop: `3px solid ${tone}` }}>
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title" style={{ letterSpacing: '0.04em' }}>BMS heartbeats</h2>
          {board.report && (
            <>
              <span style={{ fontWeight: 700, color: board.stale ? 'var(--color-text-muted)' : board.missing > 0 ? 'var(--color-danger)' : 'var(--color-ok)' }}>
                {board.missing > 0 ? `${board.missing} missing` : 'All online'}
              </span>
              <span className="t-small t-muted">{board.online} / {board.total} online</span>
              {board.stale && (
                <span className="t-small" style={{ fontWeight: 600, color: 'var(--color-warn)' }}>
                  no new report · {days >= 1 ? `${days}d` : `${Math.round(board.hoursSince ?? 0)}h`} old
                </span>
              )}
            </>
          )}
        </div>
        {board.report && (
          <span className="t-small t-muted">daily report <b className="t-text">{fmtReportTime(board.report.report_at_utc)}</b></span>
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
    </section>
  );
}
