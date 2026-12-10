// Binney St — Open PMs · Cove. Read only.
//
// Every open Binney PM from the latest pm12 snapshot: search, an
// "unassigned only" box (off by default) and the cluster → building
// drill-down, all on one row.
//
// This was the "Assign PMs · Cove" panel (0156), the dashboard's one write
// to Cove: a picker and an Assign button per PM, plus a bulk bar, queued
// pm_assign_requests rows for the VM's pm_assign_watcher.py. The user had
// every write control removed on 2026-12-10 — the Assign-to picker, the
// Assign button, the status column, the row tick boxes and bulk bar, the
// recent-requests list — and with them the hooks that inserted requests
// (hooks/useBinneyPmAssign.ts, deleted). The dashboard now has no code
// that writes to Cove; do not add one back unless the user asks for it.
// Nothing here reads COVE_WRITE_ENABLED any more: a list needs no gate.
//
// Managers only (manageScopeFor !== 'none').
import { useMemo, useState } from 'react';
import { useMe, manageScopeFor } from '../../hooks/useMe';
import { useBinneyPmRows, useBinneySnapshotAges, type BinneyPmRow } from './hooks/useBinneySnapshots';
import { isClosed, localISODate } from '../../lib/dashboard';
import { inputStyle } from '../../lib/binneyRounds';
import { useBinneyBuildings } from './hooks/useBinneyOps';
import { makeBuildingClusterLookup } from '../../lib/binneyBuildingMatch';
import { CLUSTER_STYLE, CLUSTER_LABEL, type Cluster } from '../../lib/binneyRounds';

/** Start is shown bold when the PM landed in Cove within this many days of
 *  today. Start = Cove createdAt — Cove's PM task has no separate start
 *  date (its PMTaskBase fragment: createdAt / dueDate / completedOn /
 *  updatedAt only). */
const START_WINDOW_DAYS = 5;

function fmtDue(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function BinneyOpenPmsPanel() {
  const me = useMe().data;
  const canSee = manageScopeFor(me) !== 'none';
  const pmQ = useBinneyPmRows();
  const agesQ = useBinneySnapshotAges();

  // Off by default (user 2026-12-10): the list opens on every open PM.
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [search, setSearch] = useState('');
  // Cluster → building drill-down (user 2026-11-13: "more prominent, easier"):
  // East / West switch with live counts beside the unassigned box (user
  // 2026-12-10), then the cluster's building chips with counts under it.
  type ClusterPick = 'all' | Cluster | 'none';
  const [clusterPick, setClusterPickRaw] = useState<ClusterPick>('all');
  const [buildingPick, setBuildingPick] = useState<string | null>(null); // Cove building name
  const setClusterPick = (c: ClusterPick) => { setClusterPickRaw(c); setBuildingPick(null); };
  const buildingsQ = useBinneyBuildings();
  const clusters = useMemo(() => makeBuildingClusterLookup(buildingsQ.data ?? []), [buildingsQ.data]);
  const todayIso = localISODate(new Date());
  // Every filter except cluster / building — the switch and the chips count
  // against this, so their numbers always say "how many if I click here".
  const baseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ((pmQ.data ?? []) as BinneyPmRow[])
      .filter((r) => !isClosed(r.status))
      .filter((r) => !unassignedOnly || !(r.assigned_to_name ?? '').trim())
      .filter((r) => !q || [r.task_no, r.name, r.building_code, r.equipment, r.assigned_to_name].some((v) => (v ?? '').toLowerCase().includes(q)))
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || (a.task_no ?? '').localeCompare(b.task_no ?? ''));
  }, [pmQ.data, unassignedOnly, search]);

  const clusterOfRow = (r: BinneyPmRow): ClusterPick => clusters.clusterOf(r.building_code) ?? 'none';

  const clusterCounts = useMemo(() => {
    const c: Record<ClusterPick, number> = { all: baseRows.length, east: 0, west: 0, none: 0 };
    for (const r of baseRows) c[clusterOfRow(r)]++;
    return c;
  }, [baseRows, clusters]); // eslint-disable-line react-hooks/exhaustive-deps

  const inCluster = useMemo(
    () => (clusterPick === 'all' ? baseRows : baseRows.filter((r) => clusterOfRow(r) === clusterPick)),
    [baseRows, clusterPick, clusters]); // eslint-disable-line react-hooks/exhaustive-deps

  // Buildings inside the chosen cluster, busiest first.
  const buildingChips = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of inCluster) { const k = r.building_code ?? '(no building)'; m.set(k, (m.get(k) ?? 0) + 1); }
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [inCluster]);

  const rows = useMemo(
    () => (buildingPick === null ? inCluster : inCluster.filter((r) => (r.building_code ?? '(no building)') === buildingPick)),
    [inCluster, buildingPick]);

  // All hooks are above this line (rules-of-hooks).
  if (!canSee) return null;

  const pmAge = agesQ.data?.pm12 ? fmtWhen(agesQ.data.pm12) : 'never';

  return (
    <section className="t-card" style={{ padding: '1rem 1.25rem', borderTop: '3px solid var(--color-accent)' }}>
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title" style={{ letterSpacing: '0.04em' }}>Open PMs · Cove</h2>
          <span className="t-small t-muted">read only — assign in Cove</span>
        </div>
        <span className="t-small t-muted">PM snapshot <b className="t-text">{pmAge}</b></span>
      </div>

      <div className="flex items-center gap-4 flex-wrap mb-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search PM no · task · building · assignee"
          className="rounded px-2 py-1 t-small t-text"
          // Outlined all the time, not only on focus (user 2026-12-10): the
          // search is the way into this list, so it should be easy to spot.
          style={{ background: inputStyle.background, width: 300, border: '2px solid var(--color-accent)', borderRadius: 6, outlineColor: 'var(--color-accent)' }}
        />
        <label className="t-small t-text inline-flex items-center gap-1">
          <input type="checkbox" checked={unassignedOnly} onChange={(e) => setUnassignedOnly(e.target.checked)} />
          unassigned only
        </label>
        {/* Cluster switch, on the filter row — counts are "how many if I
            click here" under the search and the box. The cluster's
            buildings follow as chips, busiest first. */}
        <span className="inline-flex items-center gap-2">
          <span className="t-small t-muted uppercase tracking-wider" style={{ fontSize: 10 }}>Cluster</span>
          <div className="inline-flex rounded overflow-hidden" style={{ border: '1px solid var(--color-border)' }}>
            {(['all', 'east', 'west', 'none'] as ClusterPick[]).map((c) => {
              const on = clusterPick === c;
              const st = c === 'east' || c === 'west' ? CLUSTER_STYLE[c] : null;
              const label = c === 'all' ? 'All' : c === 'none' ? 'No cluster' : CLUSTER_LABEL[c];
              return (
                <button key={c} type="button" onClick={() => setClusterPick(c)}
                  className="t-small px-3 py-1"
                  title={c === 'east' ? 'Kendall side · Ed Nardone' : c === 'west' ? '301 side · Andrew Balbo' : c === 'none' ? 'PMs whose building has no cluster' : 'every cluster'}
                  style={{
                    fontWeight: on ? 700 : 500,
                    background: on ? (st ? st.bg : 'var(--color-accent)') : 'var(--color-card)',
                    color: on ? (st ? st.fg : 'white') : 'var(--color-text)',
                    borderLeft: c === 'all' ? 'none' : '1px solid var(--color-border)',
                    borderBottom: on && st ? `2px solid ${st.fg}` : '2px solid transparent',
                  }}>
                  {st && <span className="t-mono mr-1" style={{ fontWeight: 800 }}>{st.letter}</span>}
                  {label}
                  <span className="t-mono ml-1.5" style={{ opacity: 0.75 }}>{clusterCounts[c]}</span>
                </button>
              );
            })}
          </div>
          {(buildingPick !== null || clusterPick !== 'all') && (
            <button type="button" className="t-small t-accent hover:underline" onClick={() => setClusterPick('all')}>reset</button>
          )}
        </span>
        <span className="t-small t-muted">{rows.length} shown</span>
      </div>
      {clusterPick !== 'all' && buildingChips.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mb-2">
          <span className="t-small t-muted uppercase tracking-wider mr-1" style={{ fontSize: 10 }}>Building</span>
          <button type="button" onClick={() => setBuildingPick(null)}
            className="t-small rounded px-2 py-0.5"
            style={{ border: '1px solid var(--color-border)', background: buildingPick === null ? 'var(--color-accent)' : 'var(--color-card)', color: buildingPick === null ? 'white' : 'var(--color-text)', fontWeight: buildingPick === null ? 700 : 500 }}>
            all <span className="t-mono ml-1" style={{ opacity: 0.8 }}>{inCluster.length}</span>
          </button>
          {buildingChips.map(([b, n]) => {
            const on = buildingPick === b;
            return (
              <button key={b} type="button" onClick={() => setBuildingPick(on ? null : b)}
                className="t-small rounded px-2 py-0.5"
                style={{ border: '1px solid var(--color-border)', background: on ? 'var(--color-accent)' : 'var(--color-card)', color: on ? 'white' : 'var(--color-text)', fontWeight: on ? 700 : 500 }}>
                {b} <span className="t-mono ml-1" style={{ opacity: 0.8 }}>{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {pmQ.error && <p className="t-small t-danger mb-2">Couldn't load PMs: {(pmQ.error as Error).message}</p>}
      {pmQ.isLoading ? (
        <p className="t-small t-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="t-small t-muted">No open PMs match.</p>
      ) : (
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          <table className="w-full t-small" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr className="t-muted uppercase tracking-wider text-left" style={{ fontSize: 10 }}>
                <th className="py-1 pr-3">PM</th>
                <th className="py-1 pr-3" title="the day the PM was created in Cove (Cove has no separate start date)">Start</th>
                <th className="py-1 pr-3">Due</th>
                <th className="py-1 pr-3">Bldg</th>
                <th className="py-1 pr-3">Task</th>
                <th className="py-1">Assigned</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const key = r.cove_task_id ?? r.task_no ?? r.object_id ?? '';
                const overdue = !!r.due_date && r.due_date < todayIso;
                const startsSoon = !!r.open_date && Math.abs((new Date(r.open_date + 'T00:00:00').getTime() - new Date(todayIso + 'T00:00:00').getTime()) / 86_400_000) <= START_WINDOW_DAYS;
                return (
                  <tr key={key} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td className="py-1 pr-3 t-mono whitespace-nowrap">{r.task_no ?? '—'}</td>
                    <td className="py-1 pr-3 whitespace-nowrap" style={startsSoon ? { fontWeight: 600 } : undefined}
                      title={r.open_date ? `created in Cove ${r.open_date}` : 'no created date'}>
                      {fmtDue(r.open_date)}
                    </td>
                    <td className="py-1 pr-3 whitespace-nowrap" style={overdue ? { color: 'var(--color-danger)', fontWeight: 600 } : undefined}>
                      {fmtDue(r.due_date)}
                    </td>
                    <td className="py-1 pr-3 whitespace-nowrap">
                      {(() => {
                        const c = clusters.clusterOf(r.building_code);
                        return c ? (
                          <span className="t-mono mr-1 rounded px-1" style={{ fontSize: 10, fontWeight: 700, background: CLUSTER_STYLE[c].bg, color: CLUSTER_STYLE[c].fg, border: `1px solid ${CLUSTER_STYLE[c].border}` }}
                            title={c === 'east' ? 'East cluster' : 'West cluster'}>
                            {CLUSTER_STYLE[c].letter}
                          </span>
                        ) : null;
                      })()}
                      {r.building_code ?? '—'}
                    </td>
                    <td className="py-1 pr-3" title={r.equipment ?? undefined}>
                      <span className="t-text">{r.name ?? '—'}</span>
                      {r.equipment && <span className="t-muted"> · {r.equipment}</span>}
                    </td>
                    <td className="py-1 whitespace-nowrap">{(r.assigned_to_name ?? '').trim() || <span className="t-muted">unassigned</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

    </section>
  );
}
