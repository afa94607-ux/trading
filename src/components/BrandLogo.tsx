import React from 'react';

export function BrandLogo({ size = 'md', showWordmark = true }: { size?: 'sm' | 'md' | 'lg'; showWordmark?: boolean }) {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="10" fill="#080808" />
        <path
          d="M20 8L31 30H25.2L22.8 24.8H17.2L14.8 30H9L20 8ZM20 15.8L18.4 20.4H21.6L20 15.8Z"
          fill="#FFD500"
        />
        <rect x="16.5" y="27.2" width="7" height="2.6" rx="1.3" fill="#FFFFFF" />
      </svg>
      {showWordmark && (
        <span className={`font-display font-bold tracking-tight text-[#080808] dark:text-white ${textSize}`}>
          Aurex
        </span>
      )}
    </span>
  );
}

const ASSET_COLORS: Record<string, { bg: string; fg: string; label: string }> = {
  BTC: { bg: '#F7931A', fg: '#FFFFFF', label: '₿' },
  ETH: { bg: '#627EEA', fg: '#FFFFFF', label: 'Ξ' },
  SOL: { bg: '#14F195', fg: '#080808', label: '◎' },
  DOGE: { bg: '#C2A633', fg: '#FFFFFF', label: 'Ð' },
  XRP: { bg: '#23292F', fg: '#FFFFFF', label: '✕' },
  BNB: { bg: '#F3BA2F', fg: '#080808', label: '◆' },
  ADA: { bg: '#0033AD', fg: '#FFFFFF', label: '₳' },
  TRX: { bg: '#EB0029', fg: '#FFFFFF', label: 'T' },
  XAU: { bg: '#D4AF37', fg: '#080808', label: 'Au' },
  XAG: { bg: '#9CA3AF', fg: '#080808', label: 'Ag' },
  EUR: { bg: '#003399', fg: '#FFD500', label: '€' },
  USD: { bg: '#1E3A8A', fg: '#FFFFFF', label: '$' },
  GBP: { bg: '#1D4ED8', fg: '#FFFFFF', label: '£' },
  NZD: { bg: '#0F172A', fg: '#FFFFFF', label: 'NZ' },
  USDT: { bg: '#26A17B', fg: '#FFFFFF', label: '₮' },
};

export function AssetIcon({ baseAsset, size = 36 }: { baseAsset: string; size?: number }) {
  const cfg = ASSET_COLORS[baseAsset] ?? { bg: '#374151', fg: '#FFFFFF', label: baseAsset.slice(0, 2) };
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-display font-bold shrink-0 shadow-xs"
      style={{
        width: size,
        height: size,
        backgroundColor: cfg.bg,
        color: cfg.fg,
        fontSize: Math.max(11, Math.round(size * 0.4)),
      }}
      aria-hidden="true"
    >
      {cfg.label}
    </span>
  );
}

export function MiniSparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (!data || data.length < 2) {
    return (
      <div className="w-16 h-7 flex items-center justify-center text-[10px] text-[#8C929B]">
        —
      </div>
    );
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const w = 68;
  const h = 28;
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - 3 - ((v - min) / range) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const stroke = positive ? '#26B784' : '#F53250';
  const fillPath = `M 0,${h} L ${points.join(' L ')} L ${w},${h} Z`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`sp-${positive ? 'g' : 'r'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fillPath} fill={`url(#sp-${positive ? 'g' : 'r'})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}
