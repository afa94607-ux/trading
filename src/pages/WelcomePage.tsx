import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, Sun, Moon, ShieldCheck, BarChart3, Clock } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { LANGUAGES } from '../locales/translations.ts';
import { useApp } from '../hooks/useAppContext.tsx';
import type { LanguageCode } from '../types/index.ts';

export function WelcomePage() {
  const navigate = useNavigate();
  const { t, language, setLanguage, theme, toggleTheme } = useApp();

  return (
    <div className="min-h-dvh bg-white dark:bg-[#0B0E11] text-[#080808] dark:text-[#F3F4F6] flex flex-col">
      {/* Top Bar matching Ref 1 with Language & Theme selector */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <BrandLogo size="md" />
        <div className="hidden sm:block flex-1 h-px bg-neutral-200 dark:bg-neutral-800 mx-4" />
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex items-center">
            <Globe className="w-4 h-4 text-[#8C929B] absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Select language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-xs font-medium focus:outline-none focus:border-[#FFD500]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#F5F6F8] dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-[#080808] dark:text-white"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Responsive Split Hero (Mobile matches Ref 1 vertical rhythm; Desktop expands cleanly) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Illustration Column */}
        <div className="lg:col-span-6 order-1 lg:order-2 flex justify-center">
          <div className="w-full max-w-md lg:max-w-lg rounded-3xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 overflow-hidden p-4">
            <img
              src="/src/assets/images/welcome_fintech_illustration_1796472440907.jpg"
              alt="Aurex Exchange multi-asset trading architecture illustration"
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-contain rounded-2xl bg-white"
            />
          </div>
        </div>

        {/* Copy & Actions Column */}
        <div className="lg:col-span-6 order-2 lg:order-1 flex flex-col items-center lg:items-start text-center lg:text-left">
          <p className="text-xs font-semibold text-[#8C929B] mb-2">
            Transparent Paper-Trading Desk · Live Market Feeds
          </p>
          <h1
            className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-tight text-[#080808] dark:text-white leading-tight max-w-xl"
            style={{ textWrap: 'balance' }}
          >
            {t('welcome_title')}
          </h1>
          <p className="mt-3.5 text-sm sm:text-base text-[#8C929B] max-w-lg leading-relaxed">
            {t('welcome_subtitle')}
          </p>

          {/* Primary Actions matching Ref 1 side-by-side Yellow Continue & Outlined Login */}
          <div className="mt-8 w-full max-w-md grid grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => navigate('/home')}
              className="h-12 px-6 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors whitespace-nowrap"
            >
              {t('continue_btn')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="h-12 px-6 rounded-xl bg-white dark:bg-[#14181F] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-[#080808] dark:text-white border border-neutral-300 dark:border-neutral-700 font-display font-bold text-sm transition-colors whitespace-nowrap"
            >
              {t('login_btn')}
            </button>
          </div>

          {/* Transparent Paper-Trading Highlights */}
          <div className="mt-10 w-full grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-left">
            <div className="flex items-start gap-2.5">
              <BarChart3 className="w-4 h-4 text-[#FFD500] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#080808] dark:text-white">Verified Feeds</div>
                <p className="text-[11px] text-[#8C929B] mt-0.5">Crypto, Forex & Metals from public providers</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#26B784] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#080808] dark:text-white">Server Settlement</div>
                <p className="text-[11px] text-[#8C929B] mt-0.5">Authoritative UTC timing & atomic ledger</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#080808] dark:text-white shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#080808] dark:text-white">Zero Real-Money Risk</div>
                <p className="text-[11px] text-[#8C929B] mt-0.5">Virtual 100,000 USDT practice account</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
