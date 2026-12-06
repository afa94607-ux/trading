import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, BarChart2, ArrowLeftRight, Compass, User, Sun, Moon } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { SupportWidget } from '../components/SupportModal.tsx';
import { useApp } from '../hooks/useAppContext.tsx';

export function AppShell({
  children,
  hideNav = false,
}: {
  children: React.ReactNode;
  hideNav?: boolean;
}) {
  const location = useLocation();
  const { t, isAuthenticated, user, theme, toggleTheme } = useApp();

  const navItems = [
    { path: '/home', label: t('nav_home'), icon: Home },
    { path: '/markets', label: t('nav_markets'), icon: BarChart2 },
    { path: '/trade/BTC-USDT', matchPrefix: '/trade', label: t('nav_trade'), icon: ArrowLeftRight },
    { path: '/finance', label: t('nav_finance'), icon: Compass },
    { path: '/account', label: t('nav_account'), icon: User },
  ];

  const isActive = (item: (typeof navItems)[0]) => {
    if (item.matchPrefix) return location.pathname.startsWith(item.matchPrefix);
    return location.pathname === item.path;
  };

  if (hideNav) {
    return (
      <div className="min-h-dvh bg-white dark:bg-[#0B0E11] text-[#080808] dark:text-[#F3F4F6]">
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F6F8] dark:bg-[#0B0E11] text-[#080808] dark:text-[#F3F4F6]">
      {/* Desktop Top Navigation Bar (Strict 3-zone contract) */}
      <header className="hidden lg:flex sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-md border-b border-neutral-200/80 dark:border-neutral-800 px-8 items-center justify-between gap-8">
        <Link to="/home" className="shrink-0">
          <BrandLogo size="md" />
        </Link>

        <nav className="flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'border-[#FFD500] text-[#080808] dark:text-white font-semibold'
                    : 'border-transparent text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8C929B] hover:text-[#080808] dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {isAuthenticated && user ? (
            <Link
              to="/account"
              className="px-4 py-2 rounded-xl bg-[#080808] dark:bg-[#FFD500] text-white dark:text-[#080808] text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
            >
              UID {user.accountNumber}
            </Link>
          ) : (
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl bg-[#FFD500] text-[#080808] text-xs font-bold whitespace-nowrap shrink-0 hover:bg-[#f0c800] transition-colors"
            >
              {t('login_btn')}
            </Link>
          )}
        </div>
      </header>

      {/* Main Content Area (padded on mobile so fixed bottom nav never covers content) */}
      <main className="flex-1 w-full pb-24 lg:pb-10">{children}</main>

      {/* Mobile & Tablet Fixed Bottom Navigation Bar (5 items matching reference screenshots) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-md border-t border-neutral-200/80 dark:border-neutral-800 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.04)]"
      >
        <div className="grid grid-cols-5 h-15 items-center max-w-xl mx-auto px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const isCenterTrade = item.matchPrefix === '/trade';

            return (
              <Link
                key={item.path}
                to={item.path}
                className="flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors"
              >
                {isCenterTrade ? (
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                      active
                        ? 'bg-[#080808] text-[#FFD500] dark:bg-[#FFD500] dark:text-[#080808]'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-[#8C929B]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                ) : (
                  <Icon
                    className={`w-5 h-5 ${
                      active
                        ? 'text-[#080808] dark:text-[#FFD500]'
                        : 'text-[#8C929B]'
                    }`}
                  />
                )}
                <span
                  className={`text-[10px] font-medium whitespace-nowrap ${
                    active
                      ? 'text-[#080808] dark:text-[#FFD500] font-semibold'
                      : 'text-[#8C929B]'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <SupportWidget />
    </div>
  );
}
