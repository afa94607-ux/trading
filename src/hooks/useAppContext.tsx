import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest, registerTokenGetter } from '../services/api.ts';
import { translate } from '../locales/translations.ts';
import type { AccountBalanceSummary, LanguageCode, UserProfile } from '../types/index.ts';

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  user: UserProfile | null;
  balance: AccountBalanceSummary | null;
  authReady: boolean;
  isAuthenticated: boolean;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  t: (key: string) => string;
  signInWithGoogle: () => Promise<void>;
  setSessionToken: (token: string | null) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  supportOpen: boolean;
  setSupportOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [balance, setBalance] = useState<AccountBalanceSummary | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [language, setLanguageState] = useState<LanguageCode>('en');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [supportOpen, setSupportOpen] = useState(false);

  // Tokens are strictly kept in JS memory (never localStorage)
  const sessionTokenRef = useRef<string | null>(null);
  const firebaseUserRef = useRef<User | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  useEffect(() => {
    registerTokenGetter(async () => {
      if (sessionTokenRef.current) return sessionTokenRef.current;
      if (firebaseUserRef.current) {
        try {
          return await firebaseUserRef.current.getIdToken();
        } catch {
          return null;
        }
      }
      return null;
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const refreshAccount = useCallback(async () => {
    if (!sessionTokenRef.current && !firebaseUserRef.current) {
      setUser(null);
      setBalance(null);
      return;
    }
    try {
      const [profRes, balRes] = await Promise.all([
        apiRequest<{ profile: UserProfile }>('/api/account/profile'),
        apiRequest<{ balance: AccountBalanceSummary }>('/api/account/balance'),
      ]);
      setUser(profRes.profile);
      setBalance(balRes.balance);
      if (profRes.profile.language) {
        setLanguageState(profRes.profile.language);
      }
      if (profRes.profile.theme === 'dark' || profRes.profile.theme === 'light') {
        setThemeState(profRes.profile.theme);
      }
    } catch {
      setUser(null);
      setBalance(null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      firebaseUserRef.current = fbUser;
      if (fbUser) {
        sessionTokenRef.current = null;
        try {
          await apiRequest('/api/auth/firebase-sync', { method: 'POST' });
          await refreshAccount();
        } catch {
          // Ignore transient startup sync error
        }
      } else if (!sessionTokenRef.current) {
        setUser(null);
        setBalance(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [refreshAccount]);

  const setSessionToken = useCallback(
    async (token: string | null) => {
      sessionTokenRef.current = token;
      if (token) {
        await refreshAccount();
      } else {
        setUser(null);
        setBalance(null);
      }
    },
    [refreshAccount]
  );

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    firebaseUserRef.current = cred.user;
    sessionTokenRef.current = null;
    await apiRequest('/api/auth/firebase-sync', { method: 'POST' });
    await refreshAccount();
    notify('Signed in with Google successfully.', 'success');
  }, [refreshAccount, notify]);

  const logout = useCallback(async () => {
    try {
      if (sessionTokenRef.current || firebaseUserRef.current) {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // Proceed with client logout
    }
    sessionTokenRef.current = null;
    if (firebaseUserRef.current) {
      await firebaseSignOut(auth);
      firebaseUserRef.current = null;
    }
    setUser(null);
    setBalance(null);
    notify('You have been signed out.', 'info');
  }, [notify]);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLanguageState(lang);
      if (sessionTokenRef.current || firebaseUserRef.current) {
        apiRequest('/api/account/profile', { method: 'PATCH', body: { language: lang } }).catch(() => {});
      }
    },
    []
  );

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      if (sessionTokenRef.current || firebaseUserRef.current) {
        apiRequest('/api/account/profile', { method: 'PATCH', body: { theme: next } }).catch(() => {});
      }
      return next;
    });
  }, []);

  const t = useCallback((key: string) => translate(language, key), [language]);

  return (
    <AppContext.Provider
      value={{
        user,
        balance,
        authReady,
        isAuthenticated: Boolean(user),
        language,
        setLanguage,
        theme,
        toggleTheme,
        t,
        signInWithGoogle,
        setSessionToken,
        logout,
        refreshAccount,
        notify,
        supportOpen,
        setSupportOpen,
      }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-lg border transition-all ${
              toast.type === 'success'
                ? 'bg-[#26B784] text-white border-[#1e9c70]'
                : toast.type === 'error'
                ? 'bg-[#F53250] text-white border-[#d62441]'
                : 'bg-[#080808] text-white border-neutral-800 dark:bg-white dark:text-[#080808]'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
