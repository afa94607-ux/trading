import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ClipboardList, Lock, PlusCircle, Copy, Building2, AlertTriangle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const DEPOSIT_COUNTRIES = [
  { code: 'KH', name: 'Cambodia (KHQR / Bakong)' },
  { code: 'TH', name: 'Thailand' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'US', name: 'United States' },
];

export function DepositPage() {
  const navigate = useNavigate();
  const { balance, isAuthenticated, user, refreshAccount, notify } = useApp();
  const [tab, setTab] = useState<'usdt_trc20' | 'local_bank'>('local_bank');
  const [country, setCountry] = useState('KH');
  const [bankCode, setBankCode] = useState('KHQR_BAKONG');
  const [amount, setAmount] = useState('100');
  const [txReference, setTxReference] = useState('');
  const [proofRef, setProofRef] = useState('');
  const [practiceAmount, setPracticeAmount] = useState('10000');
  const [records, setRecords] = useState<any[]>([]);
  const [pmInfo, setPmInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const loadData = () => {
    if (!isAuthenticated) return;
    apiRequest<{ deposits: any[] }>('/api/account/transactions')
      .then((res) => setRecords(res.deposits || []))
      .catch(() => {});
    apiRequest('/api/account/payment-methods')
      .then((res) => setPmInfo(res))
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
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
        body: { action: 'topup', amount: Math.max(100, Number(practiceAmount) || 10000) },
      });
      await refreshAccount();
      loadData();
      notify('Virtual practice credits added to your paper-trading account.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to add practice credits.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRealDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/api/account/deposits', {
        method: 'POST',
        body: {
          method: tab,
          country: tab === 'local_bank' ? country : 'GLOBAL',
          bankCode: tab === 'local_bank' ? bankCode : '',
          amount: Number(amount),
          txReference: txReference.trim(),
          proofRef: proofRef.trim(),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setTxReference('');
      setProofRef('');
      loadData();
      notify('Deposit submitted for backend verification (Pending).', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to submit deposit.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const trc20Cfg = pmInfo?.methods?.find((m: any) => m.methodCode === 'usdt_trc20');
  const bankCfg = pmInfo?.methods?.find((m: any) => m.methodCode === 'local_bank');
  const localBankReady = Boolean(pmInfo?.localBankProviderConnected);
  const trc20Ready = Boolean(pmInfo?.usdtTrc20ProviderConnected && pmInfo?.usdtTrc20Address);
  const cambodiaBanks = pmInfo?.cambodiaBanks || [
    { code: 'KHQR_BAKONG', name: 'KHQR / Bakong (NBC)', supportedByProvider: false },
    { code: 'ABA', name: 'ABA Bank', supportedByProvider: false },
    { code: 'ACLEDA', name: 'ACLEDA Bank', supportedByProvider: false },
    { code: 'CANADIA', name: 'Canadia Bank', supportedByProvider: false },
    { code: 'WING', name: 'Wing Bank', supportedByProvider: false },
    { code: 'SATHAPANA', name: 'Sathapana Bank', supportedByProvider: false },
    { code: 'PRINCE', name: 'Prince Bank', supportedByProvider: false },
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

        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] flex-1 max-w-xs">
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
        </div>

        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-[#8C929B]">
          <ClipboardList className="w-4 h-4" />
        </div>
      </div>

      {/* Paper-Trading Safeguard Banner */}
      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800 p-4 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <div className="font-bold">
            {pmInfo?.practiceModeOnly !== false
              ? 'Real-Money Deposits Disabled (Paper-Trading Mode)'
              : pmInfo?.sandboxMode
              ? 'Payment Provider Sandbox Mode Active'
              : 'Verified Payment Provider Connected'}
          </div>
          <p className="leading-relaxed">
            {pmInfo?.practiceModeOnly !== false
              ? 'No real custody wallet address or licensed payment gateway is connected. Do not send real cryptocurrency or bank transfers. Use the Practice Credit Top-Up below to add virtual paper-trading credits.'
              : 'All deposits are verified strictly through the backend payment provider API or authorized reconciliation before crediting.'}
          </p>
        </div>
      </div>

      {/* Main Deposit Card */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-[#8C929B]">Practice Account Balance</div>
            <div className="font-num font-extrabold text-2xl sm:text-3xl mt-1">
              {balance ? `${Number(balance.availableBalance).toFixed(4)} USDT` : '0.0000 USDT'}
            </div>
          </div>
          {user?.country && (
            <span className="px-2.5 py-1 rounded-full bg-[#F5F6F8] dark:bg-[#0B0E11] text-[11px] font-semibold text-[#8C929B]">
              Region: {user.country}
            </span>
          )}
        </div>

        {tab === 'local_bank' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#8C929B] mb-1">Country (Cambodia Prioritized)</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
                >
                  {DEPOSIT_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#8C929B] mb-1">Participating Bank / Rail</label>
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
                >
                  {country === 'KH' ? (
                    cambodiaBanks.map((b: any) => (
                      <option key={b.code} value={b.code}>
                        {b.name} {b.supportedByProvider ? '(Connected)' : '(Provider Pending)'}
                      </option>
                    ))
                  ) : (
                    <option value="LOCAL_BANK">Local Bank Transfer ({localBankReady ? 'Connected' : 'Provider Pending'})</option>
                  )}
                </select>
              </div>
            </div>

            {country === 'KH' && (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#FFD500]" />
                    Cambodia KHQR / Bakong Participating Banks
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${localBankReady ? 'bg-[#26B784]/15 text-[#26B784]' : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'}`}>
                    {localBankReady ? 'Provider Connected' : 'Awaiting Licensed Provider'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cambodiaBanks.map((b: any) => (
                    <span
                      key={b.code}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium"
                    >
                      {b.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {!localBankReady ? (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-center space-y-2">
                <Lock className="w-5 h-5 mx-auto text-[#8C929B]" />
                <div className="text-xs font-semibold">No Fake Bank Account or KHQR Displayed</div>
                <p className="text-[11px] text-[#8C929B]">
                  {bankCfg?.instructionsText || 'Cambodia KHQR/Bakong & local bank transfers remain disabled until a licensed payment provider is connected.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleRealDepositSubmit} className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="number"
                    required
                    min={Number(bankCfg?.minDeposit || 10)}
                    max={Number(bankCfg?.maxDeposit || 50000)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Deposit amount (USDT)"
                    className="px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-num"
                  />
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={txReference}
                    onChange={(e) => setTxReference(e.target.value)}
                    placeholder="Bank / KHQR transaction reference"
                    className="px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                  />
                </div>
                <input
                  type="text"
                  value={proofRef}
                  onChange={(e) => setProofRef(e.target.value)}
                  placeholder="Optional payment proof reference"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 rounded-xl bg-[#080808] dark:bg-white text-white dark:text-[#080808] font-display font-bold text-xs"
                >
                  Submit Bank Deposit for Verification
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Network</div>
                <div className="font-bold mt-0.5">TRON (TRC20)</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Min Deposit</div>
                <div className="font-num font-bold mt-0.5">{Number(trc20Cfg?.minDeposit || 10)} USDT</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Confirmations</div>
                <div className="font-num font-bold mt-0.5">{trc20Cfg?.confirmationsRequired || 19} blocks</div>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex items-start gap-2 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Send only <strong>USDT</strong> on the <strong>TRC20</strong> network. Sending other tokens or using another network may result in permanent loss.</span>
            </div>

            {!trc20Ready ? (
              <div className="flex flex-col items-center py-4 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-2.5">
                <Lock className="w-5 h-5 text-[#8C929B]" />
                <div className="font-num text-xs text-[#8C929B] max-w-xs">
                  NO REAL RECEIVING ADDRESS — CUSTODY PROVIDER NOT INTEGRATED
                </div>
                <p className="text-[11px] text-[#8C929B]">
                  A QR code and deposit address are displayed only when a verified custody provider supplies a real TRC20 address.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center py-4 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-center space-y-3">
                <div className="p-3 bg-white rounded-2xl">
                  <QRCodeSVG value={pmInfo.usdtTrc20Address} size={148} />
                </div>
                <div className="font-num text-xs font-bold break-all">{pmInfo.usdtTrc20Address}</div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(pmInfo.usdtTrc20Address);
                    notify('TRC20 deposit address copied.', 'success');
                  }}
                  className="px-5 py-2 rounded-full bg-[#FFD500] text-[#080808] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy TRC20 Address
                </button>
              </div>
            )}
          </div>
        )}

        {/* Practice Credit Allocation Form (Always Preserved for Paper Trading) */}
        <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
          <label className="block text-xs font-semibold text-[#080808] dark:text-white">
            Add Virtual Practice Credits (USDT — Non-Withdrawable)
          </label>
          <input
            type="number"
            min="100"
            max="500000"
            value={practiceAmount}
            onChange={(e) => setPracticeAmount(e.target.value)}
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
        </div>
      </div>

      {/* Deposit History */}
      <div className="bg-white dark:bg-[#14181F] rounded-3xl p-5 border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h2 className="font-display font-bold text-sm">Deposit &amp; Practice Credit Records</h2>
        <div className="text-[11px] text-[#8C929B]">Statuses: Pending · Processing · Approved · Rejected</div>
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
                    {r.method.replace(/_/g, ' ')} · {r.network} {r.bankCode ? `(${r.bankCode})` : ''}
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
                    {r.status.replace(/_/g, ' ')}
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
