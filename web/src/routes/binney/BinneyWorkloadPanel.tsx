// Binney St — Workload · Performance + PMs closed · Labor.
//
// The manager page's light-theme version of the wall's two tiles
// (/binney/tv: Workload and PMs closed · labor), fed by the Binney-scoped
// snapshot hooks (0152). Same rules as the wall (user 2026-12-10: "apply
// the same rule as tv kiosk") — they live in lib/binneyWorkload.ts and both
// screens only draw the result:
//   * workload = open PMs overdue or due within 30 days, per person; Cove's
//     spelling matched to the roster ("Ed Nardone" is Edward Nardone);
//     two totals, due in 30 days then overdue; engineers by count, the
//     unassigned pile last; the managers' chips in the foot row beside the
//     stale-WO count;
//   * labor = every active engineer, least hours per workday first, red
//     under 8.5 h a day; days follow the 4×10 crews through yesterday,
//     minus BMR holidays and approved full-day PTO.
// The two halves are headed "Performance - Detail" (the labor table) and
// "Workload" (the PM chips) — the user's names, 2026-12-10. No list of
// stale WO numbers, as on the wall: the count chip only.
import { useMemo } from 'react';
import { usePtoRequests } from './hooks/useBinneyPto';
import {
  useBinneyPmRows, useBinneyWoRows, useBinneyLaborDaily, useBinneyPmCloses, useBinneySnapshotAges,
} from './hooks/useBinneySnapshots';
import { woDaysSinceUpdate, WO_STALE_DAYS, type WoRow } from '../../hooks/useCurrentSnapshots';
import { isClosed, addDays, localISODate } from '../../lib/dashboard';
import { shortNameIn } from '../../lib/binneyRounds';
import {
  WORKLOAD_AHEAD_DAYS, LOW_HOURS_PER_DAY, CREW_WINDOW_DAYS, UNASSIGNED,
  binneyWorkload, binneyCrewRows, isLowHours, type WorkloadCard,
} from '../../lib/binneyWorkload';
import { ClusterBadge } from './ClusterBadge';
import { useBinneyClusterIndex } from './hooks/useBinneyClusterIndex';

function formatAge(now: Date, ts: string | null | undefined): string {
  if (!ts) return 'never';
  const ms = now.getTime() - new Date(ts).getTime();
  if (ms < 0) return 'fresh';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return '< 1h';
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
}

const overduePill = {
  background: 'color-mix(in srgb, var(--color-danger) 14%, transparent)', color: 'var(--color-danger)',
  borderRadius: 4, padding: '0 0.35rem', fontSize: 11, fontWeight: 700,
} as const;
const chipGrid = { gridTemplateColumns: 'repeat(auto-fill, minmax(9.5rem, 1fr))' } as const;

export function BinneyWorkloadPanel() {
  const pmQ = useBinneyPmRows();
  const woQ = useBinneyWoRows();
  const laborQ = useBinneyLaborDaily(CREW_WINDOW_DAYS + 2);
  const closesQ = useBinneyPmCloses(CREW_WINDOW_DAYS + 2);
  const agesQ = useBinneySnapshotAges();
  const ptoQ = usePtoRequests();
  // Every active Binney person, managers included, with crew and cluster.
  const clusterIdx = useBinneyClusterIndex();

  // One clock per calendar day: the day-based math below only needs to move
  // when the date does (data refetches drive the rest).
  const todayIso = localISODate(new Date());
  const now = useMemo(() => new Date(), [todayIso]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = clusterIdx.people;
  const engineers = useMemo(() => people.filter((p) => p.role === 'engineer' && !p.is_manager), [people]);
  const roster = useMemo(() => people.map((p) => p.full_name), [people]);
  const neverPolled = agesQ.data && !agesQ.data.pm12 && !agesQ.data.labor;

  // ───────────── Workload: overdue + next 30 days, per person (shared rules)
  const workload = useMemo(() => binneyWorkload(pmQ.data ?? [], people, now), [pmQ.data, people, now]);

  const staleWos = useMemo(() => {
    const rows: WoRow[] = woQ.data ?? [];
    return rows
      .filter((w) => w.is_open !== false && !isClosed(w.status))
      .map((w) => ({ id: w.wo_id ?? '?', days: woDaysSinceUpdate(w, now) }))
      .filter((w): w is { id: string; days: number } => w.days !== null && w.days >= WO_STALE_DAYS)
      .sort((a, b) => b.days - a.days);
  }, [woQ.data, now]);

  // ───────────── Crew: PMs closed + labor hours, last 8 days (shared rules)
  const crew = useMemo(
    () => binneyCrewRows(closesQ.data ?? [], laborQ.data ?? [], ptoQ.data ?? [], engineers, now),
    [closesQ.data, laborQ.data, ptoQ.data, engineers, now]);

  // Labor hours are derived from daily snapshots, and the Binney labor poller
  // only started 2026-10-26 — until the window's first day has a snapshot the
  // hrs column is incomplete. Note it next to the title; disappears on its own.
  const laborNote = useMemo(() => {
    const days = (laborQ.data ?? []).map((l) => l.day_et).filter(Boolean).sort();
    if (days.length === 0) return null;
    const first = days[0];
    const winStartIso = localISODate(addDays(now, -(CREW_WINDOW_DAYS - 1)));
    if (first <= winStartIso) return null;
    const complete = addDays(new Date(first + 'T00:00:00'), CREW_WINDOW_DAYS - 1);
    const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `labor hrs collecting since ${fmt(new Date(first + 'T00:00:00'))} · complete ${fmt(complete)}`;
  }, [laborQ.data, now]);

  const half = Math.ceil(crew.length / 2);
  const cols = [crew.slice(0, half), crew.slice(half)];

  const loading = pmQ.isLoading || clusterIdx.loading;

  const badge = (name: string) => {
    const info = clusterIdx.lookup(name);
    return <ClusterBadge cluster={info?.cluster} role={info?.role} manager={info?.managerName} size={11} />;
  };
  const chipStyle = { background: 'var(--color-bg)', border: '1px solid var(--color-border)' };
  const chip = (c: WorkloadCard) => (
    <li key={c.name} className="flex items-baseline gap-1.5 rounded px-2 py-1 min-w-0" style={chipStyle}>
      <span className="t-mono t-text" style={{ fontWeight: 700, fontSize: 16 }}>{c.count}</span>
      {c.name === UNASSIGNED ? (
        <span className="t-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>Unassigned</span>
      ) : (
        <span className="t-text inline-flex items-center gap-1 min-w-0">
          <span className="truncate" title={c.name}>{shortNameIn(c.name, roster)}</span>
          {badge(c.name)}
        </span>
      )}
      {c.overdue > 0 && <span className="ml-auto" style={overduePill} title="overdue">{c.overdue}</span>}
    </li>
  );
  const err = pmQ.error ?? woQ.error ?? laborQ.error ?? closesQ.error ?? null;

  return (
    <section className="t-card" style={{ padding: '1rem 1.25rem', borderTop: '3px solid var(--color-warn)' }}>
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-3">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title" style={{ letterSpacing: '0.04em' }}>Workload · Performance</h2>
          {laborNote && (
            <span className="t-small t-warn" style={{ fontWeight: 600 }} title="Per-day hours come from daily Cove labor snapshots; the Binney poller is new, so earlier days in the window have none yet.">
              ⏳ {laborNote}
            </span>
          )}
        </div>
        <span className="t-small t-muted">
          PM <b className="t-text">{formatAge(now, agesQ.data?.pm12)}</b>
          <span className="mx-1">·</span>
          WO <b className="t-text">{formatAge(now, agesQ.data?.wo)}</b>
          <span className="mx-1">·</span>
          Labor <b className="t-text">{formatAge(now, agesQ.data?.labor)}</b>
        </span>
      </div>

      {err && <p className="t-small t-danger mb-2">Couldn't load Cove snapshots: {(err as Error).message}</p>}
      {neverPolled && !err && (
        <p className="t-small t-muted mb-3">
          No Binney Cove snapshots yet — the Binney pm12 / wo12 / labor pollers haven't run.
          Once they do (hourly, 7a–7p), this fills in.
        </p>
      )}

      <div className="grid gap-6" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr)' }}>
        {/* ── PMs closed · labor ── */}
        <div>
          <div className="t-small uppercase tracking-wider">
            <b className="t-text">Performance - Detail</b>
            <span className="t-muted"> · PMs closed · labor · last {CREW_WINDOW_DAYS} days</span>
          </div>
          <div className="t-small t-muted mt-0.5">
            hrs/days · days = crew schedule through yesterday · holidays + approved PTO excluded
            {' · '}<span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>red = under {LOW_HOURS_PER_DAY} h a day</span>
          </div>
          {crew.length === 0 ? (
            <p className="t-small t-muted mt-2">{loading ? 'Loading…' : 'No data.'}</p>
          ) : (
            /* Two halves, hrs/d before PMs (user 2026-10-29), a clear gutter +
               hairline between them so col-1 hours never read as col-2 names. */
            <div className="grid mt-2" style={{ gridTemplateColumns: '1fr 1fr', columnGap: '2.5rem' }}>
              {cols.map((col, i) => (
                <div key={i} className="grid items-baseline"
                  style={{
                    gridTemplateColumns: 'max-content auto auto', columnGap: '0.75rem', rowGap: '0.15rem',
                    ...(i > 0 ? { borderLeft: '1px solid var(--color-border)', paddingLeft: '1.25rem' } : {}),
                  }}>
                  <span className="t-small t-muted uppercase tracking-wider"> </span>
                  <span className="t-small t-muted uppercase tracking-wider text-right">hrs/d</span>
                  <span className="t-small t-muted uppercase tracking-wider text-right">PMs</span>
                  {col.map((c) => {
                    const low = isLowHours(c) ? { color: 'var(--color-danger)', fontWeight: 600 } : undefined;
                    return (
                      <div key={c.name} className="contents">
                        <span className="t-text inline-flex items-center gap-1" style={low}>
                          {shortNameIn(c.name, roster)}
                          {badge(c.name)}
                        </span>
                        <span className="t-mono text-right" style={low}>
                          {Math.round(c.hours)}
                          <span
                            className="t-small"
                            style={{ color: c.days >= c.fullDays ? 'var(--color-ok)' : 'var(--color-warn)', fontWeight: 600 }}
                          >
                            /{c.days}
                          </span>
                        </span>
                        <span className="t-mono text-right">{c.pms}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Workload ── */}
        <div>
          <div className="t-small uppercase tracking-wider"><b className="t-text">Workload</b></div>
          {/* The two totals, due in 30 days first, then overdue. */}
          <div className="grid gap-2 mt-1.5" style={{ gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)' }}>
            <div className="flex items-baseline gap-2 rounded px-3 py-1.5" style={{ ...chipStyle, borderLeft: '3px solid var(--color-border)' }}>
              <b className="t-mono t-text" style={{ fontSize: 26, lineHeight: 1.1 }}>{workload.due}</b>
              <span className="t-small t-muted uppercase tracking-wider">PMs due in {WORKLOAD_AHEAD_DAYS} days</span>
            </div>
            <div className="flex items-baseline gap-2 rounded px-3 py-1.5"
              style={workload.overdue > 0
                ? { background: 'color-mix(in srgb, var(--color-danger) 10%, var(--color-card))', border: '1px solid color-mix(in srgb, var(--color-danger) 45%, var(--color-border))', borderLeft: '3px solid var(--color-danger)' }
                : { ...chipStyle, borderLeft: '3px solid var(--color-border)' }}>
              <b className="t-mono" style={{ fontSize: 26, lineHeight: 1.1, color: workload.overdue > 0 ? 'var(--color-danger)' : 'var(--color-text)' }}>{workload.overdue}</b>
              <span className="t-small uppercase tracking-wider" style={{ color: workload.overdue > 0 ? 'var(--color-danger)' : 'var(--color-muted)' }}>PMs overdue</span>
            </div>
          </div>
          <div className="t-small t-muted uppercase tracking-wider mt-2">
            By engineer · overdue + next {WORKLOAD_AHEAD_DAYS} days · <span style={overduePill}>overdue</span>
          </div>
          {loading ? (
            <p className="t-small t-muted mt-2">Loading…</p>
          ) : workload.cards.length === 0 ? (
            <p className="t-small t-muted mt-2">Nothing on the board.</p>
          ) : (
            <ul className="grid gap-2 mt-2 list-none p-0 m-0" style={chipGrid}>{workload.cards.map(chip)}</ul>
          )}
          {/* Foot row: the stale-WO count as a chip, then the managers' own PMs. */}
          {(staleWos.length > 0 || workload.managers.length > 0) && (
            <ul className="grid gap-2 mt-3 list-none p-0 m-0" style={chipGrid}>
              {staleWos.length > 0 && (
                <li className="flex items-baseline gap-1.5 rounded px-2 py-1 min-w-0"
                  style={{ background: 'color-mix(in srgb, var(--color-danger) 10%, var(--color-card))', border: '1px solid color-mix(in srgb, var(--color-danger) 45%, var(--color-border))' }}
                  title={`Open WOs with no Cove update in ${WO_STALE_DAYS}+ days`}>
                  <span className="t-mono" style={{ fontWeight: 700, fontSize: 16, color: 'var(--color-danger)' }}>{staleWos.length}</span>
                  <span className="t-small truncate" style={{ color: 'var(--color-danger)', fontWeight: 600 }}>WO {WO_STALE_DAYS}d+ no update</span>
                </li>
              )}
              {workload.managers.map(chip)}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
