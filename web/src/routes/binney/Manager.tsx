// Binney St manager view: PTO panel + Performance (Cove PMs/WOs/
// labor via the Binney pollers, 2026-10-26) + Clusters · Rounds · Weekend
// (0154, 2026-10-29) + BMS heartbeats (the daily report email, 0173,
// 2026-12-10). Plantlog, BMS alarms, overtime and meters stay deferred
// until Binney has those data sources.
import { Link } from 'react-router-dom';
import { DEFAULT_PROGRAM } from '../../lib/programs';
import { useAuth } from '../../lib/auth';
import { useCanOpenAdminPage } from '../../hooks/useMe';
import { BinneyPtoPanel } from './BinneyPtoPanel';
import { BinneyWorkloadPanel } from './BinneyWorkloadPanel';
import { BinneyOpenPmsPanel } from './BinneyOpenPmsPanel';
import { BinneyOpsPanel } from './BinneyOpsPanel';
import { BinneyHeartbeatPanel } from './BinneyHeartbeatPanel';
import { SiteSwitcher } from './SiteSwitcher';
import { FocusBoardBanner } from '../../components/FocusBoardBanner';
import { PmAuditPanel } from '../../components/PmAuditPanel';
import { useBinneySiteId } from './hooks/useBinneySiteId';
import { useBinneyUserIds } from './hooks/useBinneyPto';

export default function BinneyManager() {
  const { session, signOut } = useAuth();
  // Same link-vs-page gate fix as UPark's Pc.tsx: managers can open the
  // (view-only) Admin page, so show them the link.
  const canOpenAdmin = useCanOpenAdminPage();
  const siteQ = useBinneySiteId();
  const idsQ = useBinneyUserIds();

  const today = new Date().toLocaleDateString('en-CA');
  const siteMissing = !siteQ.isLoading && !siteQ.isError && siteQ.data === null;
  const rosterEmpty = idsQ.data !== undefined && idsQ.data.length === 0;

  return (
    <div className="min-h-screen t-bg">
      <header className="border-b" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
        {/* max-w-[1600px] (not 7xl): the PTO coverage row (rotated heatmap +
            7-day roll) needs ~1450px to show the whole week without an inner
            scrollbar. Binney-only — UPark's manager page keeps 7xl. */}
        <div className="max-w-[1600px] mx-auto px-6 py-3 flex items-center justify-between">
          <div>
            <div className="flex items-baseline gap-3">
              <h1 className="t-section-title">Binney St · Dashboard</h1>
              <SiteSwitcher />
            </div>
            <p className="t-small t-muted">{today}</p>
          </div>
          <div className="flex items-center gap-4">
            {canOpenAdmin && (
              <Link to="/binney/admin" className="t-small t-accent hover:underline">
                Admin
              </Link>
            )}
            {/* Training (user 2026-10-09): managers get the PRINT STATION — every
                document of the program, printable — in a new tab. Engineers get
                the online Fundamentals page from their own header. */}
            <a href={encodeURI(DEFAULT_PROGRAM.printStation)} target="_blank" rel="noreferrer" className="t-small t-accent hover:underline">
              Training
            </a>
            {/* Manual header link hidden (user 2026-09-23), same as UPark's
                dashboard — /binney/manual still routes, just not surfaced here.
                Binney's header never had a Buildings link. */}
            <span className="t-small t-muted">{session?.user.email}</span>
            <button onClick={signOut} className="t-small t-accent hover:underline">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-6 py-6 space-y-4">
        {siteMissing ? (
          <p className="t-text t-danger">
            Binney St site row not found (sites.code = 'binney'). Apply migration 0072 /
            re-seed the sites table before using this page.
          </p>
        ) : (
          <>
            {/* AnnouncementComposer removed 2026-07-18 per user — the
                "+ Post announcement" button isn't part of the Binney
                workflow. UPark's manager page still has its own. */}
            <FocusBoardBanner siteCode="binney" />
            {rosterEmpty && (
              <p className="t-small t-muted">
                No engineers are homed at Binney St yet — the PTO panel below will stay
                empty until the roster is loaded.
                {canOpenAdmin && (
                  <>
                    {' '}Add techs in <Link to="/binney/admin" className="t-accent hover:underline">Binney Admin</Link>.
                  </>
                )}
              </p>
            )}
            <BinneyPtoPanel />
            {/* Performance (workload chips + PMs closed · labor) — Binney Cove pollers
                (COVE_SITE=binney) + migration 0152. Below PTO per user 2026-10-26. */}
            <BinneyWorkloadPanel />
            {/* PM audit: this week's review queue for Binney + the way into
                /audit (docs/pm-audit.md). Titled "Performance - Detail" here
                (user 2026-12-10); UPark keeps "§05 PM audit". */}
            <PmAuditPanel siteCode="binney" title="Performance - Detail" />
            {/* Open PMs — a read-only list. It was the "Assign PMs"
                panel, the dashboard's one write to Cove; the user had the
                assign controls removed on 2026-12-10. */}
            <BinneyOpenPmsPanel />
            {/* BMS heartbeats — Power Automate's daily "Heartbeat Report"
                email as a panel (user 2026-12-10); same rules as the wall. */}
            <BinneyHeartbeatPanel />
            {/* Clusters · Rounds · Weekend — the managers' paper sheets
                (crews by cluster, buildings → rounds group, Week A/B
                rotation, weekend PM plan, the weekly hand-out). Migration
                0154. Below Workload per user 2026-10-29. */}
            <BinneyOpsPanel />
          </>
        )}
      </main>
    </div>
  );
}
