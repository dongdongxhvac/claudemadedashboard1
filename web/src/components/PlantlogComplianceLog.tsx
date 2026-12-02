// §06 — round compliance by building (plantlog_compliance_log, migration 0170).
//
// One row per building, one column per weekday, two marks per cell (AM, PM).
// The poller rewrites the past 7 days every hour, so a round that was done on
// time but uploaded later shows as "synced late" here even though the alert
// email listed it as missing.
import { useMemo } from 'react';
import {
  usePlantlogComplianceLog,
  type PlantlogComplianceLogRow,
  type PlantlogComplianceStatus,
} from '../hooks/usePlantlog';

const STATUS: Record<PlantlogComplianceStatus, { mark: string; word: string; color: string }> = {
  on_time:     { mark: '✓', word: 'on time',     color: 'var(--color-ok, #10b981)' },
  synced_late: { mark: '↥', word: 'synced late', color: 'var(--color-accent)' },
  late:        { mark: '◷', word: 'late',        color: 'var(--color-warn, #d97706)' },
  missing:     { mark: '✗', word: 'missing',     color: 'var(--color-danger)' },
};
const ORDER: PlantlogComplianceStatus[] = ['on_time', 'synced_late', 'late', 'missing'];

function dayDate(ymd: string): Date {
  return new Date(ymd + 'T00:00:00');
}

/** 'HH:MM:SS' -> 'HH:MM' (24 h, like the rest of §06). */
function hhmm(t: string | null): string {
  return t ? t.slice(0, 5) : '';
}

/** UTC ISO -> 'MM/DD HH:MM' in ET. */
function fmtSynced(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit' });
  const time = d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}

function markTitle(r: PlantlogComplianceLogRow): string {
  const parts = [`${r.building} · ${r.window_key.toUpperCase()} · ${STATUS[r.status].word}`];
  if (r.first_entry) parts.push(`first entry ${hhmm(r.first_entry)}`);
  if (r.synced_at) parts.push(`reached the dashboard ${fmtSynced(r.synced_at)}`);
  return parts.join(' · ');
}

function Mark({ row, closed }: { row: PlantlogComplianceLogRow | undefined; closed: boolean }) {
  if (closed) {
    return <span className="t-muted" title="No building logged a round this day (holiday or closure)" style={{ display: 'inline-block', width: '1.1em', textAlign: 'center' }}>–</span>;
  }
  if (!row) {
    return <span className="t-muted" title="Not checked yet" style={{ display: 'inline-block', width: '1.1em', textAlign: 'center' }}>·</span>;
  }
  const s = STATUS[row.status];
  return (
    <span
      title={markTitle(row)}
      style={{ display: 'inline-block', width: '1.1em', textAlign: 'center', color: s.color, fontWeight: 700, fontSize: '0.95rem', lineHeight: 1, cursor: 'help' }}
    >
      {s.mark}
    </span>
  );
}

export function PlantlogComplianceLog({ days }: { days: number }) {
  const q = usePlantlogComplianceLog(days);

  const grid = useMemo(() => {
    const rows = q.data ?? [];
    const dayset = new Set<string>();
    const byBuilding = new Map<string, Map<string, PlantlogComplianceLogRow>>();
    for (const r of rows) {
      dayset.add(r.et_day);
      let m = byBuilding.get(r.building);
      if (!m) { m = new Map(); byBuilding.set(r.building, m); }
      m.set(`${r.et_day}|${r.window_key}`, r);
    }
    const sortedDays = [...dayset].sort();
    // A weekday on which no building logged anything is a holiday or a
    // closure, not 28 missed rounds: shown as dashes and left out of counts.
    const open = new Set(rows.filter((r) => r.status !== 'missing').map((r) => r.et_day));
    const closedDays = new Set(sortedDays.filter((d) => !open.has(d)));
    const counted = rows.filter((r) => !closedDays.has(r.et_day));
    const buildings = [...byBuilding.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const count = (list: PlantlogComplianceLogRow[]) => {
      const c: Record<PlantlogComplianceStatus, number> = { on_time: 0, synced_late: 0, late: 0, missing: 0 };
      for (const r of list) c[r.status] += 1;
      return c;
    };
    const perBuilding = buildings.map((b) => {
      const m = byBuilding.get(b)!;
      return { building: b, cells: m, counts: count(counted.filter((r) => r.building === b)) };
    });
    return { sortedDays, closedDays, perBuilding, totals: count(counted) };
  }, [q.data]);

  if (q.error) {
    return <p className="t-small t-danger mb-6">Error loading the compliance log: {(q.error as Error).message}</p>;
  }
  if (q.isLoading || grid.perBuilding.length === 0) return null;

  const sticky = { position: 'sticky' as const, left: 0, background: 'var(--color-card)' };
  return (
    <div className="mb-6">
      <div className="t-small t-muted uppercase tracking-wider mb-1">
        Round compliance by building · AM by 10:30 · PM noon to 17:55
      </div>
      <div className="t-small mb-2 flex gap-3 flex-wrap">
        {ORDER.map((k) => (
          <span key={k}>
            <span style={{ color: STATUS[k].color, fontWeight: 700, fontSize: '0.95rem' }}>{STATUS[k].mark}</span>{' '}
            <span className="t-muted">{STATUS[k].word}</span>{' '}
            <span className="t-mono">{grid.totals[k]}</span>
          </span>
        ))}
        <span className="t-muted">· each day shows AM then PM · hover a mark for times</span>
      </div>
      <div className="overflow-x-auto">
        <table className="t-mono t-small" style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th className="text-left pb-2 pr-3" style={sticky}>Building</th>
              {grid.sortedDays.map((d) => (
                <th key={d} className="text-center pb-2 px-2">
                  <div>{dayDate(d).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })}</div>
                  <div className="t-muted" style={{ fontSize: '0.7rem' }}>
                    {dayDate(d).toLocaleDateString(undefined, { weekday: 'short' })}
                  </div>
                </th>
              ))}
              <th className="text-right pb-2 pl-3" title="Windows in this period that were late or missing">Late</th>
              <th className="text-right pb-2 pl-3">Missing</th>
            </tr>
          </thead>
          <tbody>
            {grid.perBuilding.map((row) => (
              <tr key={row.building} style={{ borderTop: '1px solid var(--color-border-soft)' }}>
                <td className="py-1 pr-3" style={sticky}>{row.building}</td>
                {grid.sortedDays.map((d) => (
                  <td key={d} className="text-center px-2 py-1" style={{ whiteSpace: 'nowrap' }}>
                    <Mark row={row.cells.get(`${d}|am`)} closed={grid.closedDays.has(d)} />
                    <Mark row={row.cells.get(`${d}|pm`)} closed={grid.closedDays.has(d)} />
                  </td>
                ))}
                <td className="text-right pl-3 py-1" style={{ color: row.counts.late ? STATUS.late.color : 'var(--color-text-muted)' }}>
                  {row.counts.late || '·'}
                </td>
                <td className="text-right pl-3 py-1 font-semibold" style={{ color: row.counts.missing ? STATUS.missing.color : 'var(--color-text-muted)' }}>
                  {row.counts.missing || '·'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
