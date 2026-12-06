import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Star,
  CandlestickChart as CandleIcon,
  Minus,
  Plus,
  AlertTriangle,
  Clock,
  X,
} from 'lucide-react';
import { CandlestickChart } from '../components/CandlestickChart.tsx';
import { CountdownModal } from '../components/CountdownModal.tsx';
import { AssetIcon } from '../components/BrandLogo.tsx';
import { apiRequest } from '../services/api.ts';
import { useMarkets } from '../hooks/useMarkets.ts';
import { useApp } from '../hooks/useAppContext.tsx';
import type {
  MarketOrderBook,
  PracticeOrder,
  PracticePosition,
} from '../types/index.ts';

const DURATIONS = [
  { seconds: 60, payoutLabel: '15.00%', rate: 0.15 },
  { seconds: 180, payoutLabel: '30.00%', rate: 0.30 },
  { seconds: 360, payoutLabel: '50.00%', rate: 0.50 },
  { seconds: 720, payoutLabel: '70.00%', rate: 0.70 },
];

const LEVERAGES = [1, 2, 5, 10, 20, 50];

export function TradePage() {
  const { symbol: rawSymbol } = useParams();
  const navigate = useNavigate();
  const symbol = rawSymbol ? decodeURIComponent(rawSymbol) : 'BTC-USDT';

  const { t, isAuthenticated, balance, refreshAccount, notify } = useApp();
  const { markets, favorites, toggleFavorite } = useMarkets();

  const [contractTab, setContractTab] = useState<'delivery' | 'perpetual' | 'usdt_m'>('delivery');
  const [showMobileChart, setShowMobileChart] = useState(false);
  const [pairPickerOpen, setPairPickerOpen] = useState(false);
  const [pairSearch, setPairSearch] = useState('');

  // Order book state
  const [orderBook, setOrderBook] = useState<MarketOrderBook | null>(null);

  // Delivery / USDT-M controls
  const [duration, setDuration] = useState(60);
  const [stakeAmount, setStakeAmount] = useState('100');
  const [confirmTimed, setConfirmTimed] = useState<'up' | 'down' | null>(null);

  // Perpetual controls
  const [perpSide, setPerpSide] = useState<'long' | 'short'>('long');
  const [marginMode, setMarginMode] = useState<'cross' | 'isolated'>('cross');
  const [leverage, setLeverage] = useState(1);
  const [orderType, setOrderType] = useState<'market' | 'limit'>('market');
  const [limitPrice, setLimitPrice] = useState('');
  const [quantity, setQuantity] = useState('0.01');
  const [pctSlider, setPctSlider] = useState(0);
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');

  // Positions & Orders
  const [positions, setPositions] = useState<PracticePosition[]>([]);
  const [orders, setOrders] = useState<PracticeOrder[]>([]);
  const [historyTab, setHistoryTab] = useState<'open' | 'pending' | 'closed' | 'all'>('open');
  const [filterSymbol, setFilterSymbol] = useState('');
  const [filterType, setFilterType] = useState('');
  const [activeCountdownId, setActiveCountdownId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentMarket = useMemo(
    () => markets.find((m) => m.symbol === symbol) ?? null,
    [markets, symbol]
  );

  const livePrice = currentMarket?.lastPrice ?? orderBook?.lastPrice ?? null;
  const pricePrecision = currentMarket?.pricePrecision ?? 2;
  const availableUsdt = Number(balance?.availableBalance ?? 0);

  // Load real order book periodically
  const fetchOrderBook = useCallback(async () => {
    try {
      const book = await apiRequest<MarketOrderBook>(
        `/api/markets/${encodeURIComponent(symbol)}/orderbook`,
        { auth: false }
      );
      setOrderBook(book);
    } catch {
      // Non-fatal
    }
  }, [symbol]);

  useEffect(() => {
    fetchOrderBook();
    const iv = setInterval(fetchOrderBook, 6000);
    return () => clearInterval(iv);
  }, [fetchOrderBook]);

  // Sync limit price default when switching symbol
  useEffect(() => {
    if (livePrice != null && orderType === 'market') {
      setLimitPrice(livePrice.toFixed(pricePrecision));
    }
  }, [livePrice, pricePrecision, orderType]);

  // Fetch user's positions and orders
  const loadTradingData = useCallback(async () => {
    if (!isAuthenticated) {
      setPositions([]);
      setOrders([]);
      return;
    }
    try {
      const [posRes, ordRes] = await Promise.all([
        apiRequest<{ positions: PracticePosition[] }>('/api/practice/positions'),
        apiRequest<{ orders: PracticeOrder[] }>('/api/practice/orders'),
      ]);
      setPositions(posRes.positions);
      setOrders(ordRes.orders);
      await refreshAccount();
    } catch {
      // Ignore transient error
    }
  }, [isAuthenticated, refreshAccount]);

  useEffect(() => {
    loadTradingData();
    const iv = setInterval(loadTradingData, 5000);
    return () => clearInterval(iv);
  }, [loadTradingData]);

  // Perpetual live calculations
  const perpExecPrice =
    orderType === 'limit' && Number(limitPrice) > 0 ? Number(limitPrice) : livePrice ?? 0;
  const maxPerpQty =
    perpExecPrice > 0 ? (availableUsdt * leverage * 0.995) / perpExecPrice : 0;
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const notional = qtyNum * perpExecPrice;
  const reqMargin = leverage > 0 ? notional / leverage : 0;
  const estFee = notional * 0.0005;
  const estLiqPrice =
    perpExecPrice > 0
      ? perpSide === 'long'
        ? Math.max(0, perpExecPrice * (1 - 1 / leverage + 0.005))
        : perpExecPrice * (1 + 1 / leverage - 0.005)
      : 0;

  const handleSliderChange = (pct: number) => {
    setPctSlider(pct);
    if (maxPerpQty > 0) {
      const q = (maxPerpQty * pct) / 100;
      setQuantity(q.toFixed(currentMarket?.qtyPrecision ?? 4));
    }
  };

  const executeTimedOrder = async (side: 'up' | 'down') => {
    if (!isAuthenticated) {
      notify('Please sign in to place practice trades.', 'info');
      navigate('/login');
      return;
    }
    const amt = Number(stakeAmount);
    if (!Number.isFinite(amt) || amt < 10) {
      notify('Minimum practice contract amount is 10 USDT.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ position: PracticePosition }>('/api/practice/orders', {
        method: 'POST',
        body: {
          symbol,
          contractType: contractTab === 'usdt_m' ? 'usdt_m' : 'delivery',
          side,
          marginMode,
          durationSeconds: duration,
          amount: amt,
          idempotencyKey: `timed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        },
      });
      setConfirmTimed(null);
      await loadTradingData();
      if (res.position) {
        setActiveCountdownId(res.position.id);
      }
      notify(`Practice ${side.toUpperCase()} contract opened on ${symbol}.`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to place practice order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const executePerpetualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      notify('Please sign in to trade perpetual practice contracts.', 'info');
      navigate('/login');
      return;
    }
    if (qtyNum <= 0) {
      notify('Enter a valid quantity greater than zero.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/practice/orders', {
        method: 'POST',
        body: {
          symbol,
          contractType: 'perpetual',
          side: perpSide,
          orderType,
          marginMode,
          leverage,
          quantity: qtyNum,
          limitPrice: orderType === 'limit' ? Number(limitPrice) : undefined,
          stopLoss: Number(stopLoss) > 0 ? Number(stopLoss) : undefined,
          takeProfit: Number(takeProfit) > 0 ? Number(takeProfit) : undefined,
          idempotencyKey: `perp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        },
      });
      await loadTradingData();
      notify(`Perpetual ${perpSide.toUpperCase()} practice order placed.`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to place perpetual order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClosePosition = async (posId: number) => {
    try {
      await apiRequest(`/api/practice/positions/${posId}/close`, { method: 'POST' });
      await loadTradingData();
      notify('Position closed and realized P&L credited to practice wallet.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to close position.', 'error');
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    try {
      await apiRequest(`/api/practice/orders/${orderId}/cancel`, { method: 'POST' });
      await loadTradingData();
      notify('Pending limit order cancelled and margin refunded.', 'info');
    } catch (err: any) {
      notify(err?.message || 'Unable to cancel order.', 'error');
    }
  };

  const activeCountdownPos = useMemo(
    () => positions.find((p) => p.id === activeCountdownId) ?? null,
    [positions, activeCountdownId]
  );

  const filteredPositions = useMemo(() => {
    return positions.filter((p) => {
      if (historyTab === 'open' && p.status !== 'open') return false;
      if (historyTab === 'closed' && p.status === 'open') return false;
      if (filterSymbol && p.symbol !== filterSymbol) return false;
      if (filterType && p.contractType !== filterType) return false;
      return true;
    });
  }, [positions, historyTab, filterSymbol, filterType]);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'pending'),
    [orders]
  );

  const isFav = favorites.includes(symbol);
  const change24h = currentMarket?.change24h ?? null;
  const maxBidDepth = Math.max(1, ...(orderBook?.bids.map((b) => b.total) ?? [1]));
  const maxAskDepth = Math.max(1, ...(orderBook?.asks.map((a) => a.total) ?? [1]));

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 lg:pt-5 space-y-4">
      {/* Top Trading Header matching Ref 2, 3, 4, 5 */}
      <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#14181F] rounded-2xl px-3.5 py-2.5 border border-neutral-200/70 dark:border-neutral-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/markets')}
            aria-label="Back to markets"
            className="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPairPickerOpen(true)}
            className="flex items-center gap-1.5 font-display font-bold text-base sm:text-lg text-[#080808] dark:text-white whitespace-nowrap"
          >
            <span>{symbol}</span>
            <ChevronDown className="w-4 h-4" />
          </button>
          {change24h != null && (
            <span
              className={`font-num text-xs sm:text-sm font-semibold whitespace-nowrap ${
                change24h >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
              }`}
            >
              {change24h >= 0 ? '+' : ''}
              {change24h.toFixed(2)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowMobileChart((v) => !v)}
            aria-label="Toggle candlestick chart"
            className={`lg:hidden w-9 h-9 rounded-full border flex items-center justify-center ${
              showMobileChart
                ? 'border-[#FFD500] bg-[#FFD500]/20 text-[#080808] dark:text-[#FFD500]'
                : 'border-neutral-200 dark:border-neutral-700 text-[#8C929B]'
            }`}
          >
            <CandleIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleFavorite(symbol)}
            aria-label="Favorite pair"
            className="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-700 flex items-center justify-center"
          >
            <Star
              className={`w-4 h-4 ${isFav ? 'fill-[#FFD500] text-[#FFD500]' : 'text-[#8C929B]'}`}
            />
          </button>
        </div>
      </div>

      {/* 3 Contract Tabs matching Ref 3, 4, 5 */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white dark:bg-[#14181F] border border-[#080808]/20 dark:border-neutral-700">
        {([
          { id: 'delivery', label: t('contract_delivery') },
          { id: 'perpetual', label: t('contract_perpetual') },
          { id: 'usdt_m', label: t('contract_usdt') },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setContractTab(tab.id)}
            className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-display transition-colors whitespace-nowrap truncate ${
              contractTab === tab.id
                ? 'bg-[#FFD500] text-[#080808] font-bold'
                : 'text-[#080808] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mobile Collapsible Candlestick Chart */}
      {showMobileChart && (
        <div className="lg:hidden">
          <CandlestickChart symbol={symbol} height={280} />
        </div>
      )}

      {/* Main Trading Grid: Desktop shows Expanded Chart + Order Form + Order Book */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Desktop Always-Visible Expanded Candlestick Chart */}
        <div className="hidden lg:block lg:col-span-6">
          <CandlestickChart symbol={symbol} height={440} />
        </div>

        {/* Mobile 2-Column Split (Left Order Form / Right Order Book matching Ref 3, 4, 5) */}
        <div className="lg:col-span-6 grid grid-cols-12 gap-3 sm:gap-4 items-start">
          {/* LEFT: Order Controls */}
          <div className="col-span-7 sm:col-span-7 bg-white dark:bg-[#14181F] rounded-2xl p-3.5 sm:p-4 border border-neutral-200/70 dark:border-neutral-800 space-y-3.5">
            {/* Margin Mode & Leverage row */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMarginMode((m) => (m === 'cross' ? 'isolated' : 'cross'))}
                className="flex-1 py-2 px-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs font-semibold text-[#080808] dark:text-white capitalize"
              >
                {marginMode}
              </button>
              {contractTab === 'perpetual' && (
                <select
                  aria-label="Select leverage"
                  value={leverage}
                  onChange={(e) => setLeverage(Number(e.target.value))}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs font-num font-bold text-[#080808] dark:text-white"
                >
                  {LEVERAGES.map((lev) => (
                    <option key={lev} value={lev}>
                      {lev}x
                    </option>
                  ))}
                </select>
              )}
            </div>

            {contractTab !== 'perpetual' ? (
              /* FIXED-DURATION & USDT-M INTERFACE (Ref 3 & 5) */
              <div className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#8C929B] mb-2">
                    <span>Contract Duration</span>
                    <span className="text-[10px]">Simulation Payout</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DURATIONS.map((d) => {
                      const active = duration === d.seconds;
                      return (
                        <button
                          key={d.seconds}
                          type="button"
                          onClick={() => setDuration(d.seconds)}
                          className={`rounded-xl overflow-hidden border text-xs transition-all flex items-stretch ${
                            active
                              ? 'border-[#FFD500] ring-1 ring-[#FFD500]'
                              : 'border-neutral-200 dark:border-neutral-800'
                          }`}
                        >
                          <span
                            className={`px-2 py-2 font-num font-bold flex-1 ${
                              active
                                ? 'bg-[#FFD500] text-[#080808]'
                                : 'bg-neutral-200/80 dark:bg-neutral-800 text-[#080808] dark:text-white'
                            }`}
                          >
                            {d.seconds} S
                          </span>
                          <span className="px-2 py-2 font-num text-[11px] bg-[#F5F6F8] dark:bg-[#0B0E11] text-[#8C929B] flex-1">
                            {d.payoutLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-[#8C929B] mt-1.5 leading-snug">
                    Payout rates are illustrative paper-trading simulation parameters, not guaranteed investment returns.
                  </p>
                </div>

                <div>
                  <input
                    type="number"
                    min="10"
                    step="10"
                    value={stakeAmount}
                    onChange={(e) => setStakeAmount(e.target.value)}
                    placeholder={contractTab === 'usdt_m' ? 'Min 10.0000 USDT' : 'Enter amount (USDT)'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm font-num focus:outline-none focus:border-[#FFD500]"
                  />
                  <div className="grid grid-cols-4 gap-1.5 mt-2">
                    {[50, 100, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setStakeAmount(String(preset))}
                        className="py-1 rounded-lg bg-[#F5F6F8] dark:bg-[#0B0E11] text-[11px] font-num font-medium text-[#8C929B] hover:text-[#080808] dark:hover:text-white"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[#8C929B]">{t('available')}</span>
                  <span className="font-num font-bold text-[#080808] dark:text-white">
                    {availableUsdt.toFixed(2)} USDT
                  </span>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submitting || livePrice == null}
                    onClick={() => setConfirmTimed('up')}
                    className="w-full h-11 rounded-xl bg-[#26B784] hover:bg-[#209e72] text-white font-display font-bold text-sm transition-colors disabled:opacity-50"
                  >
                    {t('direction_up')}
                  </button>
                  <button
                    type="button"
                    disabled={submitting || livePrice == null}
                    onClick={() => setConfirmTimed('down')}
                    className="w-full h-11 rounded-xl bg-[#F53250] hover:bg-[#da2843] text-white font-display font-bold text-sm transition-colors disabled:opacity-50"
                  >
                    {t('direction_down')}
                  </button>
                </div>
              </div>
            ) : (
              /* PERPETUAL INTERFACE (Ref 4) */
              <form onSubmit={executePerpetualOrder} className="space-y-3">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                  <button
                    type="button"
                    onClick={() => setPerpSide('long')}
                    className={`py-2 rounded-lg text-xs font-display font-bold transition-colors ${
                      perpSide === 'long'
                        ? 'bg-[#26B784] text-white'
                        : 'text-[#8C929B]'
                    }`}
                  >
                    {t('buy_long')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerpSide('short')}
                    className={`py-2 rounded-lg text-xs font-display font-bold transition-colors ${
                      perpSide === 'short'
                        ? 'bg-[#F53250] text-white'
                        : 'text-[#8C929B]'
                    }`}
                  >
                    {t('sell_short')}
                  </button>
                </div>

                <select
                  aria-label="Order type"
                  value={orderType}
                  onChange={(e) => setOrderType(e.target.value as 'market' | 'limit')}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs font-semibold"
                >
                  <option value="market">Market Order</option>
                  <option value="limit">Limit Order</option>
                </select>

                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    readOnly={orderType === 'market'}
                    value={orderType === 'market' ? (livePrice?.toFixed(pricePrecision) ?? '') : limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    placeholder="Price"
                    className="w-full px-3 py-2.5 pr-14 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs font-num font-bold focus:outline-none border border-transparent focus:border-[#FFD500]"
                  />
                  <span className="absolute right-3 top-2.5 text-[11px] text-[#8C929B]">USDT</span>
                </div>

                {/* Quantity +/- */}
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                  <button
                    type="button"
                    onClick={() => setQuantity(String(Math.max(0, Number((qtyNum - 0.01).toFixed(4)))))}
                    className="w-7 h-7 rounded-lg bg-neutral-300 dark:bg-neutral-700 flex items-center justify-center"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full text-center bg-transparent font-num text-xs font-bold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity(String(Number((qtyNum + 0.01).toFixed(4))))}
                    className="w-7 h-7 rounded-lg bg-[#080808] dark:bg-[#FFD500] text-white dark:text-[#080808] flex items-center justify-center"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Percentage Slider */}
                <div>
                  <div className="flex justify-between text-[11px] text-[#8C929B] mb-1">
                    <span>Max: {maxPerpQty.toFixed(3)}</span>
                    <span className="font-num">{pctSlider}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={25}
                    value={pctSlider}
                    onChange={(e) => handleSliderChange(Number(e.target.value))}
                    className="w-full accent-[#FFD500]"
                  />
                  <div className="flex justify-between text-[10px] text-[#8C929B] font-num">
                    <span>0%</span>
                    <span>25%</span>
                    <span>50%</span>
                    <span>75%</span>
                    <span>100%</span>
                  </div>
                </div>

                {/* Optional TP / SL */}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                    placeholder="TP (Optional)"
                    className="px-2.5 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-[11px] font-num focus:outline-none border border-transparent focus:border-[#26B784]"
                  />
                  <input
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    placeholder="SL (Optional)"
                    className="px-2.5 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-[11px] font-num focus:outline-none border border-transparent focus:border-[#F53250]"
                  />
                </div>

                {/* Financial Summary */}
                <div className="space-y-1.5 text-[11px] pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <div className="flex justify-between">
                    <span className="text-[#8C929B]">{t('available')}</span>
                    <span className="font-num font-semibold">{availableUsdt.toFixed(2)} USDT</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8C929B]">{t('fee')} (0.05%)</span>
                    <span className="font-num">{estFee.toFixed(4)} USDT</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8C929B]">{t('margin')}</span>
                    <span className="font-num font-semibold">{reqMargin.toFixed(4)} USDT</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8C929B]">Est. Liq. Price</span>
                    <span className="font-num text-amber-600 dark:text-amber-400">
                      {estLiqPrice > 0 ? estLiqPrice.toFixed(pricePrecision) : '—'}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || livePrice == null}
                  className={`w-full h-11 rounded-xl text-white font-display font-bold text-sm transition-colors disabled:opacity-50 ${
                    perpSide === 'long'
                      ? 'bg-[#26B784] hover:bg-[#209e72]'
                      : 'bg-[#F53250] hover:bg-[#da2843]'
                  }`}
                >
                  {submitting
                    ? 'Submitting...'
                    : perpSide === 'long'
                    ? t('buy_long')
                    : t('sell_short')}
                </button>

                <p className="text-[10px] text-[#8C929B] leading-snug">
                  Practice credits only. Leveraged positions carry liquidation risk in simulation when mark price reaches liquidation price.
                </p>
              </form>
            )}
          </div>

          {/* RIGHT: Live Order Book (Ref 3, 4, 5) */}
          <div className="col-span-5 sm:col-span-5 bg-white dark:bg-[#14181F] rounded-2xl p-3 border border-neutral-200/70 dark:border-neutral-800">
            <div className="flex items-center justify-between text-[11px] text-[#8C929B] pb-2">
              <span>Price ({currentMarket?.quoteAsset || 'USDT'})</span>
              <span>Qty ({currentMarket?.baseAsset || 'BTC'})</span>
            </div>

            {orderBook && orderBook.bids.length > 0 ? (
              <div className="space-y-1">
                {/* Green Bids (Top, matching Ref 3, 4, 5 visual layout) */}
                {orderBook.bids.slice(0, 7).map((b, idx) => {
                  const pct = Math.min(100, (b.total / maxBidDepth) * 100);
                  return (
                    <div
                      key={`b-${idx}`}
                      onClick={() => {
                        if (contractTab === 'perpetual' && orderType === 'limit') {
                          setLimitPrice(b.price.toFixed(pricePrecision));
                        }
                      }}
                      className="relative flex items-center justify-between py-0.5 px-1 text-[11px] font-num cursor-pointer"
                    >
                      <div
                        className="absolute right-0 top-0 bottom-0 bg-[#26B784]/15 rounded-xs pointer-events-none"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="text-[#26B784] font-semibold relative z-10">
                        {b.price.toFixed(pricePrecision)}
                      </span>
                      <span className="text-[#080808] dark:text-neutral-200 relative z-10">
                        {b.quantity.toFixed(2)}
                      </span>
                    </div>
                  );
                })}

                {/* Center Latest Market Price */}
                <div className="py-2 my-1 text-center border-y border-neutral-100 dark:border-neutral-800">
                  <div
                    className={`font-num text-base sm:text-lg font-bold ${
                      (change24h ?? 0) >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
                    }`}
                  >
                    {livePrice != null ? livePrice.toFixed(pricePrecision) : '—'}
                  </div>
                  <div className="text-[10px] text-[#8C929B] font-num">
                    {orderBook.updatedAt
                      ? new Date(orderBook.updatedAt).toLocaleTimeString()
                      : ''}
                  </div>
                </div>

                {/* Red Asks (Bottom, matching Ref 3, 4, 5 visual layout) */}
                {orderBook.asks.slice(0, 7).map((a, idx) => {
                  const pct = Math.min(100, (a.total / maxAskDepth) * 100);
                  return (
                    <div
                      key={`a-${idx}`}
                      onClick={() => {
                        if (contractTab === 'perpetual' && orderType === 'limit') {
                          setLimitPrice(a.price.toFixed(pricePrecision));
                        }
                      }}
                      className="relative flex items-center justify-between py-0.5 px-1 text-[11px] font-num cursor-pointer"
                    >
                      <div
                        className="absolute right-0 top-0 bottom-0 bg-[#F53250]/15 rounded-xs pointer-events-none"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="text-[#F53250] font-semibold relative z-10">
                        {a.price.toFixed(pricePrecision)}
                      </span>
                      <span className="text-[#080808] dark:text-neutral-200 relative z-10">
                        {a.quantity.toFixed(2)}
                      </span>
                    </div>
                  );
                })}

                <div className="pt-2 text-[10px] text-[#8C929B] truncate">
                  {orderBook.source}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center space-y-2">
                <div className="font-num text-lg font-bold text-[#080808] dark:text-white">
                  {livePrice != null ? livePrice.toFixed(pricePrecision) : 'Unavailable'}
                </div>
                <p className="text-[11px] text-[#8C929B] leading-relaxed">
                  {orderBook?.note || 'Exchange L2 depth is unavailable for this instrument.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Positions & Trading History Section */}
      <section className="bg-white dark:bg-[#14181F] rounded-2xl border border-neutral-200/70 dark:border-neutral-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {([
              { id: 'open', label: `${t('positions_open')} (${positions.filter((p) => p.status === 'open').length})` },
              { id: 'pending', label: `${t('positions_pending')} (${pendingOrders.length})` },
              { id: 'closed', label: t('positions_closed') },
              { id: 'all', label: t('positions_history') },
            ] as const).map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setHistoryTab(tb.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-display whitespace-nowrap transition-colors ${
                  historyTab === tb.id
                    ? 'bg-[#080808] text-white dark:bg-[#FFD500] dark:text-[#080808] font-bold'
                    : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by asset"
              value={filterSymbol}
              onChange={(e) => setFilterSymbol(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs"
            >
              <option value="">All Assets</option>
              {markets.map((m) => (
                <option key={m.symbol} value={m.symbol}>
                  {m.symbol}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by contract type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs"
            >
              <option value="">All Contracts</option>
              <option value="delivery">Fixed-Duration</option>
              <option value="perpetual">Perpetual</option>
              <option value="usdt_m">USDT-M</option>
            </select>
          </div>
        </div>

        {!isAuthenticated ? (
          <div className="py-8 text-center">
            <p className="text-sm text-[#8C929B]">Sign in to manage your practice positions and history.</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-3 px-5 py-2 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-xs"
            >
              Sign In
            </button>
          </div>
        ) : historyTab === 'pending' ? (
          pendingOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8C929B]">No pending limit orders.</p>
          ) : (
            <div className="space-y-2.5">
              {pendingOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-display font-bold text-sm text-[#080808] dark:text-white">
                      {ord.symbol} · {ord.side.toUpperCase()} ({ord.leverage}x)
                    </div>
                    <div className="text-[#8C929B] font-num mt-0.5">
                      {ord.orderCode} · Limit @ {Number(ord.limitPrice).toFixed(4)} · Qty {Number(ord.quantity).toFixed(4)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCancelOrder(ord.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#F53250] text-white font-semibold"
                  >
                    Cancel Order
                  </button>
                </div>
              ))}
            </div>
          )
        ) : filteredPositions.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#8C929B]">
            No positions found for the selected filter.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredPositions.map((pos) => {
              const pnl = Number(pos.status === 'open' ? pos.unrealizedPnl : pos.realizedPnl);
              const isPosGreen = pnl >= 0;
              return (
                <div
                  key={pos.id}
                  className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 border border-neutral-200/60 dark:border-neutral-800 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-sm text-[#080808] dark:text-white">
                        {pos.symbol}
                      </span>
                      <span
                        className={`font-semibold uppercase ${
                          pos.direction === 'up' || pos.direction === 'long'
                            ? 'text-[#26B784]'
                            : 'text-[#F53250]'
                        }`}
                      >
                        {pos.direction}
                      </span>
                      <span className="text-[#8C929B]">
                        · {pos.contractType === 'perpetual' ? `${pos.leverage}x ${pos.marginMode}` : `${pos.durationSeconds}s`}
                      </span>
                    </div>
                    <span className={`font-num font-bold ${isPosGreen ? 'text-[#26B784]' : 'text-[#F53250]'}`}>
                      {pnl >= 0 ? '+' : ''}
                      {pnl.toFixed(2)} USDT
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-num text-[11px]">
                    <div>
                      <div className="text-[#8C929B]">Entry</div>
                      <div className="font-semibold">{Number(pos.entryPrice).toFixed(4)}</div>
                    </div>
                    <div>
                      <div className="text-[#8C929B]">{pos.status === 'open' ? 'Mark' : 'Close'}</div>
                      <div className="font-semibold">
                        {pos.status === 'open'
                          ? pos.currentPrice?.toFixed(4) ?? '—'
                          : pos.closePrice
                          ? Number(pos.closePrice).toFixed(4)
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8C929B]">Stake / Qty</div>
                      <div className="font-semibold">{Number(pos.quantity).toFixed(4)}</div>
                    </div>
                    <div>
                      <div className="text-[#8C929B]">Status</div>
                      <div className="font-semibold capitalize">{pos.status.replace('_', ' ')}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-neutral-200/70 dark:border-neutral-800">
                    <span className="text-[10px] text-[#8C929B] font-num">
                      {pos.positionCode} · {new Date(pos.openedAt).toLocaleTimeString()}
                    </span>
                    {pos.status === 'open' && pos.contractType === 'perpetual' && (
                      <button
                        type="button"
                        onClick={() => handleClosePosition(pos.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#080808] dark:bg-[#FFD500] text-white dark:text-[#080808] font-semibold text-xs"
                      >
                        Close Position
                      </button>
                    )}
                    {pos.status === 'open' && pos.contractType !== 'perpetual' && (
                      <button
                        type="button"
                        onClick={() => setActiveCountdownId(pos.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FFD500] text-[#080808] font-semibold text-xs"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>{pos.remainingSeconds}s Countdown</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Order Confirmation Modal for Fixed-Duration / USDT-M */}
      {confirmTimed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white dark:bg-[#14181F] rounded-3xl w-full max-w-sm p-6 space-y-4 border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Confirm Practice Order</h3>
              <button type="button" onClick={() => setConfirmTimed(null)}>
                <X className="w-5 h-5 text-[#8C929B]" />
              </button>
            </div>
            <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Pair</span>
                <span className="font-bold">{symbol}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Direction</span>
                <span className={`font-bold ${confirmTimed === 'up' ? 'text-[#26B784]' : 'text-[#F53250]'}`}>
                  {confirmTimed === 'up' ? 'Buy Up' : 'Buy Down'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Duration</span>
                <span className="font-num font-semibold">{duration} Seconds</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Practice Stake</span>
                <span className="font-num font-semibold">{Number(stakeAmount).toFixed(2)} USDT</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Current Quote</span>
                <span className="font-num font-semibold">
                  {livePrice?.toFixed(pricePrecision) ?? '—'}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2 text-[11px] text-[#8C929B]">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                Paper trading only. Settlement is computed automatically by the backend server at expiration using live external market data.
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmTimed(null)}
                className="h-11 rounded-xl border border-neutral-300 dark:border-neutral-700 font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => executeTimedOrder(confirmTimed)}
                className="h-11 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
              >
                {submitting ? 'Opening...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trading Pair Selector Modal */}
      {pairPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#14181F] w-full sm:max-w-md sm:rounded-3xl rounded-t-3xl max-h-[80vh] flex flex-col p-5">
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display font-bold text-base">Select Trading Pair</h3>
              <button type="button" onClick={() => setPairPickerOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={pairSearch}
              onChange={(e) => setPairSearch(e.target.value)}
              placeholder="Search pair..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm mb-3 focus:outline-none"
            />
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {markets
                .filter(
                  (m) =>
                    m.symbol.toLowerCase().includes(pairSearch.toLowerCase()) ||
                    m.name.toLowerCase().includes(pairSearch.toLowerCase())
                )
                .map((m) => (
                  <button
                    key={m.symbol}
                    type="button"
                    onClick={() => {
                      setPairPickerOpen(false);
                      navigate(`/trade/${encodeURIComponent(m.symbol)}`);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11]"
                  >
                    <div className="flex items-center gap-2.5">
                      <AssetIcon baseAsset={m.baseAsset} size={30} />
                      <div className="text-left">
                        <div className="font-display font-bold text-sm">{m.symbol}</div>
                        <div className="text-[11px] text-[#8C929B]">{m.name}</div>
                      </div>
                    </div>
                    <div className="text-right font-num text-xs">
                      <div className="font-bold">
                        {m.lastPrice != null ? m.lastPrice.toFixed(m.pricePrecision) : '—'}
                      </div>
                      <div
                        className={
                          (m.change24h ?? 0) >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
                        }
                      >
                        {m.change24h != null ? `${m.change24h >= 0 ? '+' : ''}${m.change24h.toFixed(2)}%` : ''}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Server-Synced Countdown Modal (Ref 2) */}
      <CountdownModal
        position={activeCountdownPos}
        livePrice={
          activeCountdownPos
            ? markets.find((m) => m.symbol === activeCountdownPos.symbol)?.lastPrice ?? null
            : null
        }
        onClose={() => setActiveCountdownId(null)}
        onRefreshPositions={loadTradingData}
      />
    </div>
  );
}
