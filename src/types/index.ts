export type LanguageCode = 'en' | 'zh-CN' | 'zh-TW' | 'km' | 'th' | 'vi' | 'ko' | 'ja';

export interface UserProfile {
  id: number;
  uid: string;
  accountNumber: string;
  email: string;
  maskedEmail: string;
  phone: string | null;
  emailVerified: boolean;
  phoneVerified?: boolean;
  twoFactorEnabled: boolean;
  kycStatus?: string;
  country: string;
  language: LanguageCode;
  theme: 'light' | 'dark';
  displayName: string;
  avatarUrl: string | null;
  preferredCurrency: string;
  notificationsEnabled: boolean;
  priceAlertsEnabled: boolean;
  securityAlertsEnabled: boolean;
  createdAt?: string;
}

export interface PracticeWallet {
  currency: string;
  availableBalance: string;
  reservedMargin: string;
}

export interface AccountBalanceSummary {
  totalAssets: string;
  availableBalance: string;
  reservedMargin: string;
  otherAssetsValueUsdt: string;
  unrealizedPnl: string;
  realizedPnl: string;
  profitPercent: number;
  openPositionCount: number;
  wallets: PracticeWallet[];
}

export interface MarketTicker {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  name: string;
  category: 'crypto' | 'forex' | 'metals';
  pricePrecision: number;
  qtyPrecision: number;
  minOrderSize: number;
  lastPrice: number | null;
  change24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  sparkline: number[];
  source: string;
  status: 'live' | 'delayed' | 'unavailable';
  updatedAt: string;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  total: number;
}

export interface MarketOrderBook {
  symbol: string;
  lastPrice: number | null;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  source: string;
  status: 'live' | 'delayed' | 'unavailable';
  note?: string;
  updatedAt: string;
}

export interface CandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketCandlesResponse {
  symbol: string;
  interval: string;
  candles: CandleBar[];
  source: string;
  status: 'live' | 'delayed' | 'unavailable';
  note?: string;
  updatedAt: string;
}

export interface PracticePosition {
  id: number;
  positionCode: string;
  symbol: string;
  contractType: 'delivery' | 'perpetual' | 'usdt_m';
  direction: 'up' | 'down' | 'long' | 'short';
  marginMode: 'cross' | 'isolated';
  leverage: number;
  quantity: string;
  stakeAmount: string;
  marginUsed: string;
  entryPrice: string;
  closePrice: string | null;
  liquidationPrice: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
  feeAmount: string;
  realizedPnl: string;
  unrealizedPnl: string;
  payoutRate: string | null;
  durationSeconds: number | null;
  openedAt: string;
  expiresAt: string | null;
  closedAt: string | null;
  status: string;
  currentPrice: number | null;
  remainingSeconds: number;
  serverTimeMs: number;
}

export interface PracticeOrder {
  id: number;
  orderCode: string;
  symbol: string;
  contractType: string;
  side: string;
  orderType: string;
  marginMode: string;
  leverage: number;
  durationSeconds: number | null;
  quantity: string;
  limitPrice: string | null;
  executedPrice: string | null;
  notionalAmount: string;
  marginRequired: string;
  feeAmount: string;
  status: string;
  createdAt: string;
}

export interface LedgerEntry {
  id: number;
  currency: string;
  entryType: string;
  amount: string;
  balanceAfter: string;
  referenceType: string;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  ticketCode: string;
  subject: string;
  category: string;
  status: string;
  messages: Array<{ sender: 'user' | 'support'; text: string; timestamp: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}
