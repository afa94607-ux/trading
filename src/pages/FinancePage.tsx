import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calculator,
  Sparkles,
  RefreshCw,
  Upload,
  Download,
  Info,
  FileText,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const LOAN_DURATIONS = [7, 15, 30, 60, 90] as const;
const CONVERT_ASSETS = ['USDT', 'BTC', 'ETH', 'SOL', 'DOGE', 'XRP', 'BNB', 'ADA', 'TRX', 'XAU', 'XAG'];

interface LoanResult {
  principal: string;
  currency: string;
  days: number;
  dailyRatePercent: number;
  annualizedRatePercent: number;
  dailyInterest: string;
  totalInterest: string;
  totalRepayment: string;
  disclosure: string;
  schedule: Array<{
    installment: number;
    dayOffset: number;
    principal: string;
    interest: string;
    totalDue: string;
    remainingPrincipal: string;
  }>;
}

interface ConversionPreview {
  fromCurrency: string;
  toCurrency: string;
  amount: string;
  exchangeRate: string;
  feePercent: number;
  feeAmount: string;
  estimatedReceive: string;
  rateSource: string;
  updatedAt: string;
}

export function FinancePage() {
  const [params, setParams] = useSearchParams();
  const initialTab =
    params.get('tab') === 'convert'
      ? 'convert'
      : params.get('tab') === 'studio'
      ? 'studio'
      : 'loan';

  const { t, balance, isAuthenticated, refreshAccount, notify } = useApp();
  const [tab, setTab] = useState<'loan' | 'convert' | 'studio'>(initialTab);

  // Loan calculator state (Ref 6)
  const [loanAmount, setLoanAmount] = useState('10000');
  const [loanCurrency, setLoanCurrency] = useState<'USDT' | 'USDC' | 'BTC' | 'ETH'>('USDT');
  const [loanDays, setLoanDays] = useState<(typeof LOAN_DURATIONS)[number]>(90);
  const [agreeLoan, setAgreeLoan] = useState(false);
  const [loanResult, setLoanResult] = useState<LoanResult | null>(null);
  const [loanLoading, setLoanLoading] = useState(false);

  // Conversion state
  const [fromCur, setFromCur] = useState('USDT');
  const [toCur, setToCur] = useState('BTC');
  const [convAmount, setConvAmount] = useState('1000');
  const [preview, setPreview] = useState<ConversionPreview | null>(null);
  const [convLoading, setConvLoading] = useState(false);
  const [convExecuting, setConvExecuting] = useState(false);

  // Image studio state (gemini-nano-banana-2.1)
  const [studioPrompt, setStudioPrompt] = useState('');
  const [studioAspect, setStudioAspect] = useState<'1:1' | '4:3' | '16:9' | '9:16'>('1:1');
  const [studioSize, setStudioSize] = useState<'1K' | '2K'>('1K');
  const [sourceImage, setSourceImage] = useState<{ base64: string; mime: string; preview: string } | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState('');

  useEffect(() => {
    const q = params.get('tab');
    if (q === 'convert' || q === 'studio' || q === 'loan') setTab(q);
  }, [params]);

  const switchTab = (next: 'loan' | 'convert' | 'studio') => {
    setTab(next);
    setParams({ tab: next });
  };

  const runLoanCalculation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const amt = Number(loanAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('Enter a valid loan amount greater than zero.', 'error');
      return;
    }
    setLoanLoading(true);
    try {
      const res = await apiRequest<LoanResult>('/api/finance/loan-calculator', {
        method: 'POST',
        auth: false,
        body: { amount: amt, currency: loanCurrency, days: loanDays },
      });
      setLoanResult(res);
    } catch (err: any) {
      notify(err?.message || 'Unable to compute loan schedule.', 'error');
    } finally {
      setLoanLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'loan') {
      runLoanCalculation();
    }
  }, [loanDays, loanCurrency]);

  const fetchConversionPreview = async () => {
    const amt = Number(convAmount);
    if (!Number.isFinite(amt) || amt <= 0 || fromCur === toCur) {
      setPreview(null);
      return;
    }
    setConvLoading(true);
    try {
      const res = await apiRequest<ConversionPreview>('/api/finance/conversion-preview', {
        method: 'POST',
        auth: false,
        body: { fromCurrency: fromCur, toCurrency: toCur, amount: amt },
      });
      setPreview(res);
    } catch (err: any) {
      setPreview(null);
      notify(err?.message || 'Live exchange rate unavailable.', 'error');
    } finally {
      setConvLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'convert') {
      const timer = setTimeout(fetchConversionPreview, 300);
      return () => clearTimeout(timer);
    }
  }, [tab, fromCur, toCur, convAmount]);

  const handleExecuteConversion = async () => {
    if (!isAuthenticated) {
      notify('Please sign in to perform practice currency conversions.', 'info');
      return;
    }
    setConvExecuting(true);
    try {
      const res = await apiRequest<{ receivedAmount: string; toCurrency: string }>(
        '/api/finance/conversion-execute',
        {
          method: 'POST',
          body: { fromCurrency: fromCur, toCurrency: toCur, amount: Number(convAmount) },
        }
      );
      await refreshAccount();
      notify(
        `Practice conversion completed: +${Number(res.receivedAmount).toFixed(6)} ${res.toCurrency}`,
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Practice conversion failed.', 'error');
    } finally {
      setConvExecuting(false);
    }
  };

  const handleStudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const [meta, b64] = dataUrl.split(',');
      const mime = meta.match(/data:(.*?);/)?.[1] || file.type || 'image/png';
      setSourceImage({ base64: b64, mime, preview: dataUrl });
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      notify('Please sign in to use the Creative Image Studio.', 'info');
      return;
    }
    setStudioError('');
    setStudioLoading(true);
    try {
      const res = await apiRequest<{ imageUrl: string }>('/api/studio/generate-image', {
        method: 'POST',
        body: {
          prompt: studioPrompt,
          aspectRatio: studioAspect,
          imageSize: studioSize,
          sourceImageBase64: sourceImage?.base64,
          sourceImageMimeType: sourceImage?.mime,
        },
      });
      setGeneratedUrl(res.imageUrl);
      notify('Image created successfully.', 'success');
    } catch (err: any) {
      setStudioError(err?.message || 'Image generation failed.');
    } finally {
      setStudioLoading(false);
    }
  };

  const fromWalletBal =
    balance?.wallets.find((w) => w.currency === fromCur)?.availableBalance ?? '0.00';

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6 space-y-5">
      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-neutral-200/70 dark:bg-[#14181F] border border-neutral-200/60 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => switchTab('loan')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-display flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            tab === 'loan'
              ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] font-bold shadow-xs'
              : 'text-[#8C929B]'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span>{t('loan_account')}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('convert')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-display flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            tab === 'convert'
              ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] font-bold shadow-xs'
              : 'text-[#8C929B]'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4 shrink-0" />
          <span>{t('convert')}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('studio')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-display flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            tab === 'studio'
              ? 'bg-white dark:bg-[#080808] text-[#080808] dark:text-[#FFD500] font-bold shadow-xs'
              : 'text-[#8C929B]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Image Studio</span>
        </button>
      </div>

      {/* TAB 1: LOAN ACCOUNT CALCULATOR (Ref 6) */}
      {tab === 'loan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-5">
            <div className="flex items-center justify-between">
              <h1 className="font-display font-bold text-xl text-[#080808] dark:text-white">
                {t('loan_account')}
              </h1>
              <FileText className="w-5 h-5 text-[#8C929B]" />
            </div>

            <div>
              <div className="text-xs text-[#8C929B]">Available Practice Balance</div>
              <div className="font-num font-extrabold text-3xl text-[#080808] dark:text-white mt-1">
                {balance ? `${Number(balance.availableBalance).toFixed(4)} USDT` : '100000.0000 USDT'}
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Calculator only: Real credit issuance and debt obligations are disabled until an authorized lending provider and legal disclosures are configured.
              </span>
            </div>

            <form onSubmit={runLoanCalculation} className="space-y-4">
              <div className="flex items-center gap-2 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-4 py-3 border border-neutral-200/70 dark:border-neutral-800">
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(e.target.value)}
                  placeholder="Enter requested amount..."
                  className="flex-1 bg-transparent text-sm font-num font-semibold focus:outline-none"
                />
                <select
                  aria-label="Loan currency"
                  value={loanCurrency}
                  onChange={(e) => setLoanCurrency(e.target.value as any)}
                  className="bg-transparent text-sm font-display font-bold text-[#080808] dark:text-white focus:outline-none"
                >
                  <option value="USDT">USDT</option>
                  <option value="USDC">USDC</option>
                  <option value="BTC">BTC</option>
                  <option value="ETH">ETH</option>
                </select>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-4 py-3 border border-neutral-200/70 dark:border-neutral-800">
                <span className="text-sm text-[#8C929B]">{t('loan_duration')}</span>
                <select
                  aria-label="Loan duration"
                  value={loanDays}
                  onChange={(e) => setLoanDays(Number(e.target.value) as any)}
                  className="bg-transparent text-sm font-num font-bold text-[#080808] dark:text-white focus:outline-none"
                >
                  {LOAN_DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} Days
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5 text-sm pt-1">
                <div className="flex justify-between">
                  <span className="text-[#8C929B]">{t('daily_rate')}</span>
                  <span className="font-num font-semibold">
                    {loanResult ? `${loanResult.dailyRatePercent.toFixed(4)}%` : '0.4000%'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8C929B]">Annualized Rate (APR)</span>
                  <span className="font-num font-semibold">
                    {loanResult ? `${loanResult.annualizedRatePercent.toFixed(2)}%` : '146.00%'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8C929B]">{t('total_interest')}</span>
                  <span className="font-num font-semibold">
                    {loanResult ? `${loanResult.totalInterest} ${loanCurrency}` : `0 ${loanCurrency}`}
                  </span>
                </div>
                <div className="flex justify-between border-t border-neutral-100 dark:border-neutral-800 pt-2.5">
                  <span className="font-semibold">Total Repayment</span>
                  <span className="font-num font-bold text-base text-[#080808] dark:text-[#FFD500]">
                    {loanResult ? `${loanResult.totalRepayment} ${loanCurrency}` : '—'}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#8C929B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreeLoan}
                  onChange={(e) => setAgreeLoan(e.target.checked)}
                  className="accent-[#FFD500]"
                />
                <span>I acknowledge this is an illustrative loan calculator agreement preview.</span>
              </label>

              <button
                type="submit"
                disabled={loanLoading || !agreeLoan}
                className={`w-full h-12 rounded-xl font-display font-bold text-sm transition-colors ${
                  agreeLoan
                    ? 'bg-[#FFD500] hover:bg-[#f0c800] text-[#080808]'
                    : 'bg-neutral-500 text-white opacity-70 cursor-not-allowed'
                }`}
              >
                {loanLoading ? 'Calculating...' : 'Calculate Repayment Schedule'}
              </button>
            </form>
          </div>

          {/* Repayment Schedule Panel */}
          <div className="lg:col-span-6 bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-4">
            <h2 className="font-display font-bold text-base text-[#080808] dark:text-white">
              Illustrative Repayment Schedule
            </h2>
            {!loanResult ? (
              <p className="text-xs text-[#8C929B]">
                Enter an amount and duration to view the itemized repayment schedule.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#8C929B]">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">Day</th>
                      <th className="py-2 pr-2 text-right">Principal</th>
                      <th className="py-2 pr-2 text-right">Interest</th>
                      <th className="py-2 text-right">Total Due</th>
                    </tr>
                  </thead>
                  <tbody className="font-num divide-y divide-neutral-100 dark:divide-neutral-800/70">
                    {loanResult.schedule.map((row) => (
                      <tr key={row.installment}>
                        <td className="py-2.5 pr-2">{row.installment}</td>
                        <td className="py-2.5 pr-2">Day {row.dayOffset}</td>
                        <td className="py-2.5 pr-2 text-right">{row.principal}</td>
                        <td className="py-2.5 pr-2 text-right text-[#8C929B]">{row.interest}</td>
                        <td className="py-2.5 text-right font-semibold">{row.totalDue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CURRENCY CONVERSION CALCULATOR */}
      {tab === 'convert' && (
        <div className="max-w-xl mx-auto bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-display font-bold text-xl">Practice Currency Convert</h1>
              <p className="text-xs text-[#8C929B] mt-0.5">
                Instant practice-balance swap priced from live public market feeds.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchConversionPreview}
              aria-label="Refresh rate"
              className="p-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11]"
            >
              <RefreshCw className={`w-4 h-4 ${convLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="space-y-3">
            {/* Source */}
            <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2">
              <div className="flex justify-between text-xs text-[#8C929B]">
                <span>From</span>
                <span className="font-num">
                  Available: {Number(fromWalletBal).toFixed(4)} {fromCur}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={fromCur}
                  onChange={(e) => setFromCur(e.target.value)}
                  className="bg-white dark:bg-[#14181F] px-3 py-2 rounded-xl font-display font-bold text-sm border border-neutral-200 dark:border-neutral-800"
                >
                  {CONVERT_ASSETS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={convAmount}
                  onChange={(e) => setConvAmount(e.target.value)}
                  className="flex-1 bg-transparent text-right font-num font-bold text-xl focus:outline-none"
                />
              </div>
            </div>

            {/* Swap Button */}
            <div className="flex justify-center -my-2 relative z-10">
              <button
                type="button"
                onClick={() => {
                  const prevFrom = fromCur;
                  setFromCur(toCur);
                  setToCur(prevFrom);
                }}
                aria-label="Swap currencies"
                className="w-10 h-10 rounded-full bg-[#FFD500] text-[#080808] flex items-center justify-center shadow-md hover:scale-105 transition-transform"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* Destination */}
            <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2">
              <div className="flex justify-between text-xs text-[#8C929B]">
                <span>To (Estimated)</span>
                <span>Fee: 0.10%</span>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={toCur}
                  onChange={(e) => setToCur(e.target.value)}
                  className="bg-white dark:bg-[#14181F] px-3 py-2 rounded-xl font-display font-bold text-sm border border-neutral-200 dark:border-neutral-800"
                >
                  {CONVERT_ASSETS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <div className="flex-1 text-right font-num font-bold text-xl text-[#26B784]">
                  {preview ? Number(preview.estimatedReceive).toFixed(6) : '—'}
                </div>
              </div>
            </div>
          </div>

          {preview && (
            <div className="rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Live Exchange Rate</span>
                <span className="font-num font-semibold">
                  1 {preview.fromCurrency} = {Number(preview.exchangeRate).toFixed(6)}{' '}
                  {preview.toCurrency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Estimated Fee ({preview.feePercent}%)</span>
                <span className="font-num">
                  {preview.feeAmount} {preview.fromCurrency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C929B]">Market Source</span>
                <span>{preview.rateSource}</span>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!preview || convExecuting}
            onClick={handleExecuteConversion}
            className="w-full h-12 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors disabled:opacity-50"
          >
            {convExecuting ? 'Converting...' : 'Execute Practice Conversion'}
          </button>
        </div>
      )}

      {/* TAB 3: IMAGE STUDIO (Create & Edit Images using gemini-nano-banana-2.1) */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleGenerateImage}
            className="lg:col-span-6 bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-4"
          >
            <div>
              <h1 className="font-display font-bold text-xl">Visual Creative Studio</h1>
              <p className="text-xs text-[#8C929B] mt-1">
                Create or edit custom market thumbnails, portfolio banners, and avatar artwork using text prompts.
              </p>
            </div>

            {studioError && (
              <div className="rounded-xl bg-[#F53250]/10 border border-[#F53250]/30 p-3 text-xs text-[#F53250]">
                {studioError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#8C929B] mb-1.5">
                Text Prompt
              </label>
              <textarea
                rows={4}
                required
                value={studioPrompt}
                onChange={(e) => setStudioPrompt(e.target.value)}
                placeholder="Describe the artwork to create or how to edit your uploaded image (e.g. 'Minimalist dark obsidian gold bull medallion for trading profile avatar')..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#8C929B] mb-1">Aspect Ratio</label>
                <select
                  value={studioAspect}
                  onChange={(e) => setStudioAspect(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="4:3">4:3 Card</option>
                  <option value="16:9">16:9 Banner</option>
                  <option value="9:16">9:16 Portrait</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#8C929B] mb-1">Resolution</label>
                <select
                  value={studioSize}
                  onChange={(e) => setStudioSize(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                >
                  <option value="1K">1K Standard</option>
                  <option value="2K">2K High-Res</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8C929B] mb-1.5">
                Reference Image to Edit (Optional)
              </label>
              <label className="flex items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 cursor-pointer hover:border-[#FFD500] transition-colors text-xs text-[#8C929B]">
                <Upload className="w-4 h-4" />
                <span>{sourceImage ? 'Change reference image' : 'Upload PNG or JPG to edit'}</span>
                <input type="file" accept="image/*" onChange={handleStudioUpload} className="hidden" />
              </label>
              {sourceImage && (
                <div className="mt-2 flex items-center gap-3">
                  <img
                    src={sourceImage.preview}
                    alt="Reference upload"
                    className="w-14 h-14 rounded-lg object-cover border border-neutral-200 dark:border-neutral-800"
                  />
                  <button
                    type="button"
                    onClick={() => setSourceImage(null)}
                    className="text-xs text-[#F53250] underline"
                  >
                    Remove image
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={studioLoading}
              className="w-full h-12 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm disabled:opacity-50"
            >
              {studioLoading ? 'Generating Image...' : sourceImage ? 'Edit Image' : 'Create Image'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 flex flex-col items-center justify-center min-h-[340px]">
            {generatedUrl ? (
              <div className="w-full space-y-3">
                <img
                  src={generatedUrl}
                  alt="Generated studio output"
                  className="w-full rounded-2xl border border-neutral-200 dark:border-neutral-800 object-contain max-h-[420px]"
                />
                <a
                  href={generatedUrl}
                  download="aurex-studio-image.png"
                  className="w-full h-11 rounded-xl bg-[#080808] dark:bg-white text-white dark:text-[#080808] font-semibold text-xs flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Download PNG
                </a>
              </div>
            ) : (
              <div className="text-center space-y-2 max-w-xs">
                <Sparkles className="w-8 h-8 text-[#FFD500] mx-auto" />
                <p className="text-sm font-semibold">Studio Preview Canvas</p>
                <p className="text-xs text-[#8C929B]">
                  Enter a prompt on the left to create or edit high-resolution visuals. Requires a billing-enabled API key in Settings &gt; Secrets.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
