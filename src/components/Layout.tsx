import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, History, BarChart3, User, Activity } from 'lucide-react';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/history', icon: History, label: 'History' },
  { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/nutrients', icon: Activity, label: 'Nutrients' },
  { to: '/profile', icon: User, label: 'Profile' },
];

export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col md:flex-row overflow-x-hidden">
      {/* Desktop sidebar */}
      <nav className="hidden md:flex flex-col w-56 bg-bg-secondary border-r border-border shrink-0 fixed inset-y-0 left-0 z-40">
        <div className="px-5 py-5 flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-accent-primary flex items-center justify-center font-bold text-sm">N</div>
          <span className="text-lg font-bold text-text-primary">NutriTrack</span>
        </div>
        <div className="flex flex-col gap-1 px-3 mt-2 flex-1">
          {navItems.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent-primary/15 text-accent-primary'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                }`
              }
            >
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </div>
        <div className="px-5 py-4 text-xs text-text-secondary">
          NutriTrack v1.0
        </div>
      </nav>

      {/* Main content */}
      <main className="flex-1 md:ml-56" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'calc(3rem + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto w-full max-w-[1600px] px-4 py-3 sm:px-6 md:py-5 xl:px-8 overflow-x-hidden">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 bg-bg-secondary border-t border-border z-40 flex justify-around px-1"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingTop: '0.5rem' }}
      >
        {navItems.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                isActive
                  ? 'text-accent-primary'
                  : 'text-text-secondary'
              }`
            }
          >
            <item.icon size={20} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
