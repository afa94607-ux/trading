import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ClipboardList, Lock, PlusCircle, Copy, Building2, AlertTriangle, QrCode, Maximize2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const DEPOSIT_COUNTRIES = [
  { code: 'KH', name: 'Cambodia (KH)' },
  { code: 'TH', name: 'Thailand (TH)' },
  { code: 'VN', name: 'Vietnam (VN)' },
  { code: 'SG', name: 'Singapore (SG)' },
  { code: 'MY', name: 'Malaysia (MY)' },
  { code: 'US', name: 'United States (US)' },
];

export function DepositPage() {
  const navigate = useNavigate();
  const { balance, isAuthenticated, user, refreshAccount, notify } = useApp();
  const [tab, setTab] = useState<'local_bank' | 'khqr' | 'usdt_trc20'>('local_bank');
  const [country, setCountry] = useState('KH');
  const [selectedBankId, setSelectedBankId] = useState<number>(0);
  const [amount, setAmount] = useState('100');
  const [txReference, setTxReference] = useState('');
  const [proofRef, setProofRef] = useState('');
  const [receiptFileData, setReceiptFileData] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [practiceAmount, setPracticeAmount] = useState('10000');
  const [records, setRecords] = useState<any[]>([]);
  const [pmInfo, setPmInfo] = useState<any>(null);
  const [khqrZoomOpen, setKhqrZoomOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadData = (targetCountry = country) => {
    if (!isAuthenticated) return;
    apiRequest<{ deposits: any[] }>('/api/account/transactions')
      .then((res) => setRecords(res.deposits || []))
      .catch(() => {});
    apiRequest(`/api/account/payment-methods?country=${encodeURIComponent(targetCountry)}`)
      .then((res: any) => {
        setPmInfo(res);
        if (res?.activeLocalBanks?.length > 0) {
          setSelectedBankId(res.activeLocalBanks[0].id);
        } else {
          setSelectedBankId(0);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData(country);
  }, [isAuthenticated, country]);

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
      loadData(country);
      notify('Virtual practice credits added to your paper-trading account.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to add practice credits.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const activeBanks = pmInfo?.activeLocalBanks || [];
  const selectedBank = activeBanks.find((b: any) => b.id === selectedBankId) || activeBanks[0] || null;
  const activeKhqr = pmInfo?.activeKhqr || null;
  const activeUsdt = pmInfo?.activeUsdtTrc20 || null;
  const trc20Address = pmInfo?.usdtTrc20Address || activeUsdt?.receivingAddress || null;
  const trc20Ready = Boolean(trc20Address && (activeUsdt || pmInfo?.usdtTrc20ProviderConnected));
  const localBankReady = activeBanks.length > 0 || Boolean(pmInfo?.localBankProviderConnected);
  const khqrReady = Boolean(activeKhqr?.qrImageData) || Boolean(pmInfo?.localBankProviderConnected);

  const handleRealDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    setLoading(true);
    try {
      let finalProofRef = proofRef.trim();
      if (receiptFileData) {
        const up = await apiRequest<{ receiptUrl: string }>('/api/account/receipts', {
          method: 'POST',
          body: { dataUrl: receiptFileData, fileName: receiptFileName || 'receipt.png' },
        });
        finalProofRef = up.receiptUrl;
      }
      const res = await apiRequest<{ deposit: { recordCode: string } }>('/api/account/deposits', {
        method: 'POST',
        body: {
          method: tab,
          country: tab === 'usdt_trc20' ? 'GLOBAL' : country,
          bankCode: tab === 'local_bank' && selectedBank ? selectedBank.bankName : tab === 'khqr' ? 'KHQR' : '',
          amount: Number(amount),
          txReference: txReference.trim(),
          proofRef: finalProofRef,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setTxReference('');
      setProofRef('');
      setReceiptFileData('');
      setReceiptFileName('');
      loadData(country);
      notify(`Deposit ${res.deposit.recordCode} submitted (PENDING). Balance updates after admin approval.`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to submit deposit.', 'error');
    } finally {
      setLoading(false);
    }
  };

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

        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] flex-1 max-w-sm">
          {([
            { id: 'local_bank', label: 'Local Bank' },
            { id: 'khqr', label: 'KHQR' },
            { id: 'usdt_trc20', label: 'USDT TRC20' },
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

      {/* Paper-Trading Safeguard Banner */}
      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800 p-4 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <div className="font-bold">
            {pmInfo?.practiceModeOnly !== false
              ? 'Paper-Trading Mode — Real-Money Custody Not Connected'
              : 'Verified Payment Provider Connected'}
          </div>
          <p className="leading-relaxed">
            {pmInfo?.practiceModeOnly !== false
              ? 'Deposits are only credited after verified payment confirmation or authorized administrator review. Never send funds to unconfigured methods; use Practice Credit Top-Up for virtual paper trading.'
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

        {/* A. LOCAL BANK TRANSFER */}
        {tab === 'local_bank' && (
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
              {activeBanks.length > 0 && (
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">Select Bank</label>
                  <select
                    value={selectedBank?.id || ''}
                    onChange={(e) => setSelectedBankId(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-semibold"
                  >
                    {activeBanks.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} ({b.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {selectedBank ? (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1.5 text-sm">
                    <Building2 className="w-4 h-4 text-[#FFD500]" />
                    {selectedBank.bankName}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#26B784]/15 text-[#26B784] text-[10px] font-bold">
                    Active
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div><span className="text-[#8C929B]">Account Holder:</span> <strong>{selectedBank.accountHolderName}</strong></div>
                  <div><span className="text-[#8C929B]">Account Number:</span> <strong className="font-num">{selectedBank.accountNumber}</strong></div>
                  {selectedBank.branch && <div><span className="text-[#8C929B]">Branch:</span> <strong>{selectedBank.branch}</strong></div>}
                  <div><span className="text-[#8C929B]">Limits:</span> <strong className="font-num">{Number(selectedBank.minDeposit)} – {Number(selectedBank.maxDeposit)} USDT</strong></div>
                </div>
                {selectedBank.instructions && <p className="text-[#8C929B] pt-1">{selectedBank.instructions}</p>}
                {selectedBank.qrImageData && (
                  <div className="pt-2 flex justify-center">
                    <img src={selectedBank.qrImageData} alt={selectedBank.bankName} className="w-40 h-40 object-contain rounded-xl bg-white p-2" />
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-center space-y-2">
                <Lock className="w-5 h-5 mx-auto text-[#8C929B]" />
                <div className="text-xs font-semibold">No Active Bank Account Configured for {country}</div>
                <p className="text-[11px] text-[#8C929B]">
                  Administrators can configure and activate local bank accounts in the Admin Panel under Fund Management → Local Bank Management.
                </p>
              </div>
            )}
          </div>
        )}

        {/* B. KHQR */}
        {tab === 'khqr' && (
          <div className="space-y-4">
            {activeKhqr ? (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 sm:p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold flex items-center gap-1.5 text-sm text-[#080808] dark:text-white">
                      <QrCode className="w-4 h-4 text-[#FFD500]" />
                      {activeKhqr.merchantName}
                    </div>
                    {activeKhqr.bankName && (
                      <div className="text-[11px] text-[#8C929B] mt-0.5">{activeKhqr.bankName}</div>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#26B784]/15 text-[#26B784] text-[11px] font-bold">
                    {activeKhqr.currency} · {activeKhqr.countryCode || 'KH'}
                  </span>
                </div>

                {/* Clean White Background KHQR Display (Un-cropped, No Overlays, Tap to Enlarge) */}
                <button
                  type="button"
                  onClick={() => setKhqrZoomOpen(true)}
                  className="w-full bg-white p-4 sm:p-6 rounded-2xl border border-neutral-200 flex flex-col items-center justify-center gap-3 cursor-zoom-in"
                >
                  <img
                    src={activeKhqr.qrImageData}
                    alt={`KHQR ${activeKhqr.merchantName}`}
                    className="w-full max-w-[280px] max-h-[380px] object-contain mx-auto"
                  />
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-500">
                    <Maximize2 className="w-3.5 h-3.5" />
                    Tap QR code to enlarge
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-center sm:text-left">
                  {activeKhqr.merchantAccountId && (
                    <div className="font-num text-[#8C929B]">
                      Account ID: <strong className="text-[#080808] dark:text-white">{activeKhqr.merchantAccountId}</strong>
                    </div>
                  )}
                  <div className="font-num text-[#8C929B]">
                    Limits: <strong className="text-[#080808] dark:text-white">{Number(activeKhqr.minDeposit)} – {Number(activeKhqr.maxDeposit)} {activeKhqr.currency}</strong>
                  </div>
                </div>
                {activeKhqr.instructions && (
                  <p className="text-[#8C929B] leading-relaxed">{activeKhqr.instructions}</p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-center space-y-2">
                <Lock className="w-5 h-5 mx-auto text-[#8C929B]" />
                <div className="text-xs font-semibold">KHQR Currently Inactive</div>
                <p className="text-[11px] text-[#8C929B]">
                  A genuine KHQR image has not been activated by the administrator yet.
                </p>
              </div>
            )}
          </div>
        )}

        {/* C. USDT TRC20 */}
        {tab === 'usdt_trc20' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Network</div>
                <div className="font-bold mt-0.5">USDT — TRON (TRC20)</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Min / Max</div>
                <div className="font-num font-bold mt-0.5">{Number(activeUsdt?.minDeposit || 10)} – {Number(activeUsdt?.maxDeposit || 100000)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]">
                <div className="text-[#8C929B]">Network Fee</div>
                <div className="font-num font-bold mt-0.5">{activeUsdt?.networkFee || '1.00 USDT'}</div>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex items-start gap-2 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Send only <strong>USDT</strong> on the <strong>TRON (TRC20)</strong> network. Sending on any other network may result in permanent loss.</span>
            </div>

            {!trc20Ready ? (
              <div className="flex flex-col items-center py-4 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-2.5">
                <Lock className="w-5 h-5 text-[#8C929B]" />
                <div className="font-num text-xs text-[#8C929B] max-w-xs">
                  NO REAL RECEIVING ADDRESS — CUSTODY WALLET NOT ACTIVE
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center py-4 px-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-center space-y-3">
                <div className="p-3 bg-white rounded-2xl">
                  {activeUsdt?.qrImageData ? (
                    <img src={activeUsdt.qrImageData} alt="USDT TRC20 QR" className="w-36 h-36 object-contain" />
                  ) : (
                    <QRCodeSVG value={trc20Address} size={148} />
                  )}
                </div>
                <div className="font-num text-xs font-bold break-all">{trc20Address}</div>
                {activeUsdt?.instructions && <p className="text-[11px] text-[#8C929B]">{activeUsdt.instructions}</p>}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(trc20Address);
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

        {/* Deposit Submission Form (shown only when selected method is active) */}
        {((tab === 'local_bank' && localBankReady) || (tab === 'khqr' && khqrReady) || (tab === 'usdt_trc20' && trc20Ready)) && (
          <form onSubmit={handleRealDepositSubmit} className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div className="text-xs font-bold">Submit Transaction Reference for Verification</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                required
                min={10}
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
                placeholder={tab === 'usdt_trc20' ? 'TRON TxID / Hash' : 'Bank / KHQR reference ID'}
                className="px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
              />
            </div>
            <input
              type="text"
              value={proofRef}
              onChange={(e) => setProofRef(e.target.value)}
              placeholder="Optional payment receipt note"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
            />
            <div className="text-xs text-[#8C929B]">
              <label className="block mb-1">Attach Payment Receipt (Optional — PNG, JPG, WebP)</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    notify('Receipt image must be under 5 MB.', 'error');
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    setReceiptFileData(String(reader.result || ''));
                    setReceiptFileName(file.name);
                  };
                  reader.readAsDataURL(file);
                }}
                className="text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#080808] dark:bg-white text-white dark:text-[#080808] font-display font-bold text-xs"
            >
              Submit Deposit for Verification
            </button>
          </form>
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
        <div className="text-[11px] text-[#8C929B]">Statuses: Pending · Under Review · Approved · Rejected · Completed</div>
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
                  {r.completedAt && (
                    <div className="text-[10px] text-[#26B784]">
                      Completed: {new Date(r.completedAt).toLocaleString()}
                      {r.approvedAmount ? ` (${Number(r.approvedAmount).toFixed(2)} ${r.currency})` : ''}
                    </div>
                  )}
                  {r.rejectionReason && (
                    <div className="text-[10px] text-[#F53250]">
                      Rejected: {r.rejectionReason}
                    </div>
                  )}
                </div>
                <div className="text-right font-num">
                  <div className={`font-bold ${r.status === 'rejected' ? 'text-[#F53250]' : 'text-[#26B784]'}`}>
                    +{Number(r.amount).toFixed(2)} {r.currency}
                  </div>
                  <div className="text-[10px] font-semibold uppercase text-[#8C929B]">
                    {r.status.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Full-Screen KHQR Lightbox Modal */}
      {khqrZoomOpen && activeKhqr?.qrImageData && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setKhqrZoomOpen(false)}
        >
          <div
            className="bg-white rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-[#080808]">
              <div className="font-display font-bold text-sm">{activeKhqr.merchantName}</div>
              <button
                type="button"
                onClick={() => setKhqrZoomOpen(false)}
                className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center"
                aria-label="Close enlarged QR"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={activeKhqr.qrImageData}
              alt={`KHQR ${activeKhqr.merchantName}`}
              className="w-full max-h-[75vh] object-contain mx-auto"
            />
          </div>
        </div>
      )}
    </div>
  );
}
