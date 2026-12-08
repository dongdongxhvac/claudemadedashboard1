// Binney St admin — tabbed shell (User Profiles + On-call + PTO vs UKG),
// mirroring the UPark routes/admin/Admin.tsx pattern and gating: full access
// for admins, view-only engineer list for leads. The Shop TV card on top
// (2026-12-08) switches the Binney wall screen, same as UPark's.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useMe, manageScopeFor } from '../../hooks/useMe';
import { BinneyUserProfilesTab } from './BinneyUserProfilesTab';
import { UkgReconcileTab } from '../admin/UkgReconcileTab';
import { ShopTvLayoutCard } from '../../components/ShopTvLayoutCard';
import { BinneyOncallTab } from './BinneyOncallTab';
import { SiteSwitcher } from './SiteSwitcher';

type Tab = 'users' | 'oncall' | 'ukg';

export default function BinneyAdmin() {
  const { session, signOut } = useAuth();
  const me = useMe();
  const [tab, setTab] = useState<Tab>('users');

  const today = new Date().toLocaleDateString('en-CA');

  const isAdmin = me.data?.role === 'admin';
  const isLead  = me.data?.is_lead === true;
  // Managers (role or is_manager flag) can add/edit ENGINEER users (migration
  // 0124) plus use the credential panels; other roles/rows stay view-only.
  const isManagerish =
    me.data?.role === 'manager' || me.data?.role === 'director' || me.data?.is_manager === true;
  const canAccess = isAdmin || isLead || isManagerish;
  const manageScope = manageScopeFor(me.data);

  return (
    <div className="min-h-screen t-bg">
      <header className="border-b" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
          <div>
            <div className="flex items-baseline gap-3">
              <h1 className="t-section-title">
                Binney St · Admin
                {!isAdmin && isLead && (
                  <span className="t-small ml-2 px-2 py-0.5 rounded-full" style={{ background: 'rgba(212,160,23,0.15)', color: '#a16207', fontSize: 11, fontWeight: 500 }}>
                    ★ Lead view
                  </span>
                )}
              </h1>
              <SiteSwitcher />
            </div>
            <p className="t-small t-muted">{today}</p>
          </div>
          <div className="flex items-center gap-4">
            <Link to={isAdmin ? '/binney/manager' : '/engineer/me'} className="t-small t-accent hover:underline">
              ← {isAdmin ? 'Dashboard' : 'My view'}
            </Link>
            <span className="t-small t-muted">{session?.user.email}</span>
            <button onClick={signOut} className="t-small t-accent hover:underline">Sign out</button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6">
        {me.isLoading ? (
          <p className="t-text t-muted">Loading...</p>
        ) : !canAccess ? (
          <p className="t-text t-danger">
            Admin access required. You're signed in as <b>{me.data?.role ?? 'unknown'}</b>.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Which board the Binney wall screen shows — one row per
                tv-role account homed at Binney St. */}
            <ShopTvLayoutCard
              site="binney"
              emptyHint={
                <>
                  No wall-screen account for Binney St yet. Add a user with role <b>TV (kiosk)</b> under User Profiles,
                  set its password, and sign the kiosk in with it — it opens{' '}
                  <Link to="/binney/tv" className="t-accent hover:underline">/binney/tv</Link> on its own.
                  {' '}<Link to="/binney/tv" className="t-accent hover:underline">Preview the board →</Link>
                </>
              }
            />
            <div className="flex items-center gap-2 border-b" style={{ borderColor: 'var(--color-border)' }}>
              <TabButton active={tab === 'users'} onClick={() => setTab('users')}>
                User Profiles {manageScope === 'none' && <span className="t-small" style={{ opacity: 0.7 }}>(view)</span>}
              </TabButton>
              <TabButton active={tab === 'oncall'} onClick={() => setTab('oncall')}>
                On-call
              </TabButton>
              <TabButton active={tab === 'ukg'} onClick={() => setTab('ukg')}>
                PTO vs UKG
              </TabButton>
            </div>
            {tab === 'users' && <BinneyUserProfilesTab manageScope={manageScope} />}
            {tab === 'oncall' && <BinneyOncallTab canEdit={manageScope !== 'none'} />}
            {tab === 'ukg'   && <UkgReconcileTab site="binney" />}
          </div>
        )}
      </main>
    </div>
  );
}

function TabButton({
  children, active, onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="px-3 py-2 t-text"
      style={{
        borderBottom: active ? '2px solid var(--color-accent)' : '2px solid transparent',
        color: active ? 'var(--color-accent)' : 'var(--color-text-muted)',
        fontWeight: active ? 500 : 400,
      }}
    >
      {children}
    </button>
  );
}
