import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ClipboardList, Lock, PlusCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

export function DepositPage() {
  const navigate = useNavigate();
  const { balance, isAuthenticated, refreshAccount, notify } = useApp();
  const [tab, setTab] = useState<'crypto' | 'wire' | 'provider'>('crypto');
  const [currency, setCurrency] = useState('USDT');
  const [network, setNetwork] = useState('TRC20');
  const [amount, setAmount] = useState('10000');
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRecords = () => {
    if (!isAuthenticated) return;
    apiRequest<{ deposits: any[] }>('/api/account/transactions')
      .then((res) => setRecords(res.deposits || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadRecords();
  }, [isAuthenticated]);

  const handlePracticeTopup = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/api/account/practice-credits', {
        method: 'POST',
        body: { action: 'topup', amount: Math.max(100, Number(amount) || 10000) },
      });
      await refreshAccount();
      loadRecords();
      notify('Virtual practice credits added to your paper-trading account.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to add practice credits.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-8 space-y-5">
      {/* Header matching Reference Screenshot 8 */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/account')}
          aria-label="Back to account"
          className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] flex-1 max-w-xs">
          {([
            { id: 'crypto', label: 'CRY' },
            { id: 'wire', label: 'WIRE' },
            { id: 'provider', label: 'F2F' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-2 rounded-xl text-xs font-display font-bold transition-colors ${
                tab === item.id
                  ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] shadow-xs'
                  : 'text-[#8C929B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-[#8C929B]">
          <ClipboardList className="w-4 h-4" />
        </div>
      </div>

      {/* Mandatory Transparent Paper-Trading Safeguard Banner */}
      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800 p-4 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <div className="font-bold">Real-Money Deposits Disabled (Paper-Trading Mode)</div>
          <p className="leading-relaxed">
            No real custody wallet address or payment gateway is connected. Do not send real cryptocurrency or bank transfers. Use the Practice Credit Top-Up below to add virtual paper-trading credits.
          </p>
        </div>
      </div>

      {/* Main Deposit Interface Card matching Ref 8 */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-5">
        <div>
          <div className="text-xs text-[#8C929B]">Practice Account Balance</div>
          <div className="font-num font-extrabold text-2xl sm:text-3xl mt-1">
            {balance ? `${Number(balance.availableBalance).toFixed(4)} USDT` : '0.0000 USDT'}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#8C929B] mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
            >
              <option value="USDT">USDT (Practice)</option>
              <option value="BTC">BTC (Preview Only)</option>
              <option value="ETH">ETH (Preview Only)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#8C929B] mb-1">
              {tab === 'crypto' ? 'Network' : tab === 'wire' ? 'Rail' : 'Provider'}
            </label>
            <select
              value={network}
              onChange={(e) => setNetwork(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
            >
              {tab === 'crypto' ? (
                <>
                  <option value="TRC20">TRC20 (Custody Not Connected)</option>
                  <option value="ERC20">ERC20 (Custody Not Connected)</option>
                  <option value="BTC">Bitcoin (Custody Not Connected)</option>
                </>
              ) : tab === 'wire' ? (
                <option value="SWIFT">Bank Wire (Disabled in Paper Mode)</option>
              ) : (
                <option value="PROVIDER">Authorized Payment Provider (Pending)</option>
              )}
            </select>
          </div>
        </div>

        {/* Practice QR Placeholder (Never displays a real receiving wallet address) */}
        <div className="flex flex-col items-center py-4 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-3">
          <div className="p-3 bg-white rounded-2xl opacity-75">
            <QRCodeSVG
              value="PAPER-TRADING-MODE-REAL-DEPOSITS-DISABLED-DO-NOT-SEND-FUNDS"
              size={148}
            />
          </div>
          <div className="font-num text-xs text-[#8C929B] max-w-xs">
            NO REAL RECEIVING ADDRESS — CUSTODY PROVIDER NOT INTEGRATED
          </div>
          <button
            type="button"
            disabled
            className="px-6 py-2.5 rounded-full bg-neutral-300 dark:bg-neutral-800 text-[#8C929B] text-xs font-bold inline-flex items-center gap-1.5 cursor-not-allowed"
          >
            <Lock className="w-3.5 h-3.5" />
            Copy Address Disabled
          </button>
        </div>

        {/* Practice Credit Allocation Form */}
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
          <label className="block text-xs font-semibold text-[#080808] dark:text-white">
            Add Virtual Practice Credits (USDT)
          </label>
          <input
            type="number"
            min="100"
            max="500000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Enter practice credit amount"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] font-num font-semibold text-sm"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handlePracticeTopup}
            className="w-full h-12 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{loading ? 'Allocating...' : 'Add Virtual Practice USDT'}</span>
          </button>
          <p className="text-[11px] text-[#8C929B] text-center">
            Future production deposits will verify exclusively via authorized payment-provider records or confirmed on-chain transactions—never manual screenshots.
          </p>
        </div>
      </div>

      {/* History */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-5 border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h2 className="font-display font-bold text-sm">Practice Credit & Deposit Records</h2>
        {records.length === 0 ? (
          <p className="text-xs text-[#8C929B] py-4 text-center">No records yet.</p>
        ) : (
          <div className="space-y-2">
            {records.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between text-xs py-2.5 border-b last:border-b-0 border-neutral-100 dark:border-neutral-800"
              >
                <div>
                  <div className="font-semibold">
                    {r.method.replace('_', ' ')} · {r.network}
                  </div>
                  <div className="text-[11px] text-[#8C929B] font-num">
                    {r.recordCode} · {new Date(r.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="text-right font-num">
                  <div className="font-bold text-[#26B784]">
                    +{Number(r.amount).toFixed(2)} {r.currency}
                  </div>
                  <div className="text-[10px] text-[#8C929B] capitalize">
                    {r.status.replace('_', ' ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
