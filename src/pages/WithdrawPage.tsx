import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ClipboardList, Lock } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

export function WithdrawPage() {
  const navigate = useNavigate();
  const { balance, isAuthenticated, notify } = useApp();

  const [tab, setTab] = useState<'crypto' | 'bank'>('crypto');
  const [currency, setCurrency] = useState('USDT');
  const [network, setNetwork] = useState('TRC20');
  const [amount, setAmount] = useState('');
  const [address, setAddress] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiRequest<{ withdrawals: any[] }>('/api/account/transactions')
      .then((res) => setHistory(res.withdrawals || []))
      .catch(() => {});
  }, [isAuthenticated]);

  const available = Number(balance?.availableBalance ?? 0);
  const amtNum = Math.max(0, Number(amount) || 0);
  const fee = amtNum * 0.005;
  const netReceive = Math.max(0, amtNum - fee);

  const handlePreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (amtNum < 10) {
      notify('Minimum preview amount is 10 USDT.', 'error');
      return;
    }
    setConfirmOpen(true);
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-8 space-y-5">
      {/* Header matching Reference Screenshot 12 */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/account')}
          aria-label="Back to account"
          className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] flex-1 max-w-[240px]">
          <button
            type="button"
            onClick={() => setTab('crypto')}
            className={`py-2 rounded-xl text-xs font-display font-bold transition-colors ${
              tab === 'crypto'
                ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] shadow-xs'
                : 'text-[#8C929B]'
            }`}
          >
            Withdraw
          </button>
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`py-2 rounded-xl text-xs font-display font-bold transition-colors ${
              tab === 'bank'
                ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] shadow-xs'
                : 'text-[#8C929B]'
            }`}
          >
            Bank Card
          </button>
        </div>

        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-[#8C929B]">
          <ClipboardList className="w-4 h-4" />
        </div>
      </div>

      {/* Paper-Trading Restriction Notice */}
      <div className="rounded-2xl bg-[#F53250]/10 border border-[#F53250]/30 p-4 flex items-start gap-3 text-xs text-[#F53250]">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">Real Withdrawals Disabled (Paper-Trading Account)</div>
          <p className="text-[#080808] dark:text-neutral-200 leading-relaxed">
            Your balance consists strictly of non-withdrawable virtual practice credits. Real cryptocurrency and bank withdrawals remain disabled until authorized custody and regulatory controls are completed. Aurex will never request an extra fee or deposit to release account funds.
          </p>
        </div>
      </div>

      {/* Main Withdrawal Form Card matching Ref 12 */}
      <form
        onSubmit={handlePreviewSubmit}
        className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-4"
      >
        <div>
          <div className="text-xs text-[#8C929B]">Practice Balance (Non-Withdrawable)</div>
          <div className="font-num font-extrabold text-2xl sm:text-3xl mt-1">
            {available.toFixed(4)} USDT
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
              <option value="USDT">USDT</option>
              <option value="BTC">BTC</option>
              <option value="ETH">ETH</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#8C929B] mb-1">
              {tab === 'crypto' ? 'Blockchain Network' : 'Bank Settlement Rail'}
            </label>
            <select
              value={network}
              onChange={(e) => setNetwork(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
            >
              {tab === 'crypto' ? (
                <>
                  <option value="TRC20">TRC20</option>
                  <option value="ERC20">ERC20</option>
                  <option value="SOL">Solana</option>
                  <option value="BTC">Bitcoin</option>
                </>
              ) : (
                <option value="WIRE">Local / SWIFT Bank Transfer</option>
              )}
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#8C929B]">Minimum amount: 10</span>
            <button
              type="button"
              onClick={() => setAmount(available.toFixed(4))}
              className="font-semibold text-blue-600 dark:text-[#FFD500]"
            >
              All
            </button>
          </div>
          <input
            type="number"
            step="any"
            min="10"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Enter withdrawal preview amount"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] font-num text-sm focus:outline-none"
          />
        </div>

        <div>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={tab === 'crypto' ? 'Receiving address (preview only)...' : 'Bank IBAN / Account reference...'}
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm focus:outline-none"
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-sm">
          <div className="flex justify-between">
            <span className="text-[#8C929B]">Estimated Receiving Amount</span>
            <span className="font-num font-bold">{netReceive.toFixed(4)} {currency}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C929B]">Network Fee Rate</span>
            <span className="font-num font-semibold">0.5% ({fee.toFixed(4)} {currency})</span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3.5 text-xs text-[#8C929B] space-y-1.5 leading-relaxed">
          <p>Future live withdrawals require account 2FA authorization, address format validation, and transparent network fees deducted directly from the withdrawal amount.</p>
          <p>Do not transfer cryptocurrency to unverified third parties.</p>
        </div>

        <button
          type="submit"
          className="w-full h-12 rounded-full bg-[#FFD500]/60 text-[#080808] font-display font-bold text-sm inline-flex items-center justify-center gap-2"
        >
          <Lock className="w-4 h-4" />
          <span>Preview Withdrawal (Disabled in Paper Mode)</span>
        </button>
      </form>

      {/* Withdrawal History */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-5 border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h2 className="font-display font-bold text-sm">Withdrawal Status Log</h2>
        <div className="flex flex-wrap gap-3 text-[11px] text-[#8C929B]">
          <span>Statuses: Pending · Processing · Completed · Failed · Cancelled</span>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-[#8C929B] py-4 text-center">No withdrawal records.</p>
        ) : (
          <div className="space-y-2">
            {history.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between text-xs py-2.5 border-b last:border-b-0 border-neutral-100 dark:border-neutral-800"
              >
                <div>
                  <div className="font-semibold">
                    {w.currency} ({w.network})
                  </div>
                  <div className="text-[11px] text-[#8C929B] font-num">{w.recordCode}</div>
                </div>
                <div className="text-right font-num">
                  <div className="font-bold">{Number(w.amount).toFixed(2)}</div>
                  <div className="text-[10px] text-[#8C929B] capitalize">{w.status}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal clearly explaining Paper-Mode Block */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14181F] rounded-3xl w-full max-w-sm p-6 space-y-4 border border-neutral-200 dark:border-neutral-800">
            <h3 className="font-display font-bold text-lg">Withdrawal Unavailable</h3>
            <p className="text-xs text-[#8C929B] leading-relaxed">
              This account operates in transparent paper-trading mode. Practice balances cannot be withdrawn to external blockchain addresses or bank accounts.
            </p>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="w-full h-11 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
