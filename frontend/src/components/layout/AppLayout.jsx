// The frame around every page: sidebar on the left, topbar on top, page content below.
// On small screens the sidebar slides in from the left (hamburger button).
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, Receipt, Wallet, BellRing, Target, BarChart3, Handshake, Settings, Menu, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { emiApi } from '../../api/index.js';
import { initials } from '../../utils/format.js';
import { Button } from '../ui/index.jsx';

const NAV = [
  { section: 'Overview' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/reminders', label: 'Reminders', icon: BellRing, badge: true },
  { section: 'Business' },
  { to: '/customers', label: 'Customers (Party Master)', icon: Users },
  { to: '/vouchers', label: 'Vouchers', icon: Receipt },
  { to: '/outstanding', label: 'Outstanding', icon: Wallet },
  { to: '/leads', label: 'Leads', icon: Target },
  { section: 'Company' },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/partners', label: 'Partners & Hisab', icon: Handshake },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TITLES = { '/': 'Dashboard', '/customers': 'Customers', '/vouchers': 'Vouchers', '/outstanding': 'Outstanding', '/reminders': 'Reminders', '/leads': 'Leads', '/reports': 'Reports', '/partners': 'Partners & Hisab', '/settings': 'Settings' };

export default function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [reminderCount, setReminderCount] = useState(0);

  // close the mobile sidebar when the route changes
  useEffect(() => { setOpen(false); }, [location.pathname]);

  // red badge on "Reminders" = instalments due + contracts expiring + follow-ups due.
  // Loaded once and refreshed every 5 minutes (not on every page change, to keep navigation fast).
  useEffect(() => {
    const load = () => emiApi.reminders(7).then((r) => setReminderCount(r.installments.length + r.renewals.length + r.followups.length)).catch(() => {});
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const title = TITLES[`/${location.pathname.split('/')[1]}`] || 'DcAMC';

  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="logo">DC</div>
          <div>DcAMC<small>DataCare AMC Manager</small></div>
        </div>
        <nav className="sidebar-nav">
          {NAV.map((item, i) => item.section
            ? <div key={i} className="nav-section">{item.section}</div>
            : (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <item.icon /> {item.label}
                {item.badge && reminderCount > 0 && <span className="nav-badge">{reminderCount}</span>}
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-footer">Signed in as <strong style={{ color: '#fff' }}>{user?.name}</strong></div>
      </aside>
      <div className={`backdrop ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />

      <div className="app-main">
        <header className="topbar">
          <Button variant="ghost" className="menu-btn" icon={Menu} onClick={() => setOpen(true)} aria-label="Menu" />
          <div className="topbar-title">{title}</div>
          <div className="topbar-right">
            <div className="user-chip">
              <div className="avatar">{initials(user?.name)}</div>
              <span className="user-name fw-600">{user?.name}</span>
            </div>
            <Button variant="ghost" icon={LogOut} onClick={logout} title="Sign out" />
          </div>
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
