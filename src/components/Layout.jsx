import { Link, useLocation, Outlet } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { loadGlobalProviderConfig } from '@/lib/providers/providerConfig';
import { Shield, ClipboardList, Home, LogOut, Menu, X, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function Layout() {
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    loadGlobalProviderConfig().catch(() => {});
  }, []);

  const navItems = [
    { to: '/', label: 'דף הבית', icon: Home },
    { to: '/assessments', label: 'הערכות', icon: ClipboardList },
    ...(user?.role === 'admin' ? [
      { to: '/knowledge-base', label: 'בסיס ידע', icon: BookOpen },
    ] : []),
  ];

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header
        className="sticky top-0 z-50 border-b border-border"
        style={{
          background: 'hsl(222 22% 7% / 0.95)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          boxShadow: '0 1px 0 hsl(var(--border)), 0 4px 24px rgba(0,0,0,0.4)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-2.5 group">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, hsl(232 80% 62%), hsl(262 60% 62%))',
                  boxShadow: '0 0 12px hsl(232 80% 62% / 0.4)',
                }}
              >
                <Shield className="w-4 h-4 text-white" />
              </div>
              <span className="font-heading font-bold text-foreground text-sm tracking-wide">
                Shanan Assist
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden md:flex items-center gap-0.5">
              {navItems.map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                    isActive(to)
                      ? 'text-primary bg-primary/10 shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </Link>
              ))}
            </nav>

            {/* User + Logout */}
            <div className="hidden md:flex items-center gap-3">
              {user && (
                <span
                  className="text-xs text-muted-foreground px-2.5 py-1 rounded-full border border-border"
                  style={{ background: 'hsl(var(--surface-1))' }}
                >
                  {user.full_name || user.email}
                </span>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => base44.auth.logout('/')}
                className="text-muted-foreground hover:text-destructive text-xs gap-1.5 hover:bg-destructive/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                יציאה
              </Button>
            </div>

            {/* Mobile Menu Button */}
            <button
              className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {menuOpen && (
          <div
            className="md:hidden border-t border-border px-4 py-3 space-y-1"
            style={{ background: 'hsl(222 22% 8%)' }}
          >
            {navItems.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isActive(to)
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </Link>
            ))}
            <button
              onClick={() => base44.auth.logout('/')}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:text-destructive hover:bg-destructive/10 w-full transition-all"
            >
              <LogOut className="w-4 h-4" />
              יציאה
            </button>
          </div>
        )}
      </header>

      {/* Main */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}