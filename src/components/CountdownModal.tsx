import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import type { PracticePosition } from '../types/index.ts';

interface CountdownModalProps {
  position: PracticePosition | null;
  livePrice: number | null;
  onClose: () => void;
  onRefreshPositions: () => Promise<void>;
}

export function CountdownModal({
  position,
  livePrice,
  onClose,
  onRefreshPositions,
}: CountdownModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!position) return;
    if (position.status !== 'open' || !position.expiresAt) {
      setSecondsLeft(0);
      return;
    }

    const computeRemaining = () => {
      const target = new Date(position.expiresAt!).getTime();
      return Math.max(0, Math.ceil((target - Date.now()) / 1000));
    };

    setSecondsLeft(computeRemaining());

    const timer = setInterval(() => {
      const next = computeRemaining();
      setSecondsLeft(next);
      if (next === 0) {
        onRefreshPositions();
      }
    }, 500);

    return () => clearInterval(timer);
  }, [position, onRefreshPositions]);

  if (!position) return null;

  const totalDuration = position.durationSeconds || 60;
  const progress = Math.max(0, Math.min(1, secondsLeft / totalDuration));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const isSettled = position.status !== 'open';
  const isWin = position.status === 'settled_win';
  const isUnresolved = position.status === 'unresolved';
  const isDraw = position.status === 'settled_draw';
  const pnlNum = Number(position.realizedPnl || 0);

  const displayCurrentPrice =
    isSettled && position.closePrice
      ? Number(position.closePrice)
      : livePrice ?? Number(position.entryPrice);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#14181F] rounded-3xl w-full max-w-md shadow-2xl border border-neutral-100 dark:border-neutral-800 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 dark:border-neutral-800">
          <h3 className="font-display font-bold text-lg text-[#080808] dark:text-white">
            {position.symbol}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#8C929B] hover:text-[#080808] dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Countdown Ring or Settlement Result */}
        <div className="px-6 pt-6 pb-4 flex flex-col items-center">
          {!isSettled ? (
            <div className="relative w-32 h-32 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  className="text-neutral-200 dark:text-neutral-800"
                  strokeWidth="8"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="#FFD500"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{ transition: 'stroke-dashoffset 0.45s linear' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-num text-3xl font-bold text-[#080808] dark:text-white">
                  {secondsLeft}
                </span>
                <span className="text-[11px] text-[#8C929B]">sec</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center py-2">
              {isWin ? (
                <CheckCircle2 className="w-14 h-14 text-[#26B784] mb-2" />
              ) : isUnresolved ? (
                <AlertTriangle className="w-14 h-14 text-amber-500 mb-2" />
              ) : isDraw ? (
                <Clock className="w-14 h-14 text-[#8C929B] mb-2" />
              ) : (
                <AlertTriangle className="w-14 h-14 text-[#F53250] mb-2" />
              )}
              <div
                className={`font-num text-2xl font-bold ${
                  pnlNum > 0
                    ? 'text-[#26B784]'
                    : pnlNum < 0
                    ? 'text-[#F53250]'
                    : 'text-[#080808] dark:text-white'
                }`}
              >
                {pnlNum > 0 ? '+' : ''}
                {pnlNum.toFixed(2)} USDT
              </div>
              <p className="text-xs text-[#8C929B] mt-1">
                {isUnresolved
                  ? 'Market data unavailable at expiration — reserved practice credits returned.'
                  : `Practice Contract Settled (${position.status.replace('settled_', '').toUpperCase()})`}
              </p>
            </div>
          )}

          {/* Details Card matching Reference Screenshot 2 */}
          <div className="mt-5 w-full rounded-2xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#8C929B]">Opening Price</span>
              <span className="font-num font-semibold text-[#080808] dark:text-white">
                {Number(position.entryPrice).toFixed(4)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-neutral-200/60 dark:border-neutral-800 pt-2.5">
              <span className="text-[#8C929B]">
                {isSettled ? 'Closing Price' : 'Current Market Price'}
              </span>
              <span className="font-num font-semibold text-[#080808] dark:text-white">
                {displayCurrentPrice ? displayCurrentPrice.toFixed(4) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-neutral-200/60 dark:border-neutral-800 pt-2.5">
              <span className="text-[#8C929B]">Direction</span>
              <span
                className={`font-semibold ${
                  position.direction === 'up' || position.direction === 'long'
                    ? 'text-[#26B784]'
                    : 'text-[#F53250]'
                }`}
              >
                {position.direction === 'up' ? 'Up (Call)' : 'Down (Put)'}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-neutral-200/60 dark:border-neutral-800 pt-2.5">
              <span className="text-[#8C929B]">Practice Stake</span>
              <span className="font-num font-semibold text-[#080808] dark:text-white">
                {Number(position.stakeAmount).toFixed(2)} USDT
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-neutral-200/60 dark:border-neutral-800 pt-2.5">
              <span className="text-[#8C929B]">Contract Duration</span>
              <span className="font-num font-semibold text-[#080808] dark:text-white">
                {totalDuration} S
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-neutral-200/60 dark:border-neutral-800 pt-2.5">
              <span className="text-[#8C929B]">Status</span>
              <span className="font-medium text-[#080808] dark:text-white capitalize">
                {position.status.replace('_', ' ')}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-[#8C929B] text-center mt-3">
            Closing this window does not cancel the contract. Timing and settlement are enforced server-side.
          </p>

          <button
            type="button"
            onClick={onClose}
            className="mt-4 w-full py-3.5 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
