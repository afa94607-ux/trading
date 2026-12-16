import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Lock,
  Shield,
  Globe,
  Sun,
  Moon,
  LogOut,
  Laptop,
  Bell,
  FileText,
  MailCheck,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';
import { LANGUAGES } from '../locales/translations.ts';
import type { LanguageCode } from '../types/index.ts';

export function SettingsPage() {
  const navigate = useNavigate();
  const {
    user,
    isAuthenticated,
    language,
    setLanguage,
    theme,
    toggleTheme,
    logout,
    refreshAccount,
    notify,
  } = useApp();

  const [section, setSection] = useState<'profile' | 'security' | 'devices' | 'preferences' | 'legal'>('profile');

  // Profile form
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [country, setCountry] = useState(user?.country || 'United States');
  const [notifEnabled, setNotifEnabled] = useState(user?.notificationsEnabled ?? true);
  const [priceAlerts, setPriceAlerts] = useState(user?.priceAlertsEnabled ?? true);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Security & Sessions
  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [whitelist, setWhitelist] = useState<any[]>([]);
  const [wlCurrency, setWlCurrency] = useState('USDT');
  const [wlNetwork, setWlNetwork] = useState('TRC20');
  const [wlLabel, setWlLabel] = useState('');
  const [wlAddress, setWlAddress] = useState('');
  const [wlTotp, setWlTotp] = useState('');

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setPhone(user.phone || '');
      setCountry(user.country);
      setNotifEnabled(user.notificationsEnabled);
      setPriceAlerts(user.priceAlertsEnabled);
    }
  }, [user]);

  const loadSecurity = () => {
    if (!isAuthenticated) return;
    apiRequest<{ events: any[]; sessions: any[] }>('/api/account/security')
      .then((res) => {
        setSecurityEvents(res.events || []);
        setActiveSessions(res.sessions || []);
      })
      .catch(() => {});
    apiRequest<{ addresses: any[] }>('/api/account/whitelist')
      .then((res) => setWhitelist(res.addresses || []))
      .catch(() => {});
  };

  const handleAddWhitelist = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/account/whitelist', {
        method: 'POST',
        body: {
          currency: wlCurrency,
          network: wlNetwork,
          label: wlLabel,
          address: wlAddress,
          totpCode: wlTotp || undefined,
        },
      });
      setWlLabel('');
      setWlAddress('');
      setWlTotp('');
      notify('Whitelisted withdrawal address saved.', 'success');
      loadSecurity();
    } catch (err: any) {
      notify(err?.message || 'Unable to add whitelist address.', 'error');
    }
  };

  const handleDeleteWhitelist = async (id: number) => {
    try {
      await apiRequest(`/api/account/whitelist/${id}`, { method: 'DELETE' });
      notify('Whitelist address removed.', 'info');
      loadSecurity();
    } catch (err: any) {
      notify(err?.message || 'Unable to remove whitelist address.', 'error');
    }
  };

  useEffect(() => {
    if (section === 'security' || section === 'devices') {
      loadSecurity();
    }
  }, [section, isAuthenticated]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/account/profile', {
        method: 'PATCH',
        body: {
          displayName,
          phone,
          country,
          notificationsEnabled: notifEnabled,
          priceAlertsEnabled: priceAlerts,
        },
      });
      await refreshAccount();
      notify('Profile settings saved.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to save settings.', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated successfully.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to change password.', 'error');
    }
  };

  const revokeSession = async (id: number) => {
    try {
      await apiRequest(`/api/account/sessions/${id}/revoke`, { method: 'POST' });
      loadSecurity();
      notify('Device session revoked.', 'info');
    } catch (err: any) {
      notify(err?.message || 'Unable to revoke session.', 'error');
    }
  };

  const navButtons = [
    { id: 'profile', label: 'Personal Profile', icon: User },
    { id: 'security', label: 'Password & Security', icon: Shield },
    { id: 'devices', label: 'Login History & Devices', icon: Laptop },
    { id: 'preferences', label: 'Language & Theme', icon: Globe },
    { id: 'legal', label: 'Privacy, Terms & Risk', icon: FileText },
  ] as const;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="w-10 h-10 rounded-full bg-white dark:bg-[#14181F] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display font-bold text-xl">Account Settings</h1>
        </div>
        {isAuthenticated && (
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F53250]/10 text-[#F53250] text-xs font-bold hover:bg-[#F53250] hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sidebar Menu */}
        <div className="lg:col-span-4 bg-white dark:bg-[#14181F] rounded-3xl p-3 border border-neutral-200/70 dark:border-neutral-800 space-y-1">
          {navButtons.map((btn) => {
            const Icon = btn.icon;
            const active = section === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setSection(btn.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#FFD500] text-[#080808] font-bold'
                    : 'text-[#8C929B] hover:bg-[#F5F6F8] dark:hover:bg-[#0B0E11] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Panel */}
        <div className="lg:col-span-8 bg-white dark:bg-[#14181F] rounded-3xl p-6 border border-neutral-200/70 dark:border-neutral-800 space-y-5">
          {section === 'profile' && (
            <form onSubmit={saveProfile} className="space-y-4">
              <h2 className="font-display font-bold text-lg">Personal Profile</h2>
              {!isAuthenticated ? (
                <p className="text-xs text-[#8C929B]">Sign in to edit your account profile.</p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-[#8C929B] mb-1">Display Name</label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#8C929B] mb-1">Account UID</label>
                      <input
                        type="text"
                        readOnly
                        value={user?.accountNumber || ''}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm font-num text-[#8C929B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#8C929B] mb-1">Phone Number</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#8C929B] mb-1">Country / Region</label>
                      <input
                        type="text"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Bell className="w-4 h-4 text-[#FFD500]" />
                      <span>Notification Settings</span>
                    </div>
                    <label className="flex items-center justify-between text-xs">
                      <span>Order & Settlement Notifications</span>
                      <input
                        type="checkbox"
                        checked={notifEnabled}
                        onChange={(e) => setNotifEnabled(e.target.checked)}
                        className="accent-[#FFD500]"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs">
                      <span>Market Price Movement Alerts</span>
                      <input
                        type="checkbox"
                        checked={priceAlerts}
                        onChange={(e) => setPriceAlerts(e.target.checked)}
                        className="accent-[#FFD500]"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-[#FFD500] text-[#080808] font-display font-bold text-sm"
                  >
                    Save Profile
                  </button>
                </>
              )}
            </form>
          )}

          {section === 'security' && (
            <div className="space-y-6">
              <h2 className="font-display font-bold text-lg">Account Security</h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/verify-email')}
                  className="p-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-left flex items-start gap-3 hover:border-[#FFD500] border border-transparent"
                >
                  <MailCheck className="w-5 h-5 text-[#26B784] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">Email Verification</div>
                    <div className="text-xs text-[#8C929B] mt-0.5">
                      {user?.emailVerified ? 'Verified' : 'Action recommended'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/security/2fa')}
                  className="p-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-left flex items-start gap-3 hover:border-[#FFD500] border border-transparent"
                >
                  <Lock className="w-5 h-5 text-[#FFD500] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">Two-Factor Auth (2FA)</div>
                    <div className="text-xs text-[#8C929B] mt-0.5">
                      {user?.twoFactorEnabled ? 'Enabled (TOTP)' : 'Not configured'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/kyc')}
                  className="p-4 rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-left flex items-start gap-3 hover:border-[#FFD500] border border-transparent"
                >
                  <ShieldCheck className="w-5 h-5 text-[#26B784] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">Identity Verification (KYC)</div>
                    <div className="text-xs text-[#8C929B] mt-0.5 capitalize">
                      {user?.kycStatus || 'unverified'}
                    </div>
                  </div>
                </button>
              </div>

              {isAuthenticated && (
                <form onSubmit={handleChangePassword} className="space-y-3 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="font-display font-bold text-sm">Change Password</h3>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password (leave blank if Google-only account)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (8+ characters)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#080808] dark:bg-[#FFD500] text-white dark:text-[#080808] font-bold text-xs"
                  >
                    Update Password
                  </button>
                </form>
              )}

              {isAuthenticated && (
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
                  <h3 className="font-display font-bold text-sm">Withdrawal Address Whitelist</h3>
                  <form onSubmit={handleAddWhitelist} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      required
                      value={wlCurrency}
                      onChange={(e) => setWlCurrency(e.target.value)}
                      placeholder="Currency (USDT)"
                      className="px-3 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={wlNetwork}
                      onChange={(e) => setWlNetwork(e.target.value)}
                      placeholder="Network (TRC20)"
                      className="px-3 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs"
                    />
                    <input
                      type="text"
                      value={wlLabel}
                      onChange={(e) => setWlLabel(e.target.value)}
                      placeholder="Label"
                      className="px-3 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs"
                    />
                    <input
                      type="text"
                      required
                      minLength={8}
                      value={wlAddress}
                      onChange={(e) => setWlAddress(e.target.value)}
                      placeholder="Destination address"
                      className="px-3 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs sm:col-span-2"
                    />
                    {user?.twoFactorEnabled && (
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={wlTotp}
                        onChange={(e) => setWlTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="2FA Code"
                        className="px-3 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] text-xs font-num"
                      />
                    )}
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#FFD500] text-[#080808] font-bold text-xs"
                    >
                      Add Address
                    </button>
                  </form>
                  <div className="space-y-2">
                    {whitelist.map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold">
                            {w.currency} ({w.network}) {w.label ? `· ${w.label}` : ''}
                          </div>
                          <div className="text-[11px] font-num text-[#8C929B] truncate">{w.address}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteWhitelist(w.id)}
                          className="p-1.5 text-[#F53250] hover:bg-[#F53250]/10 rounded-lg"
                          aria-label="Remove address"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {section === 'devices' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display font-bold text-lg">Active Sessions & Devices</h2>
                <div className="mt-3 space-y-2">
                  {activeSessions.length === 0 ? (
                    <p className="text-xs text-[#8C929B]">
                      No password-based device sessions active (Google Sign-In sessions are managed via Firebase Auth).
                    </p>
                  ) : (
                    activeSessions.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{s.deviceInfo}</div>
                          <div className="text-[11px] text-[#8C929B] font-num">
                            IP: {s.ipAddress} · Expires {new Date(s.expiresAt).toLocaleDateString()}
                          </div>
                        </div>
                        {s.isCurrent ? (
                          <span className="text-[#26B784] font-semibold shrink-0">Current</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => revokeSession(s.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#F53250] text-white font-semibold shrink-0"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                <h3 className="font-display font-bold text-sm mb-3">Recent Security & Login History</h3>
                <div className="space-y-2">
                  {securityEvents.length === 0 ? (
                    <p className="text-xs text-[#8C929B]">No security events recorded yet.</p>
                  ) : (
                    securityEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between text-xs py-2 border-b last:border-b-0 border-neutral-100 dark:border-neutral-800"
                      >
                        <span className="font-semibold capitalize">
                          {String(ev.eventType).replace(/_/g, ' ')}
                        </span>
                        <span className="font-num text-[#8C929B]">
                          {ev.ipAddress} · {new Date(ev.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {section === 'preferences' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display font-bold text-lg">Language (8 Languages Supported)</h2>
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setLanguage(l.code as LanguageCode)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        language === l.code
                          ? 'border-[#FFD500] bg-[#FFD500]/15 font-bold'
                          : 'border-neutral-200 dark:border-neutral-800 bg-[#F5F6F8] dark:bg-[#0B0E11]'
                      }`}
                    >
                      <div className="text-sm">{l.nativeLabel}</div>
                      <div className="text-[11px] text-[#8C929B]">{l.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                <h3 className="font-display font-bold text-sm mb-3">Display Appearance</h3>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] border border-neutral-200 dark:border-neutral-800 text-sm font-semibold"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4 text-[#FFD500]" />
                      <span>Dark Mode Active — Switch to Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4" />
                      <span>Light Mode Active — Switch to Dark</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {section === 'legal' && (
            <div className="space-y-5 text-xs text-[#8C929B] leading-relaxed">
              <div>
                <h2 className="font-display font-bold text-base text-[#080808] dark:text-white mb-1.5">
                  Risk Disclosure & Paper-Trading Notice
                </h2>
                <p>
                  Aurex Exchange currently operates exclusively as an educational and simulation paper-trading platform. All USDT, cryptocurrency, forex, and precious metals balances are virtual practice credits with no monetary value and cannot be withdrawn, transferred, or redeemed for cash. Illustrative fixed-duration payout percentages and leveraged perpetual liquidation models are simulation parameters only and do not represent guaranteed investment returns.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-[#080808] dark:text-white mb-1">
                  Privacy Policy
                </h3>
                <p>
                  Account authentication records, practice ledger entries, and security logs are stored in isolated per-user PostgreSQL rows. Passwords are salted and hashed via scrypt and never stored in plaintext. Support personnel will never ask for passwords, 2FA codes, or private keys.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-[#080808] dark:text-white mb-1">
                  Terms & Conditions
                </h3>
                <p>
                  Market quotes are sourced from external public market data providers. If an upstream provider is unavailable at contract expiration, affected practice contracts are marked unresolved and reserved virtual credits are returned automatically.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
