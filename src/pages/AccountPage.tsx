import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Coins,
  ArrowLeftRight,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';
import type { LedgerEntry, PracticePosition } from '../types/index.ts';

export function AccountPage() {
  const navigate = useNavigate();
  const { t, user, balance, isAuthenticated, authReady, refreshAccount, notify } = useApp();

  const [tab, setTab] = useState<'perpetual' | 'delivery' | 'usdt_m' | 'ledger'>('perpetual');
  const [positions, setPositions] = useState<PracticePosition[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditAmount, setCreditAmount] = useState('10000');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    Promise.all([
      apiRequest<{ positions: PracticePosition[] }>('/api/practice/positions'),
      apiRequest<{ ledger: LedgerEntry[] }>('/api/account/transactions'),
    ])
      .then(([pRes, tRes]) => {
        setPositions(pRes.positions);
        setLedger(tRes.ledger);
      })
      .catch(() => {});
  }, [isAuthenticated, balance]);

  const handlePracticeCreditAction = async (action: 'topup' | 'reset') => {
    setSubmitting(true);
    try {
      await apiRequest('/api/account/practice-credits', {
        method: 'POST',
        body: action === 'reset' ? { action } : { action, amount: Number(creditAmount) },
      });
      await refreshAccount();
      setCreditModalOpen(false);
      notify(
        action === 'reset'
          ? 'Practice USDT balance reset to 100,000.00 USDT.'
          : `Added ${Number(creditAmount).toLocaleString()} virtual USDT practice credits.`,
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Unable to update practice credits.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-4xl mx-auto p-8 text-center text-sm text-[#8C929B]">
        Loading account...
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <div className="bg-white dark:bg-[#14181F] rounded-3xl p-8 border border-neutral-200 dark:border-neutral-800 space-y-4">
          <h1 className="font-display font-bold text-2xl">Sign In to Your Practice Desk</h1>
          <p className="text-xs text-[#8C929B] leading-relaxed">
            Every account receives an isolated PostgreSQL wallet with 100,000.00 USDT in virtual paper-trading credits, full position history, and immutable ledger tracking.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="h-12 rounded-xl border border-neutral-300 dark:border-neutral-700 font-display font-bold text-sm"
            >
              Register
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unrealized = Number(balance?.unrealizedPnl ?? 0);
  const realized = Number(balance?.realizedPnl ?? 0);
  const profitPct = balance?.profitPercent ?? 0;
  const filteredPositions = positions.filter((p) => p.contractType === tab);

  return (
    <div className="w-full max-w-5xl mx-auto pb-8">
      {/* Yellow Header + Black Asset Summary Card matching Reference Screenshot 7 */}
      <div className="bg-[#FFD500] px-4 sm:px-6 lg:px-8 pt-5 pb-10 lg:rounded-b-3xl text-[#080808]">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#080808] text-[#FFD500] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
              {user.displayName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-base truncate">{user.maskedEmail}</div>
              <div className="font-num text-xs font-semibold opacity-80">
                UID: {user.accountNumber} · Paper Account
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            aria-label="Account settings"
            className="w-10 h-10 rounded-full bg-black/10 hover:bg-black/15 flex items-center justify-center transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* Signature Black Asset Card */}
        <div className="rounded-3xl bg-[#080808] text-white p-5 sm:p-6 shadow-xl space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs text-[#8C929B]">{t('total_assets')}</div>
              <div className="font-num font-bold text-3xl sm:text-4xl mt-1 tracking-tight">
                {balance ? Number(balance.totalAssets).toLocaleString(undefined, { minimumFractionDigits: 2 }) : '0.00'}
              </div>
              <div className="font-num text-xs text-[#8C929B] mt-1">
                ≈ {balance ? Number(balance.totalAssets).toFixed(2) : '0.00'} USD (Virtual Practice Credits)
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreditModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-xs whitespace-nowrap"
            >
              Manage Practice Credits
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
            <div>
              <div className="text-[11px] text-[#8C929B]">{t('unrealized_pnl')}</div>
              <div
                className={`font-num text-sm font-bold mt-0.5 ${
                  unrealized >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
                }`}
              >
                {unrealized >= 0 ? '+' : ''}
                {unrealized.toFixed(2)} USDT
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8C929B]">{t('profit_ratio')}</div>
              <div
                className={`font-num text-sm font-bold mt-0.5 ${
                  profitPct >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
                }`}
              >
                {profitPct >= 0 ? '+' : ''}
                {profitPct.toFixed(2)}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8C929B]">{t('open_count')}</div>
              <div className="font-num text-sm font-bold mt-0.5">
                {balance?.openPositionCount ?? 0}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/10 text-xs">
            <div>
              <span className="text-[#8C929B] block text-[11px]">Available</span>
              <span className="font-num font-semibold">{balance?.availableBalance ?? '0.00'} USDT</span>
            </div>
            <div>
              <span className="text-[#8C929B] block text-[11px]">Reserved Margin</span>
              <span className="font-num font-semibold">{balance?.reservedMargin ?? '0.00'} USDT</span>
            </div>
            <div>
              <span className="text-[#8C929B] block text-[11px]">Realized P&L</span>
              <span className={`font-num font-semibold ${realized >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'}`}>
                {realized >= 0 ? '+' : ''}
                {realized.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Rounded White Body Container overlapping slightly */}
      <div className="-mt-4 bg-[#F5F6F8] dark:bg-[#0B0E11] rounded-t-3xl px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* 4 Quick-Access Buttons matching Ref 7 */}
        <div className="grid grid-cols-4 gap-3 bg-white dark:bg-[#14181F] rounded-2xl p-4 border border-neutral-200/70 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => navigate('/deposit')}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11] transition-colors"
          >
            <ArrowDownCircle className="w-7 h-7 text-[#080808] dark:text-[#FFD500]" />
            <span className="text-xs font-medium whitespace-nowrap">{t('deposit')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/withdraw')}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11] transition-colors"
          >
            <ArrowUpCircle className="w-7 h-7 text-[#080808] dark:text-[#FFD500]" />
            <span className="text-xs font-medium whitespace-nowrap">{t('withdraw')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCreditModalOpen(true)}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11] transition-colors"
          >
            <Coins className="w-7 h-7 text-[#080808] dark:text-[#FFD500]" />
            <span className="text-xs font-medium whitespace-nowrap">{t('buy_crypto')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/finance?tab=convert')}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11] transition-colors"
          >
            <ArrowLeftRight className="w-7 h-7 text-[#080808] dark:text-[#FFD500]" />
            <span className="text-xs font-medium whitespace-nowrap">{t('convert')}</span>
          </button>
        </div>

        {/* Multi-Asset Practice Wallets strip (if user converted into BTC/ETH/etc.) */}
        {balance && balance.wallets.length > 1 && (
          <div className="bg-white dark:bg-[#14181F] rounded-2xl p-4 border border-neutral-200/70 dark:border-neutral-800">
            <h2 className="font-display font-bold text-sm mb-3">Practice Asset Balances</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {balance.wallets.map((w) => (
                <div
                  key={w.currency}
                  className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3 font-num"
                >
                  <div className="text-xs text-[#8C929B] font-sans font-semibold">{w.currency}</div>
                  <div className="text-sm font-bold mt-0.5">{Number(w.availableBalance).toFixed(4)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* History Tabs matching Ref 7 */}
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F]">
            {([
              { id: 'perpetual', label: t('contract_perpetual') },
              { id: 'delivery', label: t('contract_delivery') },
              { id: 'usdt_m', label: t('contract_usdt') },
              { id: 'ledger', label: 'Ledger' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-2 px-2 rounded-xl text-xs font-display transition-colors whitespace-nowrap truncate ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] font-bold shadow-xs'
                    : 'text-[#8C929B]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'ledger' ? (
            <div className="space-y-2.5">
              {ledger.length === 0 ? (
                <p className="text-xs text-[#8C929B] text-center py-8">No ledger entries yet.</p>
              ) : (
                ledger.map((entry) => {
                  const amt = Number(entry.amount);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl bg-white dark:bg-[#14181F] p-4 border border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#080808] dark:text-white truncate">
                          {entry.description}
                        </div>
                        <div className="text-[11px] text-[#8C929B] font-num mt-0.5">
                          {entry.referenceId} · {new Date(entry.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right font-num shrink-0">
                        <div className={`font-bold ${amt >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'}`}>
                          {amt >= 0 ? '+' : ''}
                          {amt.toFixed(4)} {entry.currency}
                        </div>
                        <div className="text-[10px] text-[#8C929B]">
                          Bal: {Number(entry.balanceAfter).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : filteredPositions.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#14181F] p-10 text-center border border-neutral-200/70 dark:border-neutral-800">
              <p className="text-sm font-semibold">No {tab} practice positions yet</p>
              <button
                type="button"
                onClick={() => navigate('/trade/BTC-USDT')}
                className="mt-3 px-5 py-2 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-xs"
              >
                Open Trade Desk
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredPositions.map((pos) => (
                <div
                  key={pos.id}
                  className="rounded-2xl bg-white dark:bg-[#14181F] p-4 border border-neutral-200/70 dark:border-neutral-800 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-base">{pos.symbol}</span>
                    <span
                      className={`font-semibold uppercase ${
                        pos.direction === 'up' || pos.direction === 'long'
                          ? 'text-[#26B784]'
                          : 'text-[#F53250]'
                      }`}
                    >
                      {pos.direction}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 font-num">
                    <div>
                      <div className="text-[#8C929B] font-sans text-[11px]">Opening Price</div>
                      <div className="font-semibold text-sm">{Number(pos.entryPrice).toFixed(4)}</div>
                    </div>
                    <div>
                      <div className="text-[#8C929B] font-sans text-[11px]">Closing / Mark</div>
                      <div className="font-semibold text-sm">
                        {pos.closePrice
                          ? Number(pos.closePrice).toFixed(4)
                          : pos.currentPrice?.toFixed(4) ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8C929B] font-sans text-[11px]">Leverage / Duration</div>
                      <div className="font-semibold">
                        {pos.contractType === 'perpetual' ? `${pos.leverage}x` : `${pos.durationSeconds}s`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8C929B] font-sans text-[11px]">Quantity / P&L</div>
                      <div className="font-semibold">
                        {Number(pos.quantity).toFixed(4)} ·{' '}
                        <span
                          className={
                            Number(pos.realizedPnl) >= 0 ? 'text-[#26B784]' : 'text-[#F53250]'
                          }
                        >
                          {Number(pos.realizedPnl) >= 0 ? '+' : ''}
                          {Number(pos.realizedPnl).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Practice Credit Management Modal */}
      {creditModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14181F] rounded-3xl w-full max-w-md p-6 space-y-4 border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Practice Credit Management</h3>
              <button type="button" onClick={() => setCreditModalOpen(false)}>
                <X className="w-5 h-5 text-[#8C929B]" />
              </button>
            </div>
            <p className="text-xs text-[#8C929B] leading-relaxed">
              Practice credits are non-withdrawable virtual USDT balances used strictly for paper-trading simulation. Every adjustment is logged to your immutable account ledger.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#8C929B] mb-1.5">
                Add Virtual Practice USDT (100 – 500,000)
              </label>
              <input
                type="number"
                min="100"
                max="500000"
                step="100"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] font-num font-bold text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePracticeCreditAction('reset')}
                className="h-11 rounded-xl border border-neutral-300 dark:border-neutral-700 font-semibold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset to 100,000
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePracticeCreditAction('topup')}
                className="h-11 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-xs"
              >
                Add Practice Credits
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
