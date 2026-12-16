import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Mail, Lock, KeyRound, CheckCircle2, Copy, Eye, EyeOff, Phone, UserCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';

function AuthCardShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh bg-[#F5F6F8] dark:bg-[#0B0E11] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-[#080808] dark:text-white"
            aria-label="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <Link to="/home">
            <BrandLogo size="md" />
          </Link>
          <div className="w-10" />
        </div>

        <div className="bg-white dark:bg-[#14181F] rounded-3xl p-6 sm:p-8 border border-neutral-200/80 dark:border-neutral-800 shadow-xs">
          <h1 className="font-display font-bold text-2xl text-[#080808] dark:text-white">{title}</h1>
          <p className="text-xs text-[#8C929B] mt-1.5 leading-relaxed">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const { signInWithGoogle, setSessionToken, notify } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [totpCode, setTotpCode] = useState('');
  const [needs2FA, setNeeds2FA] = useState(false);
  const [needsEmailVerify, setNeedsEmailVerify] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsEmailVerify(false);
    setLoading(true);
    try {
      const res = await apiRequest<{
        token?: string;
        requiresTwoFactor?: boolean;
        message?: string;
        user?: { kycStatus?: string };
      }>('/api/auth/login', {
        method: 'POST',
        auth: false,
        body: {
          identifier: identifier.trim(),
          password,
          rememberMe,
          totpCode: needs2FA ? totpCode : undefined,
        },
      });

      if (res.requiresTwoFactor) {
        setNeeds2FA(true);
        notify('Please enter your 6-digit 2FA authenticator code.', 'info');
      } else if (res.token) {
        await setSessionToken(res.token);
        if (res.user?.kycStatus && res.user.kycStatus !== 'verified') {
          notify('Signed in. Complete Identity Verification (KYC) in Account Settings when ready.', 'info');
        } else {
          notify('Welcome back to Aurex Trading.', 'success');
        }
        navigate('/account');
      }
    } catch (err: any) {
      if (err?.data?.requiresEmailVerification) {
        setNeedsEmailVerify(true);
      }
      setError(err?.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      navigate('/account');
    } catch (err: any) {
      setError(err?.message || 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Sign In to Aurex Trading"
      subtitle="Access your Aurex Trading portfolio, security center, and verified order history."
    >
      <button
        type="button"
        disabled={loading}
        onClick={handleGoogle}
        className="w-full h-12 rounded-xl bg-[#080808] dark:bg-white text-white dark:text-[#080808] font-display font-semibold text-sm flex items-center justify-center gap-2.5 hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        <ShieldCheck className="w-4 h-4 text-[#FFD500] dark:text-[#080808]" />
        Continue with Google
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-[#8C929B]">
        <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
        <span>or sign in with email or phone</span>
        <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
      </div>

      {error && (
        <div className="mb-4 rounded-xl bg-[#F53250]/10 border border-[#F53250]/30 px-3.5 py-2.5 text-xs text-[#F53250] space-y-1.5">
          <div>{error}</div>
          {needsEmailVerify && (
            <Link to="/verify-email" className="inline-block font-semibold underline text-[#080808] dark:text-[#FFD500]">
              Verify your email address →
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1.5">Email or Phone Number</label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#8C929B] absolute left-3.5 top-3.5" />
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@example.com or +855..."
              className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-[#8C929B]">Password</label>
            <Link to="/forgot-password" className="text-xs font-medium text-[#080808] dark:text-[#FFD500] hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#8C929B] absolute left-3.5 top-3.5" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full pl-10 pr-10 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-3 text-[#8C929B] hover:text-[#080808] dark:hover:text-white"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#8C929B] cursor-pointer">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="accent-[#FFD500]"
          />
          <span>Remember me on this device (30 days)</span>
        </label>

        {needs2FA && (
          <div>
            <label className="block text-xs font-medium text-[#8C929B] mb-1.5">
              2FA Authenticator Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-[#FFD500] font-num text-center tracking-widest text-base focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors disabled:opacity-50"
        >
          {loading ? 'Signing In...' : 'Sign In'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#8C929B]">
        New to Aurex Trading?{' '}
        <Link to="/register" className="font-semibold text-[#080808] dark:text-[#FFD500] hover:underline">
          Create an account
        </Link>
      </p>
    </AuthCardShell>
  );
}

const COUNTRIES = [
  { name: 'Cambodia', code: 'KH', dial: '+855' },
  { name: 'China', code: 'CN', dial: '+86' },
  { name: 'United States', code: 'US', dial: '+1' },
  { name: 'Thailand', code: 'TH', dial: '+66' },
  { name: 'Vietnam', code: 'VN', dial: '+84' },
  { name: 'Japan', code: 'JP', dial: '+81' },
  { name: 'South Korea', code: 'KR', dial: '+82' },
  { name: 'Singapore', code: 'SG', dial: '+65' },
  { name: 'Malaysia', code: 'MY', dial: '+60' },
  { name: 'Indonesia', code: 'ID', dial: '+62' },
  { name: 'Philippines', code: 'PH', dial: '+63' },
  { name: 'India', code: 'IN', dial: '+91' },
  { name: 'Hong Kong', code: 'HK', dial: '+852' },
  { name: 'Taiwan', code: 'TW', dial: '+886' },
  { name: 'United Kingdom', code: 'GB', dial: '+44' },
  { name: 'Australia', code: 'AU', dial: '+61' },
  { name: 'Canada', code: 'CA', dial: '+1' },
  { name: 'Germany', code: 'DE', dial: '+49' },
  { name: 'France', code: 'FR', dial: '+33' },
  { name: 'United Arab Emirates', code: 'AE', dial: '+971' },
];

export function RegisterPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { setSessionToken, signInWithGoogle, notify } = useApp();

  const [regMethod, setRegMethod] = useState<'email' | 'phone'>('email');
  const [smsConfigured, setSmsConfigured] = useState<boolean>(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(params.get('email') || '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [codeVerified, setCodeVerified] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [country, setCountry] = useState('United States');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [codeMessage, setCodeMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    apiRequest<{ smsConfigured?: boolean }>('/api/auth/providers', { auth: false })
      .then((res) => setSmsConfigured(Boolean(res.smsConfigured)))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const selectedCountry = COUNTRIES.find((c) => c.name === country) || COUNTRIES[2];
  const pwRules = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
    match: password.length > 0 && password === confirmPassword,
  };
  const passwordValid = pwRules.length && pwRules.upper && pwRules.lower && pwRules.number && pwRules.match;

  const handleRequestCode = async () => {
    const target = regMethod === 'phone' ? `${selectedCountry.dial}${phone.replace(/\D/g, '')}` : email;
    if (regMethod === 'email' && !email.includes('@')) {
      setError('Enter a valid email address before requesting a code.');
      return;
    }
    if (regMethod === 'phone' && phone.replace(/\D/g, '').length < 6) {
      setError('Enter a valid phone number before requesting a code.');
      return;
    }
    if (cooldown > 0 || sendingCode) return;
    setError('');
    setCodeMessage('');
    setSendingCode(true);
    try {
      const res = await apiRequest<{
        message: string;
        cooldownSeconds?: number;
      }>('/api/auth/request-code', {
        method: 'POST',
        auth: false,
        body: { target, purpose: 'register' },
      });
      setCooldown(res.cooldownSeconds || 60);
      setCodeVerified(false);
      setCodeMessage(res.message);
    } catch (err: any) {
      if (err?.data?.retryAfterSeconds) {
        setCooldown(Number(err.data.retryAfterSeconds));
      }
      setError(err?.message || 'Unable to send verification code.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!email.includes('@') || verificationCode.length !== 6) {
      setError('Enter your email and the 6-digit verification code first.');
      return;
    }
    setError('');
    setVerifyingCode(true);
    try {
      const res = await apiRequest<{ valid: boolean; message: string }>('/api/auth/verify-code', {
        method: 'POST',
        auth: false,
        body: { email, code: verificationCode, purpose: 'register' },
      });
      setCodeVerified(Boolean(res.valid));
      setCodeMessage(res.message);
      if (res.valid) setStep(2);
    } catch (err: any) {
      setCodeVerified(false);
      setError(err?.message || 'Invalid or expired verification code.');
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!passwordValid) {
      setError('Please meet all password strength requirements and confirm your password.');
      return;
    }
    if (!acceptTerms || !acceptPrivacy) {
      setError('Please accept both the Terms & Conditions and Privacy Policy.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/register', {
        method: 'POST',
        auth: false,
        body: {
          method: regMethod,
          username,
          email,
          phone: phone ? `${selectedCountry.dial} ${phone}`.trim() : '',
          password,
          confirmPassword,
          verificationCode,
          country,
          acceptTerms,
          acceptPrivacy,
        },
      });
      await setSessionToken(res.token);
      notify('Aurex Trading account created! Complete KYC verification in Account Settings.', 'success');
      navigate('/account');
    } catch (err: any) {
      setError(err?.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Create Aurex Trading Account"
      subtitle="Step-by-step verified onboarding with isolated PostgreSQL account security."
    >
      {/* Progress Indicator */}
      <div className="mb-5 grid grid-cols-3 gap-2 text-[11px] font-semibold">
        <div className={`px-2.5 py-2 rounded-xl border text-center ${step === 1 ? 'bg-[#FFD500]/20 border-[#FFD500] text-[#080808] dark:text-white' : 'bg-[#26B784]/10 border-[#26B784]/40 text-[#26B784]'}`}>
          1. Verify Contact
        </div>
        <div className={`px-2.5 py-2 rounded-xl border text-center ${step === 2 ? 'bg-[#FFD500]/20 border-[#FFD500] text-[#080808] dark:text-white' : 'bg-[#F5F6F8] dark:bg-[#0B0E11] border-neutral-200 dark:border-neutral-800 text-[#8C929B]'}`}>
          2. Password &amp; Terms
        </div>
        <div className="px-2.5 py-2 rounded-xl border bg-[#F5F6F8] dark:bg-[#0B0E11] border-neutral-200 dark:border-neutral-800 text-[#8C929B] text-center">
          3. Dashboard
        </div>
      </div>

      {/* Email / Phone Switcher */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 mb-4">
        <button
          type="button"
          onClick={() => {
            setRegMethod('email');
            setError('');
          }}
          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
            regMethod === 'email'
              ? 'bg-[#FFD500] text-[#080808]'
              : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          Email
        </button>
        <button
          type="button"
          onClick={() => {
            setRegMethod('phone');
            setError('');
          }}
          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
            regMethod === 'phone'
              ? 'bg-[#FFD500] text-[#080808]'
              : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
          Phone
        </button>
      </div>

      {regMethod === 'phone' && !smsConfigured && (
        <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
          SMS verification provider is not configured in the backend yet. Please switch to <strong>Email</strong> registration or use <strong>Google Sign-In</strong> below.
        </div>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={async () => {
          try {
            await signInWithGoogle();
            navigate('/account');
          } catch (err: any) {
            setError(err?.message || 'Google Sign-In failed.');
          }
        }}
        className="w-full h-11 rounded-xl bg-[#080808] dark:bg-white text-white dark:text-[#080808] font-display font-semibold text-xs flex items-center justify-center gap-2 mb-4"
      >
        <ShieldCheck className="w-4 h-4 text-[#FFD500] dark:text-[#080808]" />
        Quick Sign Up with Google
      </button>

      {error && (
        <div className="mb-4 rounded-xl bg-[#F53250]/10 border border-[#F53250]/30 px-3.5 py-2.5 text-xs text-[#F53250]">
          {error}
        </div>
      )}
      {codeMessage && (
        <div className="mb-4 rounded-xl bg-[#26B784]/10 border border-[#26B784]/30 px-3.5 py-2.5 text-xs text-[#26B784]">
          {codeMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1">Username</label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={40}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Your trading username"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1">Country / Region</label>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.name}>
                {c.name} ({c.code} {c.dial})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="trader@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1">
            Phone Number ({regMethod === 'phone' ? `Required — ${selectedCountry.dial}` : `Optional — ${selectedCountry.dial}`})
          </label>
          <div className="flex gap-2">
            <span className="px-3 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-xs font-num font-semibold flex items-center">
              {selectedCountry.dial}
            </span>
            <input
              type="tel"
              required={regMethod === 'phone'}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1">
            6-Digit Verification Code
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={verificationCode}
              onChange={(e) => {
                setCodeVerified(false);
                setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6));
              }}
              placeholder="6-digit OTP"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm font-num tracking-widest focus:outline-none focus:border-[#FFD500]"
            />
            <button
              type="button"
              disabled={verifyingCode || verificationCode.length !== 6}
              onClick={handleVerifyCode}
              className={`px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
                codeVerified
                  ? 'bg-[#26B784] text-white'
                  : 'bg-neutral-200 dark:bg-neutral-800 text-[#080808] dark:text-white hover:bg-[#FFD500] hover:text-[#080808]'
              }`}
            >
              {verifyingCode ? '...' : codeVerified ? 'Verified' : 'Verify'}
            </button>
            <button
              type="button"
              disabled={cooldown > 0 || sendingCode}
              onClick={handleRequestCode}
              className="px-3.5 py-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-xs font-semibold text-[#080808] dark:text-white whitespace-nowrap hover:bg-[#FFD500] hover:text-[#080808] transition-colors disabled:opacity-50"
            >
              {sendingCode ? 'Sending...' : cooldown > 0 ? `Resend (${cooldown}s)` : 'Send Code'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#8C929B] mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (step === 1 && e.target.value.length > 0) setStep(2);
                }}
                placeholder="8+ chars (Aa1)"
                className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2.5 text-[#8C929B]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C929B] mb-1">Confirm Password</label>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-2.5 text-[#8C929B]"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Password strength checklist */}
        <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-[#F5F6F8] dark:bg-[#0B0E11] rounded-xl p-2.5 border border-neutral-200/70 dark:border-neutral-800">
          <span className={pwRules.length ? 'text-[#26B784] font-semibold' : 'text-[#8C929B]'}>
            {pwRules.length ? '✓' : '•'} At least 8 characters
          </span>
          <span className={pwRules.upper ? 'text-[#26B784] font-semibold' : 'text-[#8C929B]'}>
            {pwRules.upper ? '✓' : '•'} 1 uppercase letter
          </span>
          <span className={pwRules.lower ? 'text-[#26B784] font-semibold' : 'text-[#8C929B]'}>
            {pwRules.lower ? '✓' : '•'} 1 lowercase letter
          </span>
          <span className={pwRules.number && pwRules.match ? 'text-[#26B784] font-semibold' : 'text-[#8C929B]'}>
            {pwRules.number && pwRules.match ? '✓' : '•'} Number &amp; match
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-start gap-2.5 text-xs text-[#8C929B] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 accent-[#FFD500]"
            />
            <span>
              I accept the{' '}
              <Link to="/settings" className="underline text-[#080808] dark:text-white">
                Terms &amp; Conditions and Risk Disclosure
              </Link>{' '}
              (paper-trading simulation credits only).
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-[#8C929B] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptPrivacy}
              onChange={(e) => setAcceptPrivacy(e.target.checked)}
              className="mt-0.5 accent-[#FFD500]"
            />
            <span>
              I accept the{' '}
              <Link to="/settings" className="underline text-[#080808] dark:text-white">
                Privacy Policy
              </Link>{' '}
              and consent to identity and security verification.
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors disabled:opacity-50"
        >
          {loading ? 'Creating Account...' : 'Create Account'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-[#8C929B]">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[#080808] dark:text-[#FFD500] hover:underline">
          Sign In
        </Link>
      </p>
    </AuthCardShell>
  );
}

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [resultMsg, setResultMsg] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewResetCode?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', auth: false, body: { email } }
      );
      setResultMsg(res.message);
      if (res.previewResetCode) setPreviewCode(res.previewResetCode);
    } catch (err: any) {
      setResultMsg(err?.message || 'Unable to process request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Forgot Password"
      subtitle="Enter your registered email address to request a time-limited 6-digit password reset code."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#8C929B] mb-1.5">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-[#FFD500]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
        >
          {loading ? 'Sending...' : 'Request Reset Code'}
        </button>
      </form>

      {resultMsg && (
        <div className="mt-4 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 text-xs space-y-2">
          <p className="text-[#080808] dark:text-white">{resultMsg}</p>
          {previewCode && (
            <p className="font-num font-bold text-[#26B784]">
              Preview Reset Code: {previewCode}
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate(`/reset-password?email=${encodeURIComponent(email)}`)}
            className="text-[#080808] dark:text-[#FFD500] font-semibold underline"
          >
            Proceed to Reset Password →
          </button>
        </div>
      )}
    </AuthCardShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useApp();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { email, code, newPassword },
      });
      notify('Password updated successfully. Please sign in.', 'success');
      navigate('/login');
    } catch (err: any) {
      setError(err?.message || 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Reset Password"
      subtitle="Verify your 6-digit code and choose a new password. Active sessions will be revoked."
    >
      {error && (
        <div className="mb-4 rounded-xl bg-[#F53250]/10 p-3 text-xs text-[#F53250]">{error}</div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
        />
        <input
          type="text"
          required
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6-digit verification code"
          className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm font-num"
        />
        <input
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (8+ characters)"
          className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
        >
          {loading ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </AuthCardShell>
  );
}

export function VerifyEmailPage() {
  const { user, refreshAccount, notify } = useApp();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const requestCode = async () => {
    if (!user?.email) return;
    try {
      const res = await apiRequest<{ message: string; previewVerificationCode?: string }>(
        '/api/auth/request-code',
        { method: 'POST', body: { target: user.email, purpose: 'verify_email' } }
      );
      setMsg(
        res.previewVerificationCode
          ? `${res.message} Preview code: ${res.previewVerificationCode}`
          : res.message
      );
      if (res.previewVerificationCode) setCode(res.previewVerificationCode);
    } catch (err: any) {
      notify(err?.message || 'Unable to send code.', 'error');
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiRequest('/api/auth/verify-email', { method: 'POST', body: { code } });
      await refreshAccount();
      notify('Email verified successfully!', 'success');
    } catch (err: any) {
      notify(err?.message || 'Verification failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Email Verification"
      subtitle="Confirm ownership of your email address to harden your account."
    >
      {user?.emailVerified ? (
        <div className="text-center py-4 space-y-2">
          <CheckCircle2 className="w-12 h-12 text-[#26B784] mx-auto" />
          <p className="font-semibold text-sm text-[#080808] dark:text-white">
            {user.email} is verified
          </p>
        </div>
      ) : (
        <form onSubmit={verify} className="space-y-4">
          <button
            type="button"
            onClick={requestCode}
            className="w-full py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold"
          >
            Send 6-Digit Verification Code to {user?.email || 'your email'}
          </button>
          {msg && <p className="text-xs text-[#26B784]">{msg}</p>}
          <input
            type="text"
            required
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter 6-digit code"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 font-num text-center tracking-widest"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
          >
            {loading ? 'Verifying...' : 'Verify Email'}
          </button>
        </form>
      )}
    </AuthCardShell>
  );
}

export function TwoFactorPage() {
  const { user, refreshAccount, notify } = useApp();
  const [setupData, setSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  const startSetup = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ secret: string; otpauthUrl: string }>('/api/auth/2fa/setup', {
        method: 'POST',
      });
      setSetupData(res);
    } catch (err: any) {
      notify(err?.message || 'Unable to start 2FA setup.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = user?.twoFactorEnabled ? '/api/auth/2fa/disable' : '/api/auth/2fa/enable';
      await apiRequest(endpoint, { method: 'POST', body: { code } });
      await refreshAccount();
      setCode('');
      setSetupData(null);
      notify(
        user?.twoFactorEnabled ? 'Two-factor authentication disabled.' : 'Two-factor authentication enabled.',
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Invalid authenticator code.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      title="Two-Factor Authentication (TOTP)"
      subtitle="Protect your account with an RFC-6238 authenticator app (Google Authenticator, Authy, 1Password)."
    >
      {user?.twoFactorEnabled ? (
        <form onSubmit={handleToggle} className="space-y-4">
          <div className="rounded-xl bg-[#26B784]/10 border border-[#26B784]/30 p-3.5 text-xs text-[#26B784] flex items-center gap-2">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Two-factor authentication is currently active on your account.</span>
          </div>
          <input
            type="text"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter 6-digit code to disable"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 font-num text-center tracking-widest"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-[#F53250] text-white font-semibold text-sm"
          >
            Disable 2FA
          </button>
        </form>
      ) : !setupData ? (
        <button
          type="button"
          disabled={loading}
          onClick={startSetup}
          className="w-full h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
        >
          Generate Authenticator Key
        </button>
      ) : (
        <form onSubmit={handleToggle} className="space-y-4">
          <div className="flex justify-center p-4 bg-white rounded-2xl border border-neutral-200">
            <QRCodeSVG value={setupData.otpauthUrl} size={172} />
          </div>
          <div className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3 flex items-center justify-between gap-2">
            <span className="font-num text-xs break-all">{setupData.secret}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(setupData.secret);
                notify('Secret copied to clipboard.', 'info');
              }}
              className="p-1.5 rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-800 shrink-0"
              aria-label="Copy secret"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter 6-digit code from app"
            className="w-full px-4 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 font-num text-center tracking-widest"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
          >
            Verify & Enable 2FA
          </button>
        </form>
      )}
    </AuthCardShell>
  );
}
