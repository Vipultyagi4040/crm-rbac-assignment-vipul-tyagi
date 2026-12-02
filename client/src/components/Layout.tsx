import { History, KeyRound, LogOut, ShieldCheck, Users, Contact } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { AccessPanel } from './AccessPanel';
import { Avatar } from './Avatar';

export function Layout() {
  const auth = useAuth();
  const location = useLocation();
  const [accessOpen, setAccessOpen] = useState(false);

  // Re-check permissions on every page change so the UI never lags far behind the server.
  useEffect(() => {
    if (auth.me) auth.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (auth.loading) return null;
  if (!auth.me) return <Navigate to="/login" replace />;
  if (!auth.catalog) return null;

  const { me } = auth;
  const roleLabel = me.isOwner ? 'Owner' : (me.template?.name ?? 'No access yet');

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">L</div>
          <div>
            <strong>Leadline</strong>
            <small>CRM</small>
          </div>
        </div>

        <div className="org-chip">
          <strong>{me.organization.name}</strong>
          workspace · {me.organization.slug}
        </div>

        <NavLink to="/leads" className="nav-link"><Contact size={17} /> Leads</NavLink>

        {(me.isOwner || auth.showRestricted) && (
          <>
            <div className="nav-label">{me.isOwner ? 'Administration' : 'Admin · owner only'}</div>
            <NavLink to="/templates" className="nav-link"><ShieldCheck size={17} /> Permission templates</NavLink>
            <NavLink to="/team" className="nav-link"><Users size={17} /> Team</NavLink>
            <NavLink to="/activity" className="nav-link"><History size={17} /> Activity log</NavLink>
          </>
        )}

        <div className="sidebar-footer">
          <label className="toggle-row" title="Shows buttons you don't have permission for, so you can watch the API reject them.">
            <input
              type="checkbox"
              checked={auth.showRestricted}
              onChange={(e) => auth.setShowRestricted(e.target.checked)}
            />
            <span>Show restricted actions<br />(test backend enforcement)</span>
          </label>
          <div className="user-card">
            <Avatar name={me.user.name} />
            <div style={{ minWidth: 0 }}>
              <div className="name">{me.user.name}</div>
              <div className="role">{roleLabel}{me.team ? ` · ${me.team.name}` : ''}</div>
            </div>
          </div>
          <div className="row">
            <button className="btn sm" style={{ flex: 1 }} onClick={() => setAccessOpen(true)}>
              <KeyRound size={14} /> My access
            </button>
            <button className="btn sm" onClick={auth.logout} title="Log out">
              <LogOut size={14} /> Log out
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>

      {accessOpen && <AccessPanel onClose={() => setAccessOpen(false)} />}
    </div>
  );
}

/** Guards owner-only pages in the UI. The API enforces the same rule independently. */
export function OwnerOnly({ children }: { children: JSX.Element }) {
  const { me, showRestricted } = useAuth();
  // With "show restricted actions" on, non-owners can open the page and watch the API refuse.
  if (!me?.isOwner && !showRestricted) return <Navigate to="/leads" replace />;
  return children;
}
