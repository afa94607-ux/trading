import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, AlertTriangle, CheckCircle2, Clock, FileCheck2 } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  unverified: { label: 'Not Submitted', cls: 'bg-neutral-200 dark:bg-neutral-800 text-[#8C929B]' },
  not_submitted: { label: 'Not Submitted', cls: 'bg-neutral-200 dark:bg-neutral-800 text-[#8C929B]' },
  pending: { label: 'Pending Review', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300' },
  pending_review: { label: 'Pending Review', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300' },
  verified: { label: 'Approved', cls: 'bg-[#26B784]/15 text-[#26B784]' },
  approved: { label: 'Approved', cls: 'bg-[#26B784]/15 text-[#26B784]' },
  rejected: { label: 'Rejected', cls: 'bg-[#F53250]/15 text-[#F53250]' },
  additional_info_required: { label: 'Additional Info Required', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300' },
};

export function KycPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user, notify, refreshAccount } = useApp();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [kycStatus, setKycStatus] = useState('unverified');
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [submission, setSubmission] = useState<any>(null);

  const [country, setCountry] = useState(user?.country || 'United States');
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [idType, setIdType] = useState<'passport' | 'national_id' | 'drivers_license'>('passport');
  const [idNumber, setIdNumber] = useState('');
  const [documentFrontRef, setDocumentFrontRef] = useState('');
  const [selfieRef, setSelfieRef] = useState('');

  const loadKyc = async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        kycStatus: string;
        kycProviderConfigured: boolean;
        submission: any;
      }>('/api/account/kyc');
      setKycStatus(res.kycStatus || 'unverified');
      setProviderConfigured(Boolean(res.kycProviderConfigured));
      setSubmission(res.submission);
      if (res.submission) {
        setCountry(res.submission.country || user?.country || 'United States');
        setFullName(res.submission.fullName || '');
        setDateOfBirth(res.submission.dateOfBirth || '');
        setIdType(res.submission.idType || 'passport');
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKyc();
  }, [isAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/account/kyc', {
        method: 'POST',
        body: {
          country,
          fullName,
          dateOfBirth,
          idType,
          idNumber,
          documentFrontRef,
          selfieRef,
        },
      });
      notify(res.message, 'success');
      setIdNumber('');
      await Promise.all([loadKyc(), refreshAccount()]);
    } catch (err: any) {
      notify(err?.message || 'Unable to submit KYC details.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const badge = STATUS_BADGES[submission?.status || kycStatus] || STATUS_BADGES.unverified;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display font-bold text-2xl">Identity Verification (KYC)</h1>
            <p className="text-xs text-[#8C929B]">
              Compliance identity verification for Aurex Trading accounts.
            </p>
          </div>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-bold ${badge.cls}`}>{badge.label}</span>
      </div>

      {!isAuthenticated ? (
        <div className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 text-sm text-[#8C929B]">
          Please sign in to submit or view your identity verification status.
        </div>
      ) : (
        <>
          {!providerConfigured && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>Automated KYC Provider Notice:</strong> External automated KYC document verification is not configured yet (`KYC_PROVIDER_API_KEY`). Submissions are recorded securely as <strong>Pending Review</strong> for authorized compliance review and are never auto-approved.
              </div>
            </div>
          )}

          {submission && (
            <div className="bg-white dark:bg-[#14181F] rounded-3xl p-5 border border-neutral-200/70 dark:border-neutral-800 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <FileCheck2 className="w-4 h-4 text-[#FFD500]" />
                <span>Current Submission</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[#8C929B]">Legal Name:</span>{' '}
                  <strong className="text-[#080808] dark:text-white">{submission.fullName}</strong>
                </div>
                <div>
                  <span className="text-[#8C929B]">Country:</span>{' '}
                  <strong className="text-[#080808] dark:text-white">{submission.country}</strong>
                </div>
                <div>
                  <span className="text-[#8C929B]">ID Number:</span>{' '}
                  <strong className="font-num text-[#080808] dark:text-white">{submission.idNumberMasked}</strong>
                </div>
              </div>
              {submission.reviewNote && (
                <div className="p-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-[#8C929B]">
                  Review Note: {submission.reviewNote}
                </div>
              )}
            </div>
          )}

          {!loading && kycStatus !== 'verified' && (
            <form
              onSubmit={handleSubmit}
              className="bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-4"
            >
              <div className="flex items-center gap-2 font-display font-bold text-base">
                <ShieldCheck className="w-5 h-5 text-[#FFD500]" />
                <span>Submit Identity Information</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">Country of Residence</label>
                  <input
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">Legal Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="As shown on ID"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">Date of Birth</label>
                  <input
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">Government ID Type</label>
                  <select
                    value={idType}
                    onChange={(e) => setIdType(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  >
                    <option value="passport">Passport</option>
                    <option value="national_id">National ID Card</option>
                    <option value="drivers_license">Driver&apos;s License</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">ID Document Number</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value)}
                    placeholder="Stored masked & hashed"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8C929B] mb-1">ID Document Front Reference</label>
                  <input
                    type="text"
                    required
                    value={documentFrontRef}
                    onChange={(e) => setDocumentFrontRef(e.target.value)}
                    placeholder="Document file / provider ref"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#8C929B] mb-1">Selfie / Liveness Reference</label>
                <input
                  type="text"
                  required
                  value={selfieRef}
                  onChange={(e) => setSelfieRef(e.target.value)}
                  placeholder="Selfie verification reference"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit for Verification'}
              </button>
            </form>
          )}

          {kycStatus === 'verified' && (
            <div className="rounded-2xl bg-[#26B784]/10 border border-[#26B784]/30 p-5 flex items-center gap-3 text-sm text-[#26B784] font-semibold">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>Your identity verification (KYC) is Approved.</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
