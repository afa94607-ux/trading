import { db } from '../../src/db/index.ts';
import { marketDataCache } from '../../src/db/schema.ts';
import { CANONICAL_PAIRS, ensureTradingPairsSeeded } from '../database/users.ts';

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
  time: number; // UNIX seconds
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

const BINANCE_SYMBOLS: Record<string, string> = {
  'BTC-USDT': 'BTCUSDT',
  'ETH-USDT': 'ETHUSDT',
  'SOL-USDT': 'SOLUSDT',
  'DOGE-USDT': 'DOGEUSDT',
  'XRP-USDT': 'XRPUSDT',
  'BNB-USDT': 'BNBUSDT',
  'ADA-USDT': 'ADAUSDT',
  'TRX-USDT': 'TRXUSDT',
  'XAU/USD': 'PAXGUSDT',
};

const KRAKEN_PAIRS: Record<string, string> = {
  'BTC-USDT': 'XBTUSDT',
  'ETH-USDT': 'ETHUSDT',
  'SOL-USDT': 'SOLUSDT',
  'DOGE-USDT': 'XDGUSDT',
  'XRP-USDT': 'XRPUSDT',
  'ADA-USDT': 'ADAUSDT',
  'TRX-USDT': 'TRXUSD',
  'XAU/USD': 'PAXGUSD',
};

const COINBASE_PRODUCTS: Record<string, string> = {
  'BTC-USDT': 'BTC-USD',
  'ETH-USDT': 'ETH-USD',
  'SOL-USDT': 'SOL-USD',
  'DOGE-USDT': 'DOGE-USD',
  'XRP-USDT': 'XRP-USD',
  'ADA-USDT': 'ADA-USD',
};

const tickerStore = new Map<string, MarketTicker>();
const orderBookCache = new Map<string, { data: MarketOrderBook; expiresAt: number }>();
const candleCache = new Map<string, { data: MarketCandlesResponse; expiresAt: number }>();

let lastFullRefresh = 0;
let refreshInFlight: Promise<void> | null = null;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AurexExchange/1.0',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function initUnavailableDefaults() {
  const now = new Date().toISOString();
  for (const p of CANONICAL_PAIRS) {
    if (!tickerStore.has(p.symbol)) {
      tickerStore.set(p.symbol, {
        symbol: p.symbol,
        baseAsset: p.baseAsset,
        quoteAsset: p.quoteAsset,
        name: p.name,
        category: p.category,
        pricePrecision: p.pricePrecision,
        qtyPrecision: p.qtyPrecision,
        minOrderSize: Number(p.minOrderSize),
        lastPrice: null,
        change24h: null,
        high24h: null,
        low24h: null,
        volume24h: null,
        sparkline: [],
        source: 'provider_pending',
        status: 'unavailable',
        updatedAt: now,
      });
    }
  }
}

initUnavailableDefaults();

async function refreshCryptoTickers() {
  const now = new Date().toISOString();
  const binanceKeys = Object.values(BINANCE_SYMBOLS);
  const query = encodeURIComponent(JSON.stringify(binanceKeys));

  // Primary: Binance Global or Binance US public 24hr ticker
  let binanceRows = await fetchJsonWithTimeout<
    Array<{
      symbol: string;
      lastPrice: string;
      priceChangePercent: string;
      highPrice: string;
      lowPrice: string;
      volume: string;
    }>
  >(`https://api.binance.com/api/v3/ticker/24hr?symbols=${query}`);

  let providerName = 'Binance Public API';
  if (!binanceRows || !Array.isArray(binanceRows) || binanceRows.length === 0) {
    binanceRows = await fetchJsonWithTimeout<
      Array<{
        symbol: string;
        lastPrice: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
        volume: string;
      }>
    >(`https://api.binance.us/api/v3/ticker/24hr?symbols=${query}`);
    providerName = 'Binance.US Public API';
  }

  const filled = new Set<string>();

  if (binanceRows && Array.isArray(binanceRows)) {
    const byBinanceSym = new Map(binanceRows.map((r) => [r.symbol, r]));
    for (const [symbol, bSym] of Object.entries(BINANCE_SYMBOLS)) {
      const row = byBinanceSym.get(bSym);
      if (!row) continue;
      const price = Number(row.lastPrice);
      if (!Number.isFinite(price) || price <= 0) continue;
      const existing = tickerStore.get(symbol)!;
      const spark = [...existing.sparkline, price].slice(-20);
      tickerStore.set(symbol, {
        ...existing,
        lastPrice: price,
        change24h: Number(row.priceChangePercent),
        high24h: Number(row.highPrice),
        low24h: Number(row.lowPrice),
        volume24h: Number(row.volume),
        sparkline: spark,
        source: symbol === 'XAU/USD' ? `${providerName} (PAXG proxy)` : providerName,
        status: 'live',
        updatedAt: now,
      });
      filled.add(symbol);
    }
  }

  // Fallback for any missing crypto pairs: Kraken public ticker
  const missingCrypto = CANONICAL_PAIRS.filter(
    (p) => (p.category === 'crypto' || p.symbol === 'XAU/USD') && !filled.has(p.symbol)
  );
  if (missingCrypto.length > 0) {
    const kPairs = missingCrypto
      .map((p) => KRAKEN_PAIRS[p.symbol])
      .filter(Boolean)
      .join(',');
    if (kPairs) {
      const kResp = await fetchJsonWithTimeout<{
        result?: Record<string, { c: [string, string]; o: string; h: [string, string]; l: [string, string]; v: [string, string] }>;
      }>(`https://api.kraken.com/0/public/Ticker?pair=${kPairs}`);
      if (kResp?.result) {
        for (const p of missingCrypto) {
          const target = KRAKEN_PAIRS[p.symbol];
          if (!target) continue;
          const entry =
            kResp.result[target] ||
            Object.entries(kResp.result).find(([k]) => k.includes(p.baseAsset))?.[1];
          if (!entry) continue;
          const last = Number(entry.c[0]);
          const open = Number(entry.o);
          if (!Number.isFinite(last) || last <= 0) continue;
          const change = open > 0 ? ((last - open) / open) * 100 : 0;
          const existing = tickerStore.get(p.symbol)!;
          tickerStore.set(p.symbol, {
            ...existing,
            lastPrice: last,
            change24h: Number(change.toFixed(2)),
            high24h: Number(entry.h[1]),
            low24h: Number(entry.l[1]),
            volume24h: Number(entry.v[1]),
            sparkline: [...existing.sparkline, last].slice(-20),
            source: 'Kraken Public API',
            status: 'live',
            updatedAt: now,
          });
          filled.add(p.symbol);
        }
      }
    }
  }

  // Secondary fallback: Coinbase Exchange for individual missing crypto pairs
  const stillMissing = CANONICAL_PAIRS.filter((p) => p.category === 'crypto' && !filled.has(p.symbol));
  await Promise.all(
    stillMissing.map(async (p) => {
      const product = COINBASE_PRODUCTS[p.symbol];
      if (!product) return;
      const stats = await fetchJsonWithTimeout<{
        last?: string;
        open?: string;
        high?: string;
        low?: string;
        volume?: string;
      }>(`https://api.exchange.coinbase.com/products/${product}/stats`);
      if (!stats?.last) return;
      const last = Number(stats.last);
      const open = Number(stats.open ?? last);
      if (!Number.isFinite(last) || last <= 0) return;
      const change = open > 0 ? ((last - open) / open) * 100 : 0;
      const existing = tickerStore.get(p.symbol)!;
      tickerStore.set(p.symbol, {
        ...existing,
        lastPrice: last,
        change24h: Number(change.toFixed(2)),
        high24h: Number(stats.high ?? last),
        low24h: Number(stats.low ?? last),
        volume24h: Number(stats.volume ?? 0),
        sparkline: [...existing.sparkline, last].slice(-20),
        source: 'Coinbase Exchange Public API',
        status: 'live',
        updatedAt: now,
      });
    })
  );
}

async function refreshForexTickers() {
  const now = new Date().toISOString();
  // Primary: Open Exchange Rates (free documented endpoint, USD base)
  const fx = await fetchJsonWithTimeout<{
    result?: string;
    rates?: Record<string, number>;
    time_last_update_utc?: string;
  }>('https://open.er-api.com/v6/latest/USD');

  // Also check Frankfurter for previous business day to compute real % change
  const yesterday = new Date(Date.now() - 86400_000 * 3).toISOString().slice(0, 10);
  const frankHist = await fetchJsonWithTimeout<{
    rates?: Record<string, Record<string, number>>;
  }>(`https://api.frankfurter.app/${yesterday}..?from=USD&to=EUR,JPY,GBP,AUD,CHF,NZD`);

  const rates = fx?.rates;
  if (!rates) return;

  const histDates = frankHist?.rates ? Object.keys(frankHist.rates).sort() : [];
  const prevRates = histDates.length >= 2 ? frankHist!.rates![histDates[histDates.length - 2]] : null;

  const computePair = (symbol: string, r: Record<string, number>): number | null => {
    switch (symbol) {
      case 'EUR/USD':
        return r.EUR ? 1 / r.EUR : null;
      case 'USD/JPY':
        return r.JPY ?? null;
      case 'GBP/USD':
        return r.GBP ? 1 / r.GBP : null;
      case 'GBP/AUD':
        return r.GBP && r.AUD ? r.AUD / r.GBP : null;
      case 'USD/CHF':
        return r.CHF ?? null;
      case 'NZD/USD':
        return r.NZD ? 1 / r.NZD : null;
      default:
        return null;
    }
  };

  for (const p of CANONICAL_PAIRS.filter((x) => x.category === 'forex')) {
    const current = computePair(p.symbol, rates);
    if (current == null || !Number.isFinite(current)) continue;
    const prev = prevRates ? computePair(p.symbol, prevRates) : null;
    const change = prev && prev > 0 ? ((current - prev) / prev) * 100 : 0;

    // Build real sparkline from recent daily Frankfurter rates if available
    const spark: number[] = [];
    if (frankHist?.rates) {
      for (const d of histDates) {
        const val = computePair(p.symbol, frankHist.rates[d]);
        if (val != null) spark.push(val);
      }
    }
    spark.push(current);

    const existing = tickerStore.get(p.symbol)!;
    tickerStore.set(p.symbol, {
      ...existing,
      lastPrice: Number(current.toFixed(p.pricePrecision)),
      change24h: Number(change.toFixed(2)),
      high24h: Math.max(...spark),
      low24h: Math.min(...spark),
      volume24h: null,
      sparkline: spark.slice(-20),
      source: 'Open ER-API / ECB Frankfurter',
      status: 'live',
      updatedAt: now,
    });
  }
}

async function refreshMetalsTickers() {
  const now = new Date().toISOString();
  const [gold, silver] = await Promise.all([
    fetchJsonWithTimeout<{ price?: number; chp?: number; symbol?: string }>('https://api.gold-api.com/price/XAU'),
    fetchJsonWithTimeout<{ price?: number; chp?: number; symbol?: string }>('https://api.gold-api.com/price/XAG'),
  ]);

  if (gold?.price && Number.isFinite(gold.price)) {
    const existing = tickerStore.get('XAU/USD')!;
    tickerStore.set('XAU/USD', {
      ...existing,
      lastPrice: Number(gold.price.toFixed(2)),
      change24h: typeof gold.chp === 'number' ? Number(gold.chp.toFixed(2)) : existing.change24h ?? 0,
      high24h: existing.high24h ? Math.max(existing.high24h, gold.price) : gold.price,
      low24h: existing.low24h ? Math.min(existing.low24h, gold.price) : gold.price,
      sparkline: [...existing.sparkline, gold.price].slice(-20),
      source: 'Gold-API Spot Feed',
      status: 'live',
      updatedAt: now,
    });
  }

  if (silver?.price && Number.isFinite(silver.price)) {
    const existing = tickerStore.get('XAG/USD')!;
    tickerStore.set('XAG/USD', {
      ...existing,
      lastPrice: Number(silver.price.toFixed(2)),
      change24h: typeof silver.chp === 'number' ? Number(silver.chp.toFixed(2)) : existing.change24h ?? 0,
      high24h: existing.high24h ? Math.max(existing.high24h, silver.price) : silver.price,
      low24h: existing.low24h ? Math.min(existing.low24h, silver.price) : silver.price,
      sparkline: [...existing.sparkline, silver.price].slice(-20),
      source: 'Gold-API Spot Feed',
      status: 'live',
      updatedAt: now,
    });
  }
}

async function persistMarketCacheToDb() {
  try {
    await ensureTradingPairsSeeded();
    for (const ticker of tickerStore.values()) {
      await db
        .insert(marketDataCache)
        .values({
          symbol: ticker.symbol,
          lastPrice: ticker.lastPrice != null ? ticker.lastPrice.toFixed(8) : null,
          change24h: ticker.change24h != null ? ticker.change24h.toFixed(4) : null,
          high24h: ticker.high24h != null ? ticker.high24h.toFixed(8) : null,
          low24h: ticker.low24h != null ? ticker.low24h.toFixed(8) : null,
          volume24h: ticker.volume24h != null ? ticker.volume24h.toFixed(8) : null,
          source: ticker.source,
          status: ticker.status,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: marketDataCache.symbol,
          set: {
            lastPrice: ticker.lastPrice != null ? ticker.lastPrice.toFixed(8) : null,
            change24h: ticker.change24h != null ? ticker.change24h.toFixed(4) : null,
            high24h: ticker.high24h != null ? ticker.high24h.toFixed(8) : null,
            low24h: ticker.low24h != null ? ticker.low24h.toFixed(8) : null,
            volume24h: ticker.volume24h != null ? ticker.volume24h.toFixed(8) : null,
            source: ticker.source,
            status: ticker.status,
            updatedAt: new Date(),
          },
        });
    }
  } catch (error) {
    console.error('Non-fatal market cache DB sync error:', error);
  }
}

export async function refreshAllMarkets(force = false): Promise<MarketTicker[]> {
  const now = Date.now();
  if (!force && now - lastFullRefresh < 8000) {
    return Array.from(tickerStore.values());
  }
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      await Promise.all([refreshCryptoTickers(), refreshForexTickers(), refreshMetalsTickers()]);
      lastFullRefresh = Date.now();
      // Background DB cache sync without blocking response
      void persistMarketCacheToDb();
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  await refreshInFlight;
  return Array.from(tickerStore.values());
}

export async function getMarketTicker(symbol: string, force = false): Promise<MarketTicker | null> {
  await refreshAllMarkets(force);
  return tickerStore.get(symbol) ?? null;
}

export async function getOrderBook(symbol: string): Promise<MarketOrderBook> {
  const cached = orderBookCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const ticker = await getMarketTicker(symbol);
  const now = new Date().toISOString();

  const bSym = BINANCE_SYMBOLS[symbol];
  if (bSym) {
    let raw = await fetchJsonWithTimeout<{ bids?: [string, string][]; asks?: [string, string][] }>(
      `https://api.binance.com/api/v3/depth?symbol=${bSym}&limit=10`
    );
    let source = 'Binance Public Order Book';
    if (!raw?.bids?.length) {
      raw = await fetchJsonWithTimeout<{ bids?: [string, string][]; asks?: [string, string][] }>(
        `https://api.binance.us/api/v3/depth?symbol=${bSym}&limit=10`
      );
      source = 'Binance.US Public Order Book';
    }

    if (raw?.bids?.length && raw?.asks?.length) {
      let bidCum = 0;
      const bids: OrderBookLevel[] = raw.bids.slice(0, 8).map(([p, q]) => {
        const qty = Number(q);
        bidCum += qty;
        return { price: Number(p), quantity: qty, total: bidCum };
      });
      let askCum = 0;
      const asks: OrderBookLevel[] = raw.asks.slice(0, 8).map(([p, q]) => {
        const qty = Number(q);
        askCum += qty;
        return { price: Number(p), quantity: qty, total: askCum };
      });

      const result: MarketOrderBook = {
        symbol,
        lastPrice: ticker?.lastPrice ?? bids[0]?.price ?? null,
        bids,
        asks,
        source,
        status: 'live',
        updatedAt: now,
      };
      orderBookCache.set(symbol, { data: result, expiresAt: Date.now() + 4000 });
      return result;
    }
  }

  // Fallback for crypto / gold: Kraken Depth
  const kPair = KRAKEN_PAIRS[symbol];
  if (kPair) {
    const kDepth = await fetchJsonWithTimeout<{
      result?: Record<string, { bids: [string, string, number][]; asks: [string, string, number][] }>;
    }>(`https://api.kraken.com/0/public/Depth?pair=${kPair}&count=8`);
    const book = kDepth?.result ? Object.values(kDepth.result)[0] : null;
    if (book?.bids?.length && book?.asks?.length) {
      let bidCum = 0;
      const bids = book.bids.slice(0, 8).map(([p, q]) => {
        const qty = Number(q);
        bidCum += qty;
        return { price: Number(p), quantity: qty, total: bidCum };
      });
      let askCum = 0;
      const asks = book.asks.slice(0, 8).map(([p, q]) => {
        const qty = Number(q);
        askCum += qty;
        return { price: Number(p), quantity: qty, total: askCum };
      });
      const result: MarketOrderBook = {
        symbol,
        lastPrice: ticker?.lastPrice ?? bids[0]?.price ?? null,
        bids,
        asks,
        source: 'Kraken Public Order Book',
        status: 'live',
        updatedAt: now,
      };
      orderBookCache.set(symbol, { data: result, expiresAt: Date.now() + 4000 });
      return result;
    }
  }

  // Transparent unavailable status for OTC Forex / Metals without a central L2 order book
  const unavailable: MarketOrderBook = {
    symbol,
    lastPrice: ticker?.lastPrice ?? null,
    bids: [],
    asks: [],
    source: ticker?.source ?? 'unavailable',
    status: ticker?.lastPrice != null ? 'delayed' : 'unavailable',
    note:
      ticker?.category === 'forex' || ticker?.category === 'metals'
        ? 'Centralized L2 order book depth is not published for OTC spot forex/metals reference feeds. Indicative spot price is displayed.'
        : 'Live exchange order book feed is currently unavailable.',
    updatedAt: now,
  };
  orderBookCache.set(symbol, { data: unavailable, expiresAt: Date.now() + 5000 });
  return unavailable;
}

const VALID_INTERVALS = new Set(['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w']);
const KRAKEN_INTERVAL_MINUTES: Record<string, number> = {
  '1m': 1,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '4h': 240,
  '1d': 1440,
  '1w': 10080,
};

export async function getCandles(symbol: string, intervalRaw = '15m'): Promise<MarketCandlesResponse> {
  const interval = VALID_INTERVALS.has(intervalRaw) ? intervalRaw : '15m';
  const cacheKey = `${symbol}:${interval}`;
  const cached = candleCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const now = new Date().toISOString();
  const bSym = BINANCE_SYMBOLS[symbol];
  if (bSym) {
    let raw = await fetchJsonWithTimeout<Array<[number, string, string, string, string, string]>>(
      `https://api.binance.com/api/v3/klines?symbol=${bSym}&interval=${interval}&limit=120`
    );
    let source = 'Binance Public Klines';
    if (!raw || !Array.isArray(raw) || raw.length === 0) {
      raw = await fetchJsonWithTimeout<Array<[number, string, string, string, string, string]>>(
        `https://api.binance.us/api/v3/klines?symbol=${bSym}&interval=${interval}&limit=120`
      );
      source = 'Binance.US Public Klines';
    }
    if (raw && Array.isArray(raw) && raw.length > 0) {
      const candles: CandleBar[] = raw.map((c) => ({
        time: Math.floor(c[0] / 1000),
        open: Number(c[1]),
        high: Number(c[2]),
        low: Number(c[3]),
        close: Number(c[4]),
        volume: Number(c[5]),
      }));
      const result: MarketCandlesResponse = {
        symbol,
        interval,
        candles,
        source,
        status: 'live',
        updatedAt: now,
      };
      candleCache.set(cacheKey, { data: result, expiresAt: Date.now() + 20_000 });
      return result;
    }
  }

  // Fallback: Kraken OHLC
  const kPair = KRAKEN_PAIRS[symbol];
  if (kPair) {
    const mins = KRAKEN_INTERVAL_MINUTES[interval] ?? 15;
    const kOhlc = await fetchJsonWithTimeout<{
      result?: Record<string, Array<[number, string, string, string, string, string, string, number]>>;
    }>(`https://api.kraken.com/0/public/OHLC?pair=${kPair}&interval=${mins}`);
    const list = kOhlc?.result
      ? Object.entries(kOhlc.result).find(([k]) => k !== 'last')?.[1]
      : null;
    if (list && Array.isArray(list) && list.length > 0) {
      const candles: CandleBar[] = list.slice(-120).map((c) => ({
        time: Number(c[0]),
        open: Number(c[1]),
        high: Number(c[2]),
        low: Number(c[3]),
        close: Number(c[4]),
        volume: Number(c[6]),
      }));
      const result: MarketCandlesResponse = {
        symbol,
        interval,
        candles,
        source: 'Kraken Public OHLC',
        status: 'live',
        updatedAt: now,
      };
      candleCache.set(cacheKey, { data: result, expiresAt: Date.now() + 20_000 });
      return result;
    }
  }

  // Forex real historical daily series from ECB Frankfurter
  const pairMeta = CANONICAL_PAIRS.find((p) => p.symbol === symbol);
  if (pairMeta?.category === 'forex') {
    const start = new Date(Date.now() - 86400_000 * 120).toISOString().slice(0, 10);
    const fxSeries = await fetchJsonWithTimeout<{
      rates?: Record<string, Record<string, number>>;
    }>(`https://api.frankfurter.app/${start}..?from=USD&to=EUR,JPY,GBP,AUD,CHF,NZD`);
    if (fxSeries?.rates) {
      const dates = Object.keys(fxSeries.rates).sort();
      const candles: CandleBar[] = [];
      let prevClose: number | null = null;
      for (const d of dates) {
        const r = fxSeries.rates[d];
        let val: number | null = null;
        if (symbol === 'EUR/USD' && r.EUR) val = 1 / r.EUR;
        else if (symbol === 'USD/JPY' && r.JPY) val = r.JPY;
        else if (symbol === 'GBP/USD' && r.GBP) val = 1 / r.GBP;
        else if (symbol === 'GBP/AUD' && r.GBP && r.AUD) val = r.AUD / r.GBP;
        else if (symbol === 'USD/CHF' && r.CHF) val = r.CHF;
        else if (symbol === 'NZD/USD' && r.NZD) val = 1 / r.NZD;
        if (val == null) continue;
        const open = prevClose ?? val;
        const high = Math.max(open, val);
        const low = Math.min(open, val);
        candles.push({
          time: Math.floor(new Date(`${d}T00:00:00Z`).getTime() / 1000),
          open: Number(open.toFixed(pairMeta.pricePrecision)),
          high: Number(high.toFixed(pairMeta.pricePrecision)),
          low: Number(low.toFixed(pairMeta.pricePrecision)),
          close: Number(val.toFixed(pairMeta.pricePrecision)),
          volume: 0,
        });
        prevClose = val;
      }
      if (candles.length > 0) {
        const result: MarketCandlesResponse = {
          symbol,
          interval: '1d',
          candles,
          source: 'ECB Frankfurter Daily Historical Rates',
          status: interval === '1d' || interval === '1w' ? 'live' : 'delayed',
          note:
            interval !== '1d' && interval !== '1w'
              ? 'Public ECB forex feed publishes daily settlement bars; displaying authentic daily history.'
              : undefined,
          updatedAt: now,
        };
        candleCache.set(cacheKey, { data: result, expiresAt: Date.now() + 60_000 });
        return result;
      }
    }
  }

  return {
    symbol,
    interval,
    candles: [],
    source: 'unavailable',
    status: 'unavailable',
    note: 'Historical candlestick feed is currently unavailable from external providers for this instrument.',
    updatedAt: now,
  };
}
