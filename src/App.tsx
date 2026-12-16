import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './hooks/useAppContext.tsx';
import { AppShell } from './layouts/AppShell.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { MarketsPage } from './pages/MarketsPage.tsx';
import { TradePage } from './pages/TradePage.tsx';
import { FinancePage } from './pages/FinancePage.tsx';
import { AccountPage } from './pages/AccountPage.tsx';
import { DepositPage } from './pages/DepositPage.tsx';
import { WithdrawPage } from './pages/WithdrawPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { KycPage } from './pages/KycPage.tsx';
import {
  LoginPage,
  RegisterPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
  TwoFactorPage,
} from './pages/AuthPages.tsx';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          {/* Standalone Welcome & Auth Routes */}
          <Route
            path="/"
            element={
              <AppShell hideNav>
                <WelcomePage />
              </AppShell>
            }
          />
          <Route
            path="/login"
            element={
              <AppShell hideNav>
                <LoginPage />
              </AppShell>
            }
          />
          <Route
            path="/register"
            element={
              <AppShell hideNav>
                <RegisterPage />
              </AppShell>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <AppShell hideNav>
                <ForgotPasswordPage />
              </AppShell>
            }
          />
          <Route
            path="/reset-password"
            element={
              <AppShell hideNav>
                <ResetPasswordPage />
              </AppShell>
            }
          />
          <Route
            path="/verify-email"
            element={
              <AppShell hideNav>
                <VerifyEmailPage />
              </AppShell>
            }
          />
          <Route
            path="/security/2fa"
            element={
              <AppShell hideNav>
                <TwoFactorPage />
              </AppShell>
            }
          />

          {/* Primary Shell Routes */}
          <Route
            path="/home"
            element={
              <AppShell>
                <HomePage />
              </AppShell>
            }
          />
          <Route
            path="/markets"
            element={
              <AppShell>
                <MarketsPage />
              </AppShell>
            }
          />
          <Route
            path="/trade"
            element={<Navigate to="/trade/BTC-USDT" replace />}
          />
          <Route
            path="/trade/:symbol"
            element={
              <AppShell>
                <TradePage />
              </AppShell>
            }
          />
          <Route
            path="/finance"
            element={
              <AppShell>
                <FinancePage />
              </AppShell>
            }
          />
          <Route
            path="/account"
            element={
              <AppShell>
                <AccountPage />
              </AppShell>
            }
          />
          <Route
            path="/deposit"
            element={
              <AppShell>
                <DepositPage />
              </AppShell>
            }
          />
          <Route
            path="/withdraw"
            element={
              <AppShell>
                <WithdrawPage />
              </AppShell>
            }
          />
          <Route
            path="/settings"
            element={
              <AppShell>
                <SettingsPage />
              </AppShell>
            }
          />
          <Route
            path="/kyc"
            element={
              <AppShell>
                <KycPage />
              </AppShell>
            }
          />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
