import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ClipboardList, Lock } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const WITHDRAW_COUNTRIES = [
  { code: 'KH', name: 'Cambodia (KHQR / Bakong)' },
  { code: 'TH', name: 'Thailand' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'US', name: 'United States' },
];

export function WithdrawPage() {
  const navigate = useNavigate();
  const { balance, user, isAuthenticated, refreshAccount, notify } = useApp();

  const [tab, setTab] = useState<'usdt_trc20' | 'local_bank'>('usdt_trc20');
  const [country, setCountry] = useState('KH');
  const [bankCode, setBankCode] = useState('ABA');
  const [accountName, setAccountName] = useState('');
  const [amount, setAmount] = useState('');
  const [address, setAddress] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [whitelist, setWhitelist] = useState<any[]>([]);
  const [pmInfo, setPmInfo] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = () => {
    if (!isAuthenticated) return;
    apiRequest<{ withdrawals: any[] }>('/api/account/transactions')
      .then((res) => setHistory(res.withdrawals || []))
      .catch(() => {});
    apiRequest<{ addresses: any[] }>('/api/account/whitelist')
      .then((res) => setWhitelist(res.addresses || []))
      .catch(() => {});
    apiRequest('/api/account/payment-methods')
      .then((res) => setPmInfo(res))
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, [isAuthenticated]);

  const available = Number(balance?.availableBalance ?? 0);
  const amtNum = Math.max(0, Number(amount) || 0);
  const activeCfg = pmInfo?.methods?.find((m: any) => m.methodCode === tab);
  const feePct = activeCfg ? Number(activeCfg.withdrawalFeePercent) / 100 : 0.005;
  const flatFee = activeCfg ? Number(activeCfg.withdrawalFlatFee) : 0;
  const fee = amtNum * feePct + (amtNum > 0 ? flatFee : 0);
  const netReceive = Math.max(0, amtNum - fee);
  const methodReady =
    tab === 'usdt_trc20'
      ? Boolean(pmInfo?.usdtTrc20ProviderConnected)
      : Boolean(pmInfo?.localBankProviderConnected);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amtNum < Number(activeCfg?.minWithdrawal || 10)) {
      notify(`Minimum amount is ${Number(activeCfg?.minWithdrawal || 10)} USDT.`, 'error');
      return;
    }
    if (tab === 'usdt_trc20' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address.trim())) {
      notify('Enter a valid TRC20 address (starts with T, 34 characters).', 'error');
      return;
    }
    if (!methodReady) {
      setConfirmOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/account/withdrawals', {
        method: 'POST',
        body: {
          method: tab,
          currency: 'USDT',
          network: tab === 'usdt_trc20' ? 'TRC20' : `BANK-${country}`,
          country: tab === 'local_bank' ? country : 'GLOBAL',
          bankCode: tab === 'local_bank' ? bankCode : '',
          accountName: tab === 'local_bank' ? accountName : '',
          amount: amtNum,
          destinationAddress: address.trim(),
          totpCode: user?.twoFactorEnabled ? totpCode : undefined,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setAmount('');
      setAddress('');
      setTotpCode('');
      await refreshAccount();
      loadData();
      notify('Withdrawal request submitted (Pending review).', 'success');
    } catch (err: any) {
      if (err?.data?.mode === 'paper_only') {
        setConfirmOpen(true);
      } else {
        notify(err?.message || 'Withdrawal request failed.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cambodiaBanks = pmInfo?.cambodiaBanks || [
    { code: 'KHQR_BAKONG', name: 'KHQR / Bakong (NBC)' },
    { code: 'ABA', name: 'ABA Bank' },
    { code: 'ACLEDA', name: 'ACLEDA Bank' },
    { code: 'CANADIA', name: 'Canadia Bank' },
    { code: 'WING', name: 'Wing Bank' },
    { code: 'SATHAPANA', name: 'Sathapana Bank' },
    { code: 'PRINCE', name: 'Prince Bank' },
  ];

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-8 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/account')}
          aria-label="Back to account"
          className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] flex-1 max-w-[260px]">
          <button
            type="button"
            onClick={() => setTab('usdt_trc20')}
            className={`py-2 rounded-xl text-xs font-display font-bold transition-colors ${
              tab === 'usdt_trc20'
                ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] shadow-xs'
                : 'text-[#8C929B]'
            }`}
          >
            USDT (TRC20)
          </button>
          <button
            type="button"
            onClick={() => setTab('local_bank')}
            className={`py-2 rounded-xl text-xs font-display font-bold transition-colors ${
              tab === 'local_bank'
                ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] shadow-xs'
                : 'text-[#8C929B]'
            }`}
          >
            Local Bank
          </button>
        </div>

        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-[#8C929B]">
          <ClipboardList className="w-4 h-4" />
        </div>
      </div>

      {/* Restriction Notice */}
      <div className="rounded-2xl bg-[#F53250]/10 border border-[#F53250]/30 p-4 flex items-start gap-3 text-xs text-[#F53250]">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">
            {methodReady ? 'Authorized Withdrawal Provider Active' : 'Real Withdrawals Disabled (Paper-Trading Account)'}
          </div>
          <p className="text-[#080808] dark:text-neutral-200 leading-relaxed">
            {methodReady
              ? 'Withdrawals require balance verification, limits enforcement, and 2FA security verification when enabled.'
              : 'Your balance consists strictly of non-withdrawable virtual practice credits. Real cryptocurrency and bank withdrawals remain disabled until authorized custody and regulatory controls are completed.'}
          </p>
        </div>
      </div>

      {/* Withdrawal Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-4"
      >
        <div>
          <div className="text-xs text-[#8C929B]">
            {methodReady ? 'Available Balance' : 'Practice Balance (Non-Withdrawable)'}
          </div>
          <div className="font-num font-extrabold text-2xl sm:text-3xl mt-1">
            {available.toFixed(4)} USDT
          </div>
        </div>

        {tab === 'local_bank' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#8C929B] mb-1">Country (Cambodia Prioritized)</label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
              >
                {WITHDRAW_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#8C929B] mb-1">Receiving Bank</label>
              <select
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
              >
                {country === 'KH'
                  ? cambodiaBanks.map((b: any) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))
                  : <option value="LOCAL_BANK">Local Bank Account</option>}
              </select>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs flex items-center justify-between">
            <span className="text-[#8C929B]">Network</span>
            <span className="font-bold">TRON (TRC20)</span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#8C929B]">
              Minimum amount: {Number(activeCfg?.minWithdrawal || 10)} USDT
            </span>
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
            placeholder="Enter withdrawal amount"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] font-num text-sm focus:outline-none"
          />
        </div>

        {tab === 'local_bank' && (
          <input
            type="text"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Beneficiary Account Holder Name"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm focus:outline-none"
          />
        )}

        <div className="space-y-2">
          {tab === 'usdt_trc20' && whitelist.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) setAddress(e.target.value);
              }}
              className="w-full px-3.5 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs text-[#8C929B]"
            >
              <option value="">Select from whitelisted addresses...</option>
              {whitelist.map((w) => (
                <option key={w.id} value={w.address}>
                  {w.currency} ({w.network}) {w.label ? `- ${w.label}` : ''} · {w.address}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={
              tab === 'usdt_trc20'
                ? 'USDT TRC20 receiving address (starts with T...)'
                : 'Receiving bank account number / IBAN...'
            }
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm focus:outline-none"
          />
        </div>

        {methodReady && user?.twoFactorEnabled && (
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit 2FA authenticator code"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-[#FFD500] font-num text-sm focus:outline-none"
          />
        )}

        <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-sm">
          <div className="flex justify-between">
            <span className="text-[#8C929B]">Estimated Receiving Amount</span>
            <span className="font-num font-bold">{netReceive.toFixed(4)} USDT</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C929B]">Network / Provider Fee</span>
            <span className="font-num font-semibold">{fee.toFixed(4)} USDT</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={`w-full h-12 rounded-full font-display font-bold text-sm inline-flex items-center justify-center gap-2 ${
            methodReady
              ? 'bg-[#FFD500] hover:bg-[#f0c800] text-[#080808]'
              : 'bg-[#FFD500]/60 text-[#080808]'
          }`}
        >
          {!methodReady && <Lock className="w-4 h-4" />}
          <span>
            {submitting
              ? 'Submitting...'
              : methodReady
              ? 'Submit Withdrawal Request'
              : 'Preview Withdrawal (Disabled in Paper Mode)'}
          </span>
        </button>
      </form>

      {/* Withdrawal History */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-5 border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h2 className="font-display font-bold text-sm">Withdrawal Status Log</h2>
        <div className="text-[11px] text-[#8C929B]">
          Statuses: Pending · Processing · Completed · Rejected · Cancelled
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
                    {w.currency} ({w.network}) {w.bankCode ? `· ${w.bankCode}` : ''}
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

      {/* Paper-Mode Block Modal */}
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
