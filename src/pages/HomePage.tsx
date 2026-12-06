import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Menu,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Repeat,
  X,
  Sun,
  Moon,
  Settings,
  Shield,
  Sparkles,
} from 'lucide-react';
import { BrandLogo, AssetIcon } from '../components/BrandLogo.tsx';
import { useApp } from '../hooks/useAppContext.tsx';
import { useMarkets } from '../hooks/useMarkets.ts';
import { apiRequest } from '../services/api.ts';
import type { AppNotification } from '../types/index.ts';

const FEATURED_CRYPTO = ['BTC-USDT', 'DOGE-USDT', 'ETH-USDT', 'SOL-USDT', 'XRP-USDT', 'TRX-USDT'];

export function HomePage() {
  const navigate = useNavigate();
  const { t, isAuthenticated, user, theme, toggleTheme } = useApp();
  const { markets, loading } = useMarkets();

  const [emailInput, setEmailInput] = useState('');
  const [categoryTab, setCategoryTab] = useState<'forex' | 'crypto' | 'metals'>('crypto');
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (isAuthenticated && notifOpen) {
      apiRequest<{ notifications: AppNotification[] }>('/api/notifications')
        .then((res) => setNotifications(res.notifications))
        .catch(() => {});
    }
  }, [isAuthenticated, notifOpen]);

  const handleQuickStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthenticated) {
      navigate('/trade/BTC-USDT');
    } else {
      navigate(`/register${emailInput ? `?email=${encodeURIComponent(emailInput)}` : ''}`);
    }
  };

  const displayedMarkets = markets.filter((m) => {
    if (categoryTab === 'crypto') return FEATURED_CRYPTO.includes(m.symbol);
    return m.category === categoryTab;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 lg:pt-6 space-y-6">
      {/* Mobile Header matching Ref 11 (Logo | Register | Bell | Menu) */}
      <div className="flex lg:hidden items-center justify-between gap-3">
        <BrandLogo size="sm" />
        <div className="flex items-center gap-2">
          {isAuthenticated && user ? (
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="px-3 py-1.5 rounded-lg bg-[#FFD500] text-[#080808] text-xs font-bold whitespace-nowrap"
            >
              UID {user.accountNumber}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="px-3.5 py-1.5 rounded-lg bg-[#FFD500] text-[#080808] text-xs font-bold whitespace-nowrap"
            >
              {t('register_btn')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            className="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14181F] flex items-center justify-center relative"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-[#F53250] absolute top-1.5 right-1.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14181F] flex items-center justify-center"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Hero Welcome Banner matching Ref 11 */}
      <section className="relative rounded-3xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center z-10">
            <p className="text-xs font-medium text-[#8C929B] mb-2">
              {t('paper_mode_notice')}
            </p>
            <h1
              className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl text-[#080808] dark:text-white leading-tight"
              style={{ textWrap: 'balance' }}
            >
              {t('home_hero_title')}
            </h1>
            <p className="mt-2.5 text-sm text-[#8C929B] max-w-xl">
              {t('home_hero_subtitle')}
            </p>

            <form onSubmit={handleQuickStart} className="mt-5 flex flex-col sm:flex-row gap-3 max-w-lg">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder={t('email_placeholder')}
                className="flex-1 h-12 px-4 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
              />
              <button
                type="submit"
                className="h-12 px-7 rounded-full bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{t('start_btn')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 relative min-h-[160px] lg:min-h-[280px] bg-[#FAF8F2] dark:bg-[#181C24] overflow-hidden">
            <img
              src="/src/assets/images/home_finance_banner_1796472439591.jpg"
              alt="Aurex financial trading artwork"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Practice Trading Account Button matching Ref 11 */}
      <button
        type="button"
        onClick={() => navigate('/trade/BTC-USDT')}
        className="w-full h-13 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 hover:border-[#FFD500] text-[#080808] dark:text-white font-display font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors shadow-xs"
      >
        <Repeat className="w-4 h-4 text-[#080808] dark:text-[#FFD500]" />
        <span>{t('practice_account_btn')}</span>
      </button>

      {/* Market Category Tabs matching Ref 11 (Forex | Spot | Metals) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200/80 dark:border-neutral-800 pb-2">
          <div className="flex items-center gap-6">
            {(['forex', 'crypto', 'metals'] as const).map((cat) => {
              const label =
                cat === 'forex'
                  ? t('tab_forex')
                  : cat === 'crypto'
                  ? t('tab_crypto')
                  : t('tab_metals');
              const active = categoryTab === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryTab(cat)}
                  className={`pb-2 text-sm font-display transition-colors border-b-2 -mb-[9px] whitespace-nowrap ${
                    active
                      ? 'border-[#080808] dark:border-[#FFD500] text-[#080808] dark:text-white font-bold'
                      : 'border-transparent text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => navigate('/markets')}
            className="text-xs font-semibold text-[#8C929B] hover:text-[#080808] dark:hover:text-white whitespace-nowrap"
          >
            All Markets →
          </button>
        </div>

        {/* Featured Market Cards Grid (2-col mobile matching Ref 11; 4-col desktop) */}
        {loading && markets.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-2xl bg-white dark:bg-[#14181F] border border-neutral-200/60 dark:border-neutral-800 animate-pulse p-4"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {displayedMarkets.map((m) => {
              const positive = (m.change24h ?? 0) >= 0;
              return (
                <button
                  key={m.symbol}
                  type="button"
                  onClick={() => navigate(`/trade/${encodeURIComponent(m.symbol)}`)}
                  className="text-left rounded-2xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 hover:border-[#FFD500] p-4 transition-all shadow-xs flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between">
                    <AssetIcon baseAsset={m.baseAsset} size={40} />
                    <span className="text-[11px] text-[#8C929B]">{m.name}</span>
                  </div>
                  <div className="font-display font-bold text-base text-[#080808] dark:text-white">
                    {m.symbol}
                  </div>
                  {m.lastPrice != null ? (
                    <>
                      <div className="font-num text-lg font-semibold text-[#080808] dark:text-white">
                        {m.lastPrice.toLocaleString(undefined, {
                          minimumFractionDigits: m.pricePrecision,
                          maximumFractionDigits: m.pricePrecision,
                        })}
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 font-num text-xs font-semibold ${
                          positive ? 'text-[#26B784]' : 'text-[#F53250]'
                        }`}
                      >
                        {positive ? (
                          <ArrowUp className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {m.change24h != null ? `${Math.abs(m.change24h).toFixed(2)}%` : '0.00%'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-amber-600 dark:text-amber-400">
                      Feed unavailable
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-sm bg-white dark:bg-[#14181F] h-full flex flex-col p-5">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200 dark:border-neutral-800">
              <h3 className="font-display font-bold text-base">Notifications</h3>
              <button type="button" onClick={() => setNotifOpen(false)} aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {!isAuthenticated ? (
                <p className="text-xs text-[#8C929B]">Sign in to view account notifications.</p>
              ) : notifications.length === 0 ? (
                <p className="text-xs text-[#8C929B]">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3.5 text-xs space-y-1"
                  >
                    <div className="font-semibold text-[#080808] dark:text-white">{n.title}</div>
                    <p className="text-[#8C929B] leading-relaxed">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Menu Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-xs bg-white dark:bg-[#14181F] h-full flex flex-col p-5">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200 dark:border-neutral-800">
              <BrandLogo size="sm" />
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 space-y-2 text-sm">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/settings');
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11]"
              >
                <Settings className="w-4 h-4 text-[#8C929B]" />
                <span>Account Settings & Languages</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/security/2fa');
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11]"
              >
                <Shield className="w-4 h-4 text-[#8C929B]" />
                <span>Two-Factor Security</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/finance?tab=studio');
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11]"
              >
                <Sparkles className="w-4 h-4 text-[#FFD500]" />
                <span>Creative Image Studio</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11]"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-[#FFD500]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#8C929B]" />
                )}
                <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
