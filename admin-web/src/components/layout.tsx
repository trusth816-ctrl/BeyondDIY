import { NavLink, Outlet } from 'react-router';

import { isAdmin, isSuper, useAuth } from '../lib/auth';

const ROLE: Record<string, string> = { super_admin: 'Super admin', admin: 'Admin', support: 'Support (read-only)' };

export default function Layout() {
  const { staff, signOut } = useAuth();
  const link = (to: string, text: string) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : undefined)}>
      {text}
    </NavLink>
  );
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Beyond DIY Staff</div>
        <div className="who">
          {staff?.full_name} · {ROLE[staff?.role ?? ''] ?? ''}
        </div>
        <nav aria-label="Main">
          {link('/', 'Home')}
          {link('/concerns', 'Concerns')}
          {link('/suspensions', 'Suspensions')}
          {link('/verification', 'Verification')}
          {link('/reviews', 'Reviews')}
          {link('/disputes', 'Disputes')}
          {link('/lookup', 'Look up')}
          {isSuper(staff) ? (
            <>
              <div className="group">Super admin</div>
              {link('/admin/plans', 'Plans')}
              {link('/admin/offers', 'Offers')}
              {link('/admin/settings', 'Settings')}
              {link('/admin/staff', 'Staff')}
              {link('/admin/audit', 'Audit log')}
            </>
          ) : null}
        </nav>
        <div className="bottom">
          {!isAdmin(staff) ? <p className="small" style={{ opacity: 0.8 }}>Read-only: you can look, not change.</p> : null}
          <button className="btn btn-secondary" onClick={() => void signOut()}>Sign out</button>
        </div>
      </aside>
      <main className="main" id="main">
        <Outlet />
      </main>
    </div>
  );
}
