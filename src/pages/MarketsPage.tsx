import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Star, RefreshCw, ArrowUpDown } from 'lucide-react';
import { BrandLogo, AssetIcon, MiniSparkline } from '../components/BrandLogo.tsx';
import { useMarkets } from '../hooks/useMarkets.ts';
import { useApp } from '../hooks/useAppContext.tsx';

type MarketTab = 'favorites' | 'forex' | 'crypto' | 'metals';
type SortMode = 'default' | 'price_desc' | 'price_asc' | 'change_desc' | 'change_asc';

export function MarketsPage() {
  const navigate = useNavigate();
  const { t } = useApp();
  const { markets, favorites, loading, error, lastUpdated, refreshMarkets, toggleFavorite } =
    useMarkets();

  const [tab, setTab] = useState<MarketTab>('crypto');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('default');

  const filtered = useMemo(() => {
    let list = markets;
    if (tab === 'favorites') {
      list = list.filter((m) => favorites.includes(m.symbol));
    } else {
      list = list.filter((m) => m.category === tab);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (m) =>
          m.symbol.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.baseAsset.toLowerCase().includes(q)
      );
    }

    if (sort === 'price_desc') {
      return [...list].sort((a, b) => (b.lastPrice ?? -1) - (a.lastPrice ?? -1));
    }
    if (sort === 'price_asc') {
      return [...list].sort((a, b) => (a.lastPrice ?? Infinity) - (b.lastPrice ?? Infinity));
    }
    if (sort === 'change_desc') {
      return [...list].sort((a, b) => (b.change24h ?? -999) - (a.change24h ?? -999));
    }
    if (sort === 'change_asc') {
      return [...list].sort((a, b) => (a.change24h ?? 999) - (b.change24h ?? 999));
    }
    return list;
  }, [markets, favorites, tab, search, sort]);

  const tabs: Array<{ id: MarketTab; label: string }> = [
    { id: 'favorites', label: t('tab_favorites') },
    { id: 'forex', label: t('tab_forex') },
    { id: 'crypto', label: t('tab_crypto') },
    { id: 'metals', label: t('tab_metals') },
  ];

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6 space-y-5">
      {/* Header matching Ref 9 & 10 */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="lg:hidden">
            <BrandLogo size="sm" />
          </div>
          <h1 className="hidden lg:block font-display font-bold text-2xl text-[#080808] dark:text-white">
            {t('nav_markets')}
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#8C929B]">
          {lastUpdated && (
            <span className="hidden sm:inline font-num">
              Updated {new Date(lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={refreshMarkets}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-[#080808] dark:text-white font-medium hover:border-[#FFD500] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4-Tab Segmented Selector matching Ref 9 & 10 */}
      <div className="grid grid-cols-4 gap-1 p-1.5 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] border border-neutral-200/60 dark:border-neutral-800">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-display transition-all whitespace-nowrap truncate ${
                active
                  ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] font-bold shadow-xs'
                  : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C929B] absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol or asset (e.g. BTC, EUR/USD, Gold)..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
          />
        </div>
        <div className="relative flex items-center sm:w-52">
          <ArrowUpDown className="w-4 h-4 text-[#8C929B] absolute left-3 pointer-events-none" />
          <select
            aria-label="Sort markets"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
          >
            <option value="default">Default Order</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="change_desc">Top Gainers (24h)</option>
            <option value="change_asc">Top Losers (24h)</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F53250]/10 border border-[#F53250]/30 px-4 py-3 text-xs text-[#F53250]">
          {error}
        </div>
      )}

      {/* Market Rows List matching Ref 9 & 10 */}
      <div className="space-y-3">
        {loading && markets.length === 0 ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-20 rounded-2xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 animate-pulse"
            />
          ))
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 p-10 text-center">
            <p className="font-display font-semibold text-sm text-[#080808] dark:text-white">
              {tab === 'favorites' ? 'No favorite instruments saved yet' : 'No matching instruments found'}
            </p>
            <p className="text-xs text-[#8C929B] mt-1">
              {tab === 'favorites'
                ? 'Tap the star icon on any market row to pin it to your Favorites watchlist.'
                : 'Try adjusting your search query or switching market tabs.'}
            </p>
          </div>
        ) : (
          filtered.map((m) => {
            const positive = (m.change24h ?? 0) >= 0;
            const isFav = favorites.includes(m.symbol);
            return (
              <div
                key={m.symbol}
                onClick={() => navigate(`/trade/${encodeURIComponent(m.symbol)}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') navigate(`/trade/${encodeURIComponent(m.symbol)}`);
                }}
                className="rounded-2xl bg-white dark:bg-[#14181F] border border-neutral-200/70 dark:border-neutral-800 hover:border-[#FFD500] px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-xs"
              >
                {/* Left: Icon + Symbol + Name */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AssetIcon baseAsset={m.baseAsset} size={40} />
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm sm:text-base text-[#080808] dark:text-white truncate">
                      {m.symbol}
                    </div>
                    <div className="text-xs text-[#8C929B] truncate">
                      {m.name} · {m.status === 'live' ? m.source : m.status}
                    </div>
                  </div>
                </div>

                {/* Middle: % Change + Mini Sparkline */}
                <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                  <span
                    className={`font-num text-xs sm:text-sm font-semibold w-16 text-right ${
                      m.change24h == null
                        ? 'text-[#8C929B]'
                        : positive
                        ? 'text-[#26B784]'
                        : 'text-[#F53250]'
                    }`}
                  >
                    {m.change24h != null
                      ? `${positive ? '+' : ''}${m.change24h.toFixed(2)}%`
                      : '—'}
                  </span>
                  <div className="hidden xs:block sm:block">
                    <MiniSparkline data={m.sparkline} positive={positive} />
                  </div>
                </div>

                {/* Right: Latest Price + Favorite Star */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right min-w-[76px] sm:min-w-[96px]">
                    {m.lastPrice != null ? (
                      <div className="font-num font-bold text-sm sm:text-base text-[#080808] dark:text-white">
                        {m.lastPrice.toLocaleString(undefined, {
                          minimumFractionDigits: m.pricePrecision,
                          maximumFractionDigits: m.pricePrecision,
                        })}
                      </div>
                    ) : (
                      <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Unavailable
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Toggle favorite ${m.symbol}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(m.symbol);
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        isFav ? 'fill-[#FFD500] text-[#FFD500]' : 'text-[#8C929B]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
