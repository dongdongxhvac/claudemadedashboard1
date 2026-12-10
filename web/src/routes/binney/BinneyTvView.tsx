// /binney/tv — Binney St wall screen, "Binney Performance & Status".
//
// UPark's wall format (dark board, vw type, kiosk-grade fetches — the styles
// and kiosk plumbing come from routes/tv/TvView.tsx) with the layout Don
// sketched 2026-12-08:
//   ┌── Binney Performance & Status · On-call · Next · weather · clock ──┐
//   ├───────────────┬────────────────────────────────────┬───────────────┤
//   │ WORKLOAD      │ ROUNDS                             │ CLUSTERS      │
//   │  (UPark tile) │  this week's A/B grid, today lit   │  engineers    │
//   ├───────────────┼────────────────────────────────────┼───────────────┤
//   │ PMS CLOSED ·  │ PTO (next 7 days) · ON-CALL        │ BMS HEARTBEATS│
//   │ LABOR         │                                    │ LOTO          │
//   └───────────────┴────────────────────────────────────┴───────────────┘
// Rounds / PTO in the middle, clusters and the placeholders on the right —
// the order the sketch drew. (Its swap arrow was first read as "swap them";
// the user swapped them back on 2026-12-10.) BTV_COLUMNS is the one line.
//
// Data: Cove snapshots scoped to Binney (useBinneySnapshots), the rounds
// rotation + on-call list (site_reference), weekend plans, Binney PTO.
// BMS heartbeats (user 2026-12-10) are the daily "Heartbeat Report" email
// Power Automate sends — one row per report in bms_heartbeat_reports (0173),
// rules in lib/bmsHeartbeatReport.ts, shared with the manager page's panel.
// Binney has no Plantlog poller and no equipment in the KB yet, so the LOTO
// tile says so instead of showing an all-clear.
import { Fragment, useMemo } from 'react';
import { TvStyles, Tv2Styles, TvLayoutBadge, TvKioskProvider, TvKioskChrome } from '../tv/TvView';
import { useMinuteTick } from '../../hooks/useTvLayout';
import { useWeather, weatherDescription } from '../../hooks/useWeather';
import { useActiveFocusItems } from '../../hooks/useFocusBoard';
import { woDaysSinceUpdate, WO_STALE_DAYS } from '../../hooks/useCurrentSnapshots';
import { isClosed, addDays, localISODate } from '../../lib/dashboard';
import {
  WORKLOAD_AHEAD_DAYS, LOW_HOURS_PER_DAY, CREW_WINDOW_DAYS, UNASSIGNED, BINNEY_HOLIDAY_ISOS as HOLIDAY_ISOS,
  crewWorksOn, binneyWorkload, binneyCrewRows, isLowHours,
} from '../../lib/binneyWorkload';
import {
  type Cluster, type Crew, type DayKey, type GroupCode, type RoundsRotation, type BinneyOncall,
  DAY_KEYS, DAY_LABELS, weekLetterFor, sundayOf, dayKeyOf, splitNames, shortNameIn, traineesFor, uniqueShortName,
  oncallAround, oncallOn, oncallWeekView, isoAddDays, type OncallSlotView,
} from '../../lib/binneyRounds';
import { heartbeatBoard, fmtReportWhen, missingLabel, type HeartbeatReport } from '../../lib/bmsHeartbeatReport';
import { useBinneyHeartbeatReports } from './hooks/useBinneyHeartbeat';
import { useBinneySiteId } from './hooks/useBinneySiteId';
import { useBinneyClusterIndex, type ClusterIndex, type ClusterPerson } from './hooks/useBinneyClusterIndex';
import { useBinneyPmRows, useBinneyWoRows, useBinneyLaborDaily, useBinneyPmCloses, useBinneySnapshotAges } from './hooks/useBinneySnapshots';
import { useSiteReference, useWeekendPlans, useBinneyDedicated, type BinneyDedicated } from './hooks/useBinneyOps';
import { usePtoRequests, isPartialDay, partialDayLabel, type PtoRequest } from './hooks/useBinneyPto';

/** Column order, left to right (see the header comment). */
const BTV_COLUMNS: ('work' | 'status' | 'rounds')[] = ['work', 'rounds', 'status'];
const BTV_WIDTHS: Record<'work' | 'status' | 'rounds', string> = { work: '28fr', status: '24fr', rounds: '48fr' };

const COVERAGE_DAYS = 7;
const ONCALL_ROWS = 11;  // weeks listed under the "on call now" card

function formatAge(now: Date, ts: string | null | undefined): string {
  if (!ts) return '—';
  const ms = now.getTime() - new Date(ts).getTime();
  if (ms < 0) return 'fresh';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'fresh';
  if (h < 24) return `${h}h old`;
  return `${Math.floor(h / 24)}d old`;
}

export default function BinneyTvView() {
  return (
    <TvKioskProvider>
      <BinneyTvInner />
    </TvKioskProvider>
  );
}

function BinneyTvInner() {
  const now = useMinuteTick();
  const idx = useBinneyClusterIndex();
  const pmQ = useBinneyPmRows();
  const woQ = useBinneyWoRows();
  const laborQ = useBinneyLaborDaily(CREW_WINDOW_DAYS + 2);
  const closesQ = useBinneyPmCloses(CREW_WINDOW_DAYS + 2);
  const agesQ = useBinneySnapshotAges();
  const ptoQ = usePtoRequests();
  const rotQ = useSiteReference<RoundsRotation>('rounds_rotation');
  const ocQ = useSiteReference<BinneyOncall>('oncall');
  const plansQ = useWeekendPlans();
  const dedicatedQ = useBinneyDedicated();
  const weatherQ = useWeather();
  const focusQ = useActiveFocusItems();
  const siteQ = useBinneySiteId();
  const hbQ = useBinneyHeartbeatReports();

  const engineers = useMemo(
    () => idx.people.filter((p) => p.role === 'engineer' && !p.is_manager),
    [idx.people],
  );
  const pto = useMemo(() => ptoQ.data ?? [], [ptoQ.data]);
  // Binney's announcements (and site-less ones) only.
  const focusItems = useMemo(
    () => (focusQ.data ?? []).filter((it) => it.site_id === null || (!!siteQ.data && it.site_id === siteQ.data)),
    [focusQ.data, siteQ.data],
  );
  const oncall = ocQ.data?.value ?? null;
  const rot = rotQ.data?.value ?? null;

  const columns: Record<'work' | 'status' | 'rounds', React.ReactNode> = {
    work: (
      <div className="tv2-col" key="work">
        <WorkloadTile pmRows={pmQ.data ?? []} woRows={woQ.data ?? []} people={idx.people} pmAge={formatAge(now, agesQ.data?.pm12)} now={now} />
        <CrewTile closes={closesQ.data ?? []} labor={laborQ.data ?? []} pto={pto} engineers={engineers} laborAge={formatAge(now, agesQ.data?.labor)} now={now} />
      </div>
    ),
    status: (
      <div className="tv2-col" key="status">
        <ClustersTile dedicated={dedicatedQ.data ?? []} pto={pto} idx={idx} now={now} loading={idx.loading} />
        <HeartbeatTile reports={hbQ.data ?? []} now={now} loading={hbQ.isLoading} />
        <PlaceholderTile title="LOTO" line="Placeholder · no Binney St equipment in the building KB yet" />
      </div>
    ),
    rounds: (
      <div className="tv2-col" key="rounds">
        <ClusterRoundsTile rot={rot} idx={idx} plans={plansQ.data ?? []} pto={pto} now={now} loading={rotQ.isLoading} />
        <PtoOncallTile engineers={engineers} pto={pto} oncall={oncall} idx={idx} now={now} />
      </div>
    ),
  };

  return (
    <div className="tv-root">
      <TvStyles />
      <Tv2Styles />
      <BinneyTvStyles />
      <TvKioskChrome />
      <BinneyHeader now={now} oncall={oncall} idx={idx} weather={weatherQ.data ?? null} focusItems={focusItems} />
      <main className="tv2-grid btv-grid" style={{ gridTemplateColumns: BTV_COLUMNS.map((c) => BTV_WIDTHS[c]).join(' ') }}>
        {BTV_COLUMNS.map((c) => columns[c])}
      </main>
    </div>
  );
}

// ── Header ────────────────────────────────────────────────────────────────

/** "★ Gary L." — a name off the on-call list resolved to the roster, leads starred. */
function OcName({ name, idx, plain }: { name: string; idx: ClusterIndex; plain?: boolean }) {
  const p = idx.resolve(name);
  const roster = idx.people.map((x) => x.full_name);
  return (
    <span className="btv-oc-name">
      {p?.is_lead && !plain && <span className="btv-star">★</span>}
      {shortNameIn(p?.full_name ?? name, roster)}
    </span>
  );
}

/** "★ Gary L. · Tommy M." for the header. */
function OcNames({ names, idx }: { names: string[]; idx: ClusterIndex }) {
  if (names.length === 0) return <>—</>;
  return (
    <>
      {names.map((n, i) => (
        <Fragment key={i}>
          {i > 0 && <span style={{ margin: '0 0.3vw', opacity: 0.6 }}>·</span>}
          <OcName name={n} idx={idx} />
        </Fragment>
      ))}
    </>
  );
}

function BinneyHeader({ now, oncall, idx, weather, focusItems }: {
  now: Date;
  oncall: BinneyOncall | null;
  idx: ClusterIndex;
  weather: ReturnType<typeof useWeather>['data'];
  focusItems: NonNullable<ReturnType<typeof useActiveFocusItems>['data']>;
}) {
  const dateStr = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timeStr = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
  // Who is actually on call today (swaps and covers applied), and who holds next week.
  const todayIso = localISODate(now);
  const { next } = oncallAround(oncall, todayIso);
  const onNow = oncallOn(oncall, todayIso);
  const current = onNow.week;
  const nextNames = next ? oncallWeekView(oncall, next).map((x) => x.holder) : [];
  const wx = weather ? weatherDescription(weather.weathercode, weather.is_day) : null;
  const isHot = weather?.high != null && weather.high >= 90;
  const announcements = focusItems.slice(0, 2);
  const annColor: Record<string, string> = { info: '#0ea5e9', warn: '#f59e0b', urgent: '#dc2626', critical: '#7f1d1d' };
  return (
    <header className="tv-header">
      <div className="tv-h-left">
        <div className="tv-h-title">Binney Performance &amp; Status</div>
        <TvLayoutBadge layout="btv" />
        <div className="tv-h-oncall">
          {/* No underlined "—" placeholders: before the list's first week the
              header says when on-call starts; with no list at all it says so. */}
          {current ? (
            <div className="tv-h-oncall-block">
              <span className="tv-h-oncall-label">On-call</span>
              <span className="tv-h-oncall-name tv-h-oncall-current"><OcNames names={onNow.people.map((x) => x.name)} idx={idx} /></span>
            </div>
          ) : !next && (
            <div className="tv-h-oncall-block tv-h-oncall-next">
              <span className="tv-h-oncall-label">On-call</span>
              <span className="tv-h-oncall-name" style={{ fontStyle: 'italic', fontWeight: 400 }}>not on the list</span>
            </div>
          )}
          {next && (
            <div className="tv-h-oncall-block tv-h-oncall-next">
              <span className="tv-h-oncall-label">
                {current ? 'Next' : `On-call from ${new Date(next.start + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' })}`}
              </span>
              <span className="tv-h-oncall-name"><OcNames names={nextNames} idx={idx} /></span>
            </div>
          )}
        </div>
      </div>
      <div className="tv-h-center">
        {announcements.length > 0 && (
          <ul className="tv-h-announcements">
            {announcements.map((a) => (
              <li key={a.id}>
                <span className="tv-h-ann-dot" style={{ background: annColor[a.level] ?? '#94a3b8' }} />
                {a.title && <strong>{a.title}: </strong>}
                <span className="tv-h-ann-body">{a.body}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="tv-h-right-cluster">
        {weather && wx && (
          <div className={`tv-h-weather ${isHot ? 'tv-h-weather-hot' : ''}`}>
            <span className="tv-h-wx-icon">{isHot ? '🔥' : wx.icon}</span>
            <span className="tv-h-wx-range">
              {weather.high != null && (
                <>
                  <span className={`tv-h-wx-high ${isHot ? 'tv-h-wx-hot' : ''}`}>{Math.round(weather.high)}°</span>
                  <span className="tv-h-wx-slash">/</span>
                </>
              )}
              <span className="tv-h-wx-now">{Math.round(weather.temperature)}°</span>
              {weather.low != null && (
                <>
                  <span className="tv-h-wx-slash">/</span>
                  <span className="tv-h-wx-low">{Math.round(weather.low)}°</span>
                </>
              )}
            </span>
            <span className="tv-h-wx-label">{wx.label}</span>
          </div>
        )}
        <div className="tv-h-datetime">{dateStr}, {timeStr}</div>
      </div>
    </header>
  );
}

// ── Workload (UPark's tile, Binney data) ──────────────────────────────────

function WorkloadTile({ pmRows, woRows, people, pmAge, now }: {
  pmRows: NonNullable<ReturnType<typeof useBinneyPmRows>['data']>;
  woRows: NonNullable<ReturnType<typeof useBinneyWoRows>['data']>;
  people: ClusterPerson[];
  pmAge: string;
  now: Date;
}) {
  // The rules (window, name matching, order, managers apart) are shared
  // with the manager page: lib/binneyWorkload.ts.
  const data = useMemo(() => binneyWorkload(pmRows, people, now), [pmRows, people, now]);

  const roster = people.map((p) => p.full_name);
  const staleWos = useMemo(() => woRows
    .filter((w) => w.is_open !== false && !isClosed(w.status))
    .map((w) => ({ id: w.wo_id ?? '—', days: woDaysSinceUpdate(w, now) }))
    .filter((w): w is { id: string; days: number } => w.days !== null && w.days >= WO_STALE_DAYS)
    .sort((a, b) => b.days - a.days), [woRows, now]);
  // A 3-digit count leaves less room for the name: those chips are set
  // tighter, and "Unassigned" (the user's word, 2026-12-10 — not "No one")
  // in smaller type, so nothing is clipped.
  const chip = (c: { name: string; count: number; overdue: number }) => (
    <li key={c.name} className={c.count >= 100 ? 'btv-wl-tight' : undefined}>
      <span className="tv-today-count">{c.count}</span>
      {c.name === UNASSIGNED
        ? <span className="tv-today-name btv-wl-none">Unassigned</span>
        : <span className="tv-today-name">{shortNameIn(c.name, roster)}</span>}
      {c.overdue > 0 && <span className="tv-today-over btv-wl-late" title="overdue">{c.overdue}</span>}
    </li>
  );

  return (
    <section className="tv-panel btv-work" style={{ borderTopColor: '#f59e0b' }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">Workload</h2>
        <div className="tv-panel-meta">PM <b>{pmAge}</b></div>
      </div>
      <div className="tv-panel-body tv-wp-body">
        <div className="tv-wp-workload">
          <div className="tv-workload-top">
            {/* The two numbers the user asked for (2026-12-09): open PMs due
                today through 30 days out, then open PMs past their due date
                (that order: user 2026-12-10). */}
            <div className="btv-wl-stats">
              <div className="btv-wl-stat">
                <b>{data.due}</b><span>PMs due in {WORKLOAD_AHEAD_DAYS} days</span>
              </div>
              <div className={`btv-wl-stat${data.overdue > 0 ? ' btv-wl-over' : ''}`}>
                <b>{data.overdue}</b><span>PMs overdue</span>
              </div>
            </div>
            <div className="tv-workload-section-label">By engineer · overdue + next {WORKLOAD_AHEAD_DAYS} days · <span className="btv-wl-late">overdue</span></div>
            {data.cards.length === 0 ? (
              <p className="tv-muted" style={{ fontSize: '1.0vw' }}>Nothing on the board.</p>
            ) : (
              <ul className="tv-today-list">{data.cards.map(chip)}</ul>
            )}
          </div>
        </div>
        {(staleWos.length > 0 || data.managers.length > 0) && (
          <ul className="tv-today-list btv-wl-foot">
            {/* Count first, as a chip: the old "WO 7d+ no update: 11" text was
                cut off at the cell edge and read as "1" (user 2026-12-10). */}
            {staleWos.length > 0 ? (
              <li className="btv-wl-wo" title="Open WOs with no Cove update in 7+ days">
                <span className="tv-today-count">{staleWos.length}</span>
                <span className="btv-wl-wolabel">WO {WO_STALE_DAYS}d+ no update</span>
              </li>
            ) : <li className="btv-wl-blank" />}
            {data.managers.map(chip)}
          </ul>
        )}
      </div>
    </section>
  );
}

// ── PMs closed · labor ────────────────────────────────────────────────────

function CrewTile({ closes, labor, pto, engineers, laborAge, now }: {
  closes: NonNullable<ReturnType<typeof useBinneyPmCloses>['data']>;
  labor: NonNullable<ReturnType<typeof useBinneyLaborDaily>['data']>;
  pto: PtoRequest[];
  engineers: ClusterPerson[];
  laborAge: string;
  now: Date;
}) {
  // Shared with the manager page: lib/binneyWorkload.ts.
  const rows = useMemo(() => binneyCrewRows(closes, labor, pto, engineers, now), [closes, labor, pto, engineers, now]);

  const half = Math.ceil(rows.length / 2);
  const cols = [rows.slice(0, half), rows.slice(half)];
  const roster = engineers.map((e) => e.full_name);
  return (
    <section className="tv-panel tv2-crew-panel btv-crew" style={{ borderTopColor: '#f59e0b' }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">PMs closed · labor</h2>
        <div className="tv-panel-meta">last {CREW_WINDOW_DAYS} days · labor <b>{laborAge}</b></div>
      </div>
      <div className="tv-panel-body tv-wp-body">
        <div className="tv-wp-crew">
          <div className="tv-crew-legend">hrs/days · days = crew schedule through yesterday · holidays + PTO excluded · <span className="btv-low">red = under {LOW_HOURS_PER_DAY} h a day</span></div>
          {rows.length === 0 ? (
            <p className="tv-muted" style={{ fontSize: '1.0vw' }}>No data.</p>
          ) : (
            <div className="tv-crew-2col">
              {cols.map((col, i) => (
                <div className="tv-crew-col" key={i}>
                  <span />
                  <span className="tv-crew-colhead">Hrs/d</span>
                  <span className="tv-crew-colhead">PMs</span>
                  <div className="tv-crew-sep" aria-hidden="true" />
                  {col.map((c) => {
                    const low = isLowHours(c) ? ' btv-low' : '';
                    return (
                      <Fragment key={c.name}>
                        <span className={`tv-crew-name${low}`}>{shortNameIn(c.name, roster)}</span>
                        <span className={`tv-crew-num${low}`}>
                          {Math.round(c.hours)}
                          <span className={`tv-crew-days ${c.days >= c.fullDays ? 'full' : 'short'}`}>/{c.days}</span>
                        </span>
                        <span className="tv-crew-num">{c.pms}</span>
                      </Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ── Tiles with no Binney feed yet ─────────────────────────────────────────

/** A feed Binney St does not have yet: title and one line, content-sized
 *  (user 2026-12-09: heartbeat as a placeholder, LOTO smaller for now;
 *  2026-12-10: Clusters and the heartbeat placeholder both small — the
 *  column's three tiles stack at the top and the rest of it stays empty). */
function PlaceholderTile({ title, line }: { title: string; line: string }) {
  return (
    <section className="tv-panel tv2-fit btv-ph" style={{ borderTopColor: '#475569' }}>
      <h2 className="tv-panel-title">{title}</h2>
      <p>{line}</p>
    </section>
  );
}

// ── BMS heartbeats: the daily report email, as a board (user 2026-12-10) ──

/** The latest "Daily Heartbeat Report", wall version (user 2026-12-10: "only
 *  show when buildings are not receiving heart beat. flash red, title with
 *  last time to check"): the title row carries the time of the last check,
 *  the body lists ONLY the buildings whose heartbeat is missing, each a red
 *  flashing row with the report it went missing in. Nothing missing = one
 *  quiet line with a small dot, green only when the report is today's. The
 *  check's day is said in words in the title row ("today 2:34 PM" /
 *  "yesterday 2:34 PM", yellow when not today), and a report past its
 *  tolerance is called out in amber with the day it is from — yesterday's
 *  check is not today's all-clear. The full list of buildings is on the manager page
 *  (BinneyHeartbeatPanel). */
function HeartbeatTile({ reports, now, loading }: { reports: HeartbeatReport[]; now: Date; loading: boolean }) {
  const board = useMemo(() => heartbeatBoard(reports, now), [reports, now]);
  if (!board.report) {
    return <PlaceholderTile title="BMS heartbeats" line={loading ? 'Loading…' : 'Waiting for the first Daily Heartbeat Report email'} />;
  }
  const missing = board.rows.filter((r) => !r.ok);
  // 'prev' = all online, but in yesterday's report: no green until today's is in.
  const tone = missing.length > 0 ? 'bad' : board.stale ? 'old' : board.fromToday ? 'ok' : 'prev';
  const when = fmtReportWhen(board.report.report_at_utc, now);
  const border = { ok: '#34d399', prev: '#64748b', bad: '#ef4444', old: '#fbbf24' }[tone];
  return (
    <section className={`tv-panel tv2-fit btv-hb btv-hb-${tone}`} style={{ borderTopColor: border }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">BMS heartbeats</h2>
        {/* The day of the check is the loudest thing in the row, yellow when
            it is not today's (user 2026-12-10: "green is too green so the
            date might be overlooked"). */}
        <div className="tv-panel-meta"><b className={board.fromToday ? undefined : 'btv-hb-notoday'}>{when}</b></div>
      </div>
      <div className="tv-panel-body">
        {board.stale && (
          <p className="btv-hb-stale">No new report · status is from {when}</p>
        )}
        {missing.length === 0 ? (
          <p className="btv-hb-allok"><span className="btv-hb-dot" />All {board.total} buildings online</p>
        ) : (
          <>
            <p className="btv-hb-count">{missing.length} of {board.total} not receiving heartbeat</p>
            <ul className="btv-hb-list">
              {missing.map((r) => (
                <li key={r.property}>
                  <span className="btv-hb-name">{r.property}</span>
                  <span className="btv-hb-since">{missingLabel(r, board)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

// ── Clusters: engineers and floaters (user 2026-12-09) ────────────────────

const CREW_TAG: Record<'sunday' | 'saturday' | 'none', string> = { sunday: 'Sun–Wed', saturday: 'Wed–Sat', none: 'Mon–Fri' };
/** "Assembly Innovation Park" → "AIP" for the small dedicated-building tag. */
function buildingTag(code: string): string {
  const words = code.trim().split(/\s+/);
  return words.length >= 3 && words.every((w) => /^[A-Za-z]/.test(w)) ? words.map((w) => w[0].toUpperCase()).join('') : code;
}

/** East | West side by side, each column one cluster: the manager, the
 *  engineers who are not floaters (round and BMS together), then the
 *  floaters. No building list (user 2026-12-09 removed it after three
 *  layouts). The tag on the right is the crew, a dedicated building, or the
 *  hours of a partial-day PTO. Three states per engineer (user 2026-12-10):
 *  in today — on their crew's schedule, not a company holiday, not on
 *  full-day PTO — is highlighted; approved full-day PTO today is grayed out
 *  and tagged PTO; off shift today is plain. People with no cluster are not
 *  listed. */
function ClustersTile({ dedicated, pto, idx, now, loading }: {
  dedicated: BinneyDedicated[];
  pto: PtoRequest[];
  idx: ClusterIndex;
  now: Date;
  loading: boolean;
}) {
  const engineers = idx.people.filter((p) => p.role === 'engineer' && !p.is_manager && p.cluster);
  const dedicatedOf = new Map(dedicated.map((d) => [d.user_id, d.building_code]));
  const todayIso = localISODate(now);
  // Today's approved PTO per person; a full day wins over a partial one.
  const offToday = new Map<string, PtoRequest>();
  for (const r of pto) {
    if (r.status !== 'approved' || r.starts_on > todayIso || r.ends_on < todayIso) continue;
    const had = offToday.get(r.user_id);
    if (!had || (isPartialDay(had) && !isPartialDay(r))) offToday.set(r.user_id, r);
  }
  const byName = (x: ClusterPerson, y: ClusterPerson) => x.full_name.localeCompare(y.full_name);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const holiday = HOLIDAY_ISOS.has(todayIso);
  return (
    <section className="tv-panel tv2-fit btv-cl" style={{ borderTopColor: '#a78bfa' }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">Clusters</h2>
        <div className="tv-panel-meta"><span className="btv-star">★</span>lead · <span className="btv-cl-inkey">in today</span> · <span className="btv-cl-key">gray</span> PTO</div>
      </div>
      {engineers.length === 0 ? (
        <div className="tv-panel-body btv-empty"><p>{loading ? 'Loading…' : 'No engineers are assigned to a cluster yet.'}</p></div>
      ) : (
        <div className="tv-panel-body btv-cl-body">
          {CLUSTERS.map((c) => {
            const people = engineers.filter((p) => p.cluster === c);
            const lists = [
              { label: 'Engineers', list: people.filter((p) => p.cluster_role !== 'floater').sort(byName) },
              { label: 'Floaters', list: people.filter((p) => p.cluster_role === 'floater').sort(byName) },
            ];
            return (
              <div key={c} className={`btv-cl-col btv-cl-${c}`}>
                <div className="btv-cl-head">
                  <span>{c === 'east' ? 'East' : 'West'}</span>
                  <span className="btv-cl-mgr">{idx.managers[c][0]?.full_name ?? ''}</span>
                </div>
                {lists.map(({ label, list }) => list.length === 0 ? null : (
                  <div key={label} className="btv-cl-block">
                    <div className="btv-cl-row btv-cl-label">{label}<span>{list.length}</span></div>
                    {list.map((p) => {
                      const off = offToday.get(p.user_id) ?? null;
                      const partial = off ? partialDayLabel(off) : null;
                      const tag = partial ?? (dedicatedOf.has(p.user_id) ? buildingTag(dedicatedOf.get(p.user_id)!) : CREW_TAG[p.crew ?? 'none']);
                      const fullOff = !!off && !partial;
                      const inToday = !fullOff && !holiday && crewWorksOn(p.crew, today);
                      return (
                        <div key={p.user_id} className={`btv-cl-row btv-cl-person${fullOff ? ' btv-cl-off' : inToday ? ' btv-cl-in' : ''}`}>
                          <span className="btv-cl-name">{p.is_lead && <span className="btv-star">★</span>}{p.full_name}</span>
                          <span className={`btv-cl-tag${partial ? ' btv-cl-part' : ''}`}>{off && !partial ? 'PTO' : tag}</span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── Rounds (titled "Cluster rounds" until the user shortened it, 2026-12-10) ──

const CLUSTERS: Cluster[] = ['east', 'west'];

function ClusterRoundsTile({ rot, idx, plans, pto, now, loading }: {
  rot: RoundsRotation | null;
  idx: ClusterIndex;
  plans: NonNullable<ReturnType<typeof useWeekendPlans>['data']>;
  pto: PtoRequest[];
  now: Date;
  loading: boolean;
}) {
  const engineerNames = useMemo(() => idx.people.filter((p) => p.role === 'engineer').map((p) => p.full_name), [idx.people]);
  // Approved full-day PTO dates per person: a name on the grid is grayed out
  // on the days its engineer is off (user 2026-12-10; gray only, no strike).
  const offDays = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const r of pto) {
      if (r.status !== 'approved' || isPartialDay(r)) continue;
      const set = m.get(r.user_id) ?? new Set<string>();
      for (const d = new Date(r.starts_on + 'T00:00:00'); localISODate(d) <= r.ends_on; d.setDate(d.getDate() + 1)) set.add(localISODate(d));
      m.set(r.user_id, set);
    }
    return m;
  }, [pto]);
  if (!rot) {
    return (
      <section className="tv-panel tv2-fit" style={{ borderTopColor: '#38bdf8' }}>
        <div className="tv-panel-titlerow"><h2 className="tv-panel-title">Rounds</h2></div>
        <div className="tv-panel-body btv-empty"><p>{loading ? 'Loading…' : 'No rounds rotation saved yet.'}</p></div>
      </section>
    );
  }
  const week = weekLetterFor(now, rot);
  const sun = sundayOf(now);
  const todayKey = dayKeyOf(now);
  const groups = CLUSTERS.flatMap((c) => rot.groups.filter((g) => g.cluster === c));
  const trainees = traineesFor(rot, week);
  const label = (token: string, crew?: Crew) => {
    const p = idx.resolve(token, crew);
    return p ? uniqueShortName(p.full_name, engineerNames) : token;
  };
  /** One name in a day's cell, grayed out when that engineer is on PTO that day. */
  const who = (token: string, d: DayKey, crew?: Crew, cls?: string) => {
    const p = idx.resolve(token, crew);
    const off = !!p && !!offDays.get(p.user_id)?.has(localISODate(addDays(sun, DAY_KEYS.indexOf(d))));
    return <span className={[cls, off ? 'btv-rr-off' : ''].filter(Boolean).join(' ') || undefined}>{label(token, crew)}</span>;
  };
  const list = (toks: string[], d: DayKey, crew?: Crew) =>
    toks.map((t, i) => <Fragment key={i}>{i > 0 && ' / '}{who(t, d, crew)}</Fragment>);
  // Weekend rows come from the managers' weekend plan when one is saved for
  // that day: this week's Sunday belongs to the plan that started the
  // Saturday before; this week's Saturday starts its own plan.
  const planBySat = new Map(plans.map((p) => [p.weekend_start, p]));
  const sunPlan = planBySat.get(localISODate(addDays(sun, -1)));
  const satPlan = planBySat.get(localISODate(addDays(sun, 6)));
  const weekendCell = (d: DayKey, g: GroupCode): string | null => {
    const raw = d === 'sun' ? sunPlan?.rounds?.sunday?.[g] : d === 'sat' ? satPlan?.rounds?.saturday?.[g] : null;
    return raw && raw.trim() ? raw : null;
  };

  const cell = (d: DayKey, g: GroupCode) => {
    if (d === 'sun' || d === 'sat') {
      const raw = weekendCell(d, g);
      if (!raw) return <span className="btv-rr-floater">Floater</span>;
      return <span>{list(splitNames(raw), d, d === 'sun' ? 'sunday' : 'saturday')}</span>;
    }
    const raw = rot.weeks?.[week]?.[d]?.[g] ?? '';
    const toks = splitNames(raw);
    if (toks.length === 0) return <span className="btv-rr-floater">—</span>;
    if (d === 'wed' && toks.length > 1) {
      const ruleCrew = rot.wednesday_rule[week];
      // Both crews are in on Wednesday: the one that walks the round this
      // week on top (underlined), the other crew's engineer small below.
      const marked = toks.map((t) => ({ t, walks: idx.resolve(t)?.crew === ruleCrew }));
      const ordered = [...marked.filter((m) => m.walks), ...marked.filter((m) => !m.walks)];
      return (
        <span className="btv-rr-wed">
          {ordered.map((m, i) => <Fragment key={i}>{who(m.t, d, undefined, m.walks ? 'btv-rr-walks' : 'btv-rr-other')}</Fragment>)}
        </span>
      );
    }
    return <span>{list(toks, d)}</span>;
  };

  return (
    <section className="tv-panel tv2-fit" style={{ borderTopColor: '#38bdf8' }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">Rounds</h2>
        <div className="tv-panel-meta">
          <span className="btv-week">Week {week}</span>
          <span style={{ margin: '0 0.4vw', color: '#475569' }}>·</span>
          Wed round: <b>{rot.wednesday_rule[week] === 'saturday' ? 'Wed–Sat' : 'Sun–Wed'} crew</b>
        </div>
      </div>
      <div className="tv-panel-body">
        <table className="btv-rr">
          <thead>
            <tr>
              <th />
              {groups.map((g) => <th key={g.code} className={`btv-rr-${g.cluster}`}>{g.code.replace(/BMS$/, ' BMS')}</th>)}
            </tr>
          </thead>
          <tbody>
            {DAY_KEYS.map((d) => (
              <tr key={d} className={d === todayKey ? 'btv-rr-today' : undefined}>
                <th>{DAY_LABELS[d].slice(0, 3)}{d === todayKey ? ' ◀' : ''}</th>
                {groups.map((g) => <td key={g.code}>{cell(d, g.code)}</td>)}
              </tr>
            ))}
            {Object.keys(trainees).length > 0 && (
              <tr className="btv-rr-shadow">
                <th>shadow</th>
                {groups.map((g) => <td key={g.code}>{trainees[g.code] ? label(trainees[g.code]!) : ''}</td>)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── PTO · on-call ─────────────────────────────────────────────────────────

function PtoOncallTile({ engineers, pto, oncall, idx, now }: {
  engineers: ClusterPerson[];
  pto: PtoRequest[];
  oncall: BinneyOncall | null;
  idx: ClusterIndex;
  now: Date;
}) {
  const roster = idx.people.map((p) => p.full_name);
  // Next 7 days, every day (the two 4×10 crews cover the whole week). "In"
  // is counted against the people SCHEDULED that day, not the whole roster.
  const days = useMemo(() => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Array.from({ length: COVERAGE_DAYS }, (_, i) => {
      const d = addDays(today, i);
      const iso = localISODate(d);
      const scheduled = engineers.filter((e) => crewWorksOn(e.crew, d));
      const ids = new Set(scheduled.map((e) => e.user_id));
      const outRows = pto.filter((r) => r.status === 'approved' && r.starts_on <= iso && r.ends_on >= iso && ids.has(r.user_id));
      const partial = outRows.filter(isPartialDay).length;
      const full = outRows.length - partial;
      return {
        iso,
        label: i === 0 ? 'today' : i === 1 ? 'tmrw' : d.toLocaleDateString(undefined, { weekday: 'short' }).toLowerCase(),
        monthDay: d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }),
        holiday: HOLIDAY_ISOS.has(iso),
        outRows, partial, full,
        total: scheduled.length,
        inCount: Math.max(0, scheduled.length - full),
      };
    });
  }, [engineers, pto, now]);

  const todayIso = localISODate(now);
  const { current, upcoming } = oncallAround(oncall, todayIso);
  const later = upcoming.filter((w) => w !== current).slice(0, ONCALL_ROWS);
  const md = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
  const wd = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' });
  // One name on the list for a week. The list is never rewritten: a swapped
  // or covered name stays, crossed out, under whoever has it now; a day
  // cover is a small line with its days. `live` = this week, so the big name
  // is whoever is on call TODAY.
  const slotCell = (week: { start: string; end: string }, slot: OncallSlotView, live: boolean) => {
    const days = slot.dayChanges.filter((c) => c.ends_on >= todayIso);
    const today = live ? days.find((c) => c.starts_on <= todayIso && todayIso <= c.ends_on) ?? null : null;
    const span = (a: string, b: string) => {
      const from = a < week.start ? week.start : a;
      const to = b >= week.end ? isoAddDays(week.end, -1) : b;
      return from === to ? wd(from) : `${wd(from)}–${wd(to)}`;
    };
    return (
      <div className="btv-oc-slot">
        <OcName name={today?.cover ?? slot.holder} idx={idx} />
        {slot.weekChange && (
          <span className="btv-oc-sub"><s><OcName name={slot.original} idx={idx} plain /></s> {slot.weekChange.swap_id ? 'swap' : 'cover'}</span>
        )}
        {days.map((c) => (
          <span key={c.id} className="btv-oc-sub">
            {span(c.starts_on, c.ends_on)}{' '}
            {c === today ? <>for <s><OcName name={slot.holder} idx={idx} plain /></s></> : <b><OcName name={c.cover} idx={idx} plain /></b>}
          </span>
        ))}
      </div>
    );
  };

  return (
    <section className="tv-panel" style={{ borderTopColor: '#fbbf24' }}>
      <div className="tv-panel-titlerow">
        <h2 className="tv-panel-title">PTO · on-call</h2>
        <div className="tv-panel-meta">
          <span style={{ color: '#f8fafc', fontWeight: 700 }}>{days[0]?.inCount ?? 0}</span>
          <span style={{ color: '#475569' }}>/{days[0]?.total ?? 0}</span> in today
        </div>
      </div>
      <div className="tv-panel-body btv-po">
        <div className="btv-po-col">
          <div className="tv-workload-section-label">Coverage · next {COVERAGE_DAYS} days</div>
          <div className="tv-cov-days">
            {days.map((d) => (
              <div key={d.iso} className="tv-cov-day">
                <div className="tv-cov-day-head">
                  <span className="tv-cov-day-label">{d.label}</span>
                  <span className="tv-cov-day-date">{d.monthDay}</span>
                  {d.holiday && <span className="btv-hol">holiday</span>}
                  <span className="tv-cov-day-count">
                    <span style={{ color: '#f8fafc', fontWeight: 700 }}>{d.inCount}</span>
                    <span style={{ color: '#475569' }}>/{d.total}</span>
                    <span className="tv-cov-day-in"> in</span>
                    {d.full > 0 && (
                      <>
                        <span style={{ color: '#475569', margin: '0 0.25vw' }}>·</span>
                        <span style={{ color: '#fca5a5', fontWeight: 700 }}>{d.full}</span>
                        <span className="tv-cov-day-out"> out</span>
                      </>
                    )}
                    {d.partial > 0 && (
                      <>
                        <span style={{ color: '#475569', margin: '0 0.25vw' }}>·</span>
                        <span style={{ color: '#fbbf24', fontWeight: 700 }}>{d.partial}</span>
                        <span className="tv-cov-day-out"> partial</span>
                      </>
                    )}
                  </span>
                </div>
                {d.outRows.length > 0 && (
                  <div className="tv-cov-day-chips">
                    {d.outRows.map((r) => {
                      const partial = isPartialDay(r);
                      const lbl = partialDayLabel(r);
                      const typeText = r.type === 'sick' ? 'sick' : r.type === 'vacation' ? 'vac' : r.type;
                      return (
                        <span key={r.id} className={`tv-pto-out-chip tv-pto-out-${r.type}${partial ? ' tv-pto-out-partial' : ''}`}>
                          {shortNameIn(r.user_full_name, roster)}
                          <span className="tv-pto-out-type">{typeText}{lbl ? ` ${lbl}` : ''}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="btv-po-col btv-oc">
          <div className="tv-workload-section-label btv-oc-head">
            <span>On-call · changes Wednesday</span>
            <span className="btv-oc-key"><span className="btv-star">★</span> lead</span>
          </div>
          {!current && later.length === 0 ? (
            <p className="btv-oc-none">No on-call weeks on the list.</p>
          ) : (
            <>
              {current && (
                <div className="btv-oc-row btv-oc-now">
                  <span className="btv-oc-dates"><span className="btv-oc-tag">now</span>{md(current.start)}–{md(current.end)}</span>
                  {oncallWeekView(oncall, current).map((slot, i) => <Fragment key={i}>{slotCell(current, slot, true)}</Fragment>)}
                </div>
              )}
              <div className="btv-oc-list">
                {later.map((w) => (
                  <div key={w.start} className="btv-oc-row">
                    <span className="btv-oc-dates">{md(w.start)}–{md(w.end)}</span>
                    {oncallWeekView(oncall, w).map((slot, i) => <Fragment key={i}>{slotCell(w, slot, false)}</Fragment>)}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// ── Styles (Binney-only; TvStyles + Tv2Styles carry the rest) ─────────────

function BinneyTvStyles() {
  return (
    <style>{`
      .btv-grid { gap: 0.6vw; }
      /* Crew table lists every engineer (23): tighter rows than UPark's top-10. */
      .btv-crew .tv-crew-name, .btv-crew .tv-crew-num { font-size: 0.9vw; line-height: 1.32; }
      .btv-crew .tv-crew-2col { margin-top: 0.3vw; column-gap: 1.2vw; }
      .btv-crew .tv-crew-col { align-content: start; }

      /* Workload: 25+ names (engineers, the managers, Unassigned) — a 3-column grid of
         compact chips so nine rows fit, the stale-WO strip pinned under it. Counts are
         white (user 2026-12-10); only the overdue pill is coloured. */
      .btv-work .tv-wp-workload { flex: 1 1 auto; overflow: hidden; }
      /* Foot row on the chip grid: the stale-WO count, then the managers' chips. */
      .btv-work .btv-wl-foot { flex: 0 0 auto; margin-top: 0.3vw; }
      .btv-work .tv-today-list li.btv-wl-wo { border-color: rgba(248, 113, 113, 0.45); background: rgba(239, 68, 68, 0.10); }
      .btv-work .btv-wl-wo .tv-today-count { color: #fca5a5; }
      .btv-work .btv-wl-wolabel { font-size: 0.66vw; color: #fca5a5; overflow: hidden; text-overflow: ellipsis; }
      .btv-work .tv-today-list li.btv-wl-blank { border-color: transparent; background: none; }
      .btv-work .tv-today-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.2vw 0.28vw; margin-top: 0.2vw; }
      .btv-work .tv-today-list li { display: flex; font-size: 0.86vw; line-height: 1.25; padding: 0.04vw 0.4vw; overflow: hidden; }
      .btv-work .tv-today-count { color: #f8fafc; font-size: 1.0vw; }
      .btv-work .tv-today-list li.btv-wl-tight { padding: 0.04vw 0.3vw; gap: 0.24vw; }
      .btv-work .btv-wl-tight .tv-today-over { font-size: 0.66vw; padding: 0 0.2vw; }
      .btv-work .tv-today-name { overflow: hidden; text-overflow: ellipsis; }
      .btv-work .btv-wl-none { font-size: 0.68vw; letter-spacing: -0.01em; color: #94a3b8; }
      .btv-work .tv-today-over { margin-left: auto; font-size: 0.72vw; flex: 0 0 auto; }

      /* Placeholders: a title and one line, nothing more. */
      .btv-ph { padding-top: 0.35vw !important; padding-bottom: 0.4vw !important; }
      .btv-ph .tv-panel-title { font-size: 0.82vw; color: #94a3b8; }
      .btv-ph p { margin: 0.1vw 0 0; color: #64748b; font-size: 0.72vw; font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      /* BMS heartbeats: only the buildings with no heartbeat, red and flashing;
         a single quiet line when every building is online. */
      /* One building per row, full width: a name is never clipped (user: no clipped names). */
      .btv-hb .tv-panel-title { white-space: nowrap; }
      .btv-hb .tv-panel-meta { letter-spacing: 0.02em; white-space: nowrap; }
      .btv-hb .tv-panel-meta b { color: #f8fafc; font-size: 0.92vw; font-weight: 800; }
      .btv-hb .tv-panel-meta b.btv-hb-notoday { color: #fde047; }
      /* All online is a quiet line with a small dot — green only for today's
         report, gray while the status is still yesterday's. */
      .btv-hb-allok { margin: 0; display: flex; align-items: center; gap: 0.4vw; font-size: 0.86vw; font-weight: 600; color: #cbd5e1; }
      .btv-hb-dot { flex: 0 0 auto; width: 0.55vw; height: 0.55vw; border-radius: 50%; background: #34d399; }
      .btv-hb-prev .btv-hb-dot, .btv-hb-old .btv-hb-dot { background: #64748b; }
      .btv-hb-prev .btv-hb-allok, .btv-hb-old .btv-hb-allok { color: #94a3b8; }
      .btv-hb-stale { margin: 0 0 0.25vw; font-size: 0.78vw; font-weight: 700; color: #fcd34d; }
      .btv-hb-count { margin: 0 0 0.3vw; font-size: 0.86vw; font-weight: 800; color: #fca5a5; }
      .btv-hb-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.22vw; }
      .btv-hb-list li { display: flex; align-items: baseline; gap: 0.35vw; min-width: 0; padding: 0.14vw 0.45vw; border-radius: 4px; font-size: 1.0vw; font-weight: 800; color: #fff; background: #dc2626; animation: btv-hb-flash 1.6s ease-in-out infinite; }
      .btv-hb-name { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .btv-hb-since { margin-left: auto; flex: 0 0 auto; font-size: 0.66vw; font-weight: 700; color: #fee2e2; white-space: nowrap; }
      @keyframes btv-hb-flash { 0%, 100% { background: #dc2626; } 50% { background: #7f1d1d; } }

      /* Clusters: East | West, the engineers then the floaters of each. */
      .btv-cl-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); min-height: 0; align-content: start; }
      .btv-cl-col { min-width: 0; display: flex; flex-direction: column; gap: 0.3vw; padding-right: 0.45vw; }
      .btv-cl-col + .btv-cl-col { border-left: 1px solid #1e293b; padding-left: 0.45vw; padding-right: 0; }
      .btv-cl-key { color: #475569; background: rgba(100, 116, 139, 0.2); border-radius: 3px; padding: 0 0.3vw; }
      .btv-cl-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.4vw; padding: 0.12vw 0.45vw; border-radius: 3px; font-size: 0.95vw; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
      .btv-cl-east .btv-cl-head { color: #93c5fd; background: rgba(59, 130, 246, 0.14); }
      .btv-cl-west .btv-cl-head { color: #fcd34d; background: rgba(245, 158, 11, 0.12); }
      .btv-cl-mgr { font-size: 0.72vw; font-weight: 600; letter-spacing: 0.02em; text-transform: none; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .btv-cl-row { height: 1.6vw; line-height: 1.6vw; font-size: 0.8vw; color: #e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .btv-cl-label { display: flex; align-items: baseline; justify-content: space-between; font-size: 0.72vw; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; }
      .btv-cl-label span { font-weight: 500; letter-spacing: 0.06em; color: #64748b; }
      .btv-cl-east .btv-cl-label { color: #93c5fd; }
      .btv-cl-west .btv-cl-label { color: #fcd34d; }
      .btv-cl-person { display: flex; align-items: baseline; justify-content: space-between; gap: 0.25vw; color: #94a3b8; margin: 0 -0.25vw; padding: 0 0.25vw; border-radius: 3px; border-bottom: 1px solid transparent; background-clip: padding-box; }
      /* In today: the highlight bleeds into the gutter so names keep their full width. */
      .btv-cl-in { background-color: rgba(16, 185, 129, 0.16); color: #f0fdf4; font-weight: 600; }
      .btv-cl-in .btv-cl-tag { color: #6ee7b7; font-weight: 500; }
      .btv-cl-inkey { color: #d1fae5; background: rgba(16, 185, 129, 0.22); border-radius: 3px; padding: 0 0.3vw; }
      .btv-cl-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .btv-cl-tag { flex: 0 0 auto; font-size: 0.58vw; color: #64748b; letter-spacing: 0.02em; }
      .btv-cl-off .btv-cl-name { color: #475569; }
      .btv-cl-off .btv-star { opacity: 0.35; }
      .btv-cl-off .btv-cl-tag { color: #94a3b8; background: rgba(100, 116, 139, 0.22); border-radius: 3px; padding: 0 0.3vw; font-weight: 700; letter-spacing: 0.08em; line-height: 1.5; }
      .btv-cl-person .btv-cl-part { color: #fbbf24; font-weight: 700; }

      /* Workload headline: PMs overdue · PMs due in 30 days. */
      .btv-wl-stats { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 0.5vw; margin-bottom: 0.4vw; }
      .btv-wl-stat { display: flex; align-items: baseline; gap: 0.5vw; padding: 0.15vw 0.6vw; border-radius: 4px; background: rgba(148, 163, 184, 0.08); border-left: 3px solid #475569; }
      .btv-wl-stat b { font-size: 2.0vw; line-height: 1.15; font-weight: 800; color: #f8fafc; font-variant-numeric: tabular-nums; }
      .btv-wl-stat span { font-size: 0.7vw; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; white-space: nowrap; }
      .btv-wl-late { color: #fca5a5; background: rgba(239, 68, 68, 0.18); border-radius: 3px; padding: 0 0.28vw; font-weight: 700; }
      .btv-wl-over { background: rgba(239, 68, 68, 0.12); border-left-color: #ef4444; }
      .btv-wl-over b { color: #fca5a5; }
      .btv-wl-over span { color: #fca5a5; }

      /* PMs closed · labor: under 8.5 h a day. */
      .btv-crew .btv-low { color: #fca5a5; }
      .btv-crew .tv-crew-name.btv-low { font-weight: 800; }
      .tv-crew-legend .btv-low { color: #fca5a5; }

      .btv-empty { display: flex; flex-direction: column; justify-content: center; gap: 0.5vw; }
      .btv-empty p { margin: 0; color: #64748b; font-size: 0.9vw; line-height: 1.4; font-style: italic; }

      .btv-week { color: #f8fafc; font-weight: 800; font-size: 0.98vw; letter-spacing: 0.04em; }
      .btv-rr { width: 100%; border-collapse: collapse; table-layout: fixed; }
      .btv-rr th, .btv-rr td { padding: 0.1vw 0.5vw; text-align: left; font-size: 0.84vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .btv-rr thead th { font-size: 0.78vw; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 800; }
      .btv-rr thead th:first-child, .btv-rr tbody th { width: 5.2vw; }
      .btv-rr-east { color: #93c5fd; background: rgba(59, 130, 246, 0.14); }
      .btv-rr-west { color: #fcd34d; background: rgba(245, 158, 11, 0.12); }
      .btv-rr tbody th { color: #94a3b8; font-weight: 600; font-size: 0.76vw; }
      .btv-rr tbody tr { border-top: 1px solid #1e293b; }
      .btv-rr tbody td { color: #e2e8f0; }
      .btv-rr-floater { color: #475569; font-style: italic; }
      .btv-rr-wed { display: flex; flex-direction: column; line-height: 1.1; }
      .btv-rr-wed .btv-rr-other { font-size: 0.68vw; font-weight: 500; }
      .btv-rr-walks { color: #f8fafc; font-weight: 800; text-decoration: underline; text-decoration-color: #38bdf8; text-underline-offset: 0.18vw; }
      .btv-rr-other { color: #94a3b8; }
      .btv-rr td .btv-rr-off { color: #475569; font-weight: 400; text-decoration: none; }
      .btv-rr-today { background: rgba(56, 189, 248, 0.16); }
      .btv-rr-today th { color: #7dd3fc; font-weight: 800; }
      .btv-rr-today td { color: #f8fafc; font-weight: 700; font-size: 0.92vw; }
      .btv-rr-shadow th { font-style: italic; color: #64748b; }
      .btv-rr-shadow td { color: #6ee7b7; font-size: 0.76vw; }

      .btv-po { display: grid; grid-template-columns: 1.22fr 1fr; gap: 0.8vw; min-height: 0; }
      /* PTO coverage: bigger type than UPark's (user 2026-12-09). */
      .btv-po .tv-cov-days { gap: 0.32vw; }
      .btv-po .tv-cov-day { padding: 0.26vw 0.5vw; }
      .btv-po .tv-cov-day-head { font-size: 1.0vw; gap: 0.5vw; }
      .btv-po .tv-cov-day-label { font-size: 0.78vw; }
      .btv-po .tv-cov-day-date { font-size: 0.9vw; }
      .btv-po .tv-cov-day-count { font-size: 1.0vw; }
      .btv-po .tv-cov-day-in, .btv-po .tv-cov-day-out { font-size: 0.72vw; }
      .btv-po .tv-cov-day-chips { gap: 0.25vw 0.7vw; margin-top: 0.22vw; }
      .btv-po .tv-pto-out-chip { font-size: 0.98vw; gap: 0.28vw; }
      .btv-po .tv-pto-out-type { font-size: 0.66vw; padding: 0 0.26vw; }
      .btv-po-col { display: flex; flex-direction: column; gap: 0.3vw; min-height: 0; overflow: hidden; }
      .btv-hol { font-size: 0.6vw; text-transform: uppercase; letter-spacing: 0.1em; color: #6ee7b7; }
      .btv-oc { border-left: 1px solid #1e293b; padding-left: 0.8vw; }
      .btv-star { color: #fbbf24; margin-right: 0.22vw; font-size: 0.82em; }
      .btv-oc-name { white-space: nowrap; }
      .btv-oc-head { display: flex; justify-content: space-between; align-items: baseline; }
      .btv-oc-key { font-size: 0.68vw; color: #64748b; letter-spacing: 0.06em; }
      /* This week: the same row as the rest (user 2026-12-09: "make it smaller"),
         tinted, names a touch larger, "now" over the dates so it never squeezes a name. */
      .btv-oc-row.btv-oc-now { border: 1px solid rgba(252, 165, 165, 0.45); background: rgba(252, 165, 165, 0.10); border-radius: 4px; align-items: center; padding-top: 0.16vw; padding-bottom: 0.16vw; }
      .btv-oc-now .btv-oc-dates { display: flex; flex-direction: column; line-height: 1.15; color: #cbd5e1; padding-top: 0; }
      .btv-oc-tag { font-size: 0.56vw; text-transform: uppercase; letter-spacing: 0.16em; color: #fca5a5; font-weight: 800; }
      .btv-oc-now .btv-oc-slot > .btv-oc-name { font-size: 0.98vw; font-weight: 800; color: #fecaca; }
      /* Weeks after it: dates, then the two names in fixed columns. */
      .btv-oc-list { display: flex; flex-direction: column; min-height: 0; overflow: hidden; margin-top: 0.1vw; }
      .btv-oc-row { display: grid; grid-template-columns: 4.7vw 1fr 1fr; column-gap: 0.5vw; align-items: start; padding: 0.24vw 0.2vw 0.24vw 0.4vw; border-top: 1px solid #1e293b; }
      .btv-oc-row:first-child { border-top: 0; }
      .btv-oc-dates { color: #94a3b8; font-variant-numeric: tabular-nums; font-size: 0.78vw; padding-top: 0.08vw; white-space: nowrap; }
      .btv-oc-slot { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
      .btv-oc-slot > .btv-oc-name { color: #e2e8f0; font-weight: 600; font-size: 0.92vw; overflow: hidden; text-overflow: ellipsis; }
      .btv-oc-sub { font-size: 0.68vw; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .btv-oc-sub s { color: #64748b; }
      .btv-oc-sub b { color: #cbd5e1; font-weight: 700; }
            .btv-oc-none { margin: 0; color: #64748b; font-size: 0.9vw; font-style: italic; }
    `}</style>
  );
}
