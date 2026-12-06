import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { favorites } from '../../src/db/schema.ts';
import {
  refreshAllMarkets,
  getMarketTicker,
  getOrderBook,
  getCandles,
} from '../services/marketData.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : '';

    let items = await refreshAllMarkets(force);

    if (category && ['crypto', 'forex', 'metals'].includes(category)) {
      items = items.filter((m) => m.category === category);
    }
    if (search) {
      items = items.filter(
        (m) =>
          m.symbol.toLowerCase().includes(search) ||
          m.name.toLowerCase().includes(search) ||
          m.baseAsset.toLowerCase().includes(search)
      );
    }
    if (sort === 'price_desc') {
      items = [...items].sort((a, b) => (b.lastPrice ?? -1) - (a.lastPrice ?? -1));
    } else if (sort === 'price_asc') {
      items = [...items].sort((a, b) => (a.lastPrice ?? Infinity) - (b.lastPrice ?? Infinity));
    } else if (sort === 'change_desc') {
      items = [...items].sort((a, b) => (b.change24h ?? -999) - (a.change24h ?? -999));
    } else if (sort === 'change_asc') {
      items = [...items].sort((a, b) => (a.change24h ?? 999) - (b.change24h ?? 999));
    }

    return res.json({
      markets: items,
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error loading markets:', error);
    return res.status(500).json({ error: 'Unable to fetch market data.' });
  }
});

router.get('/favorites/list', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({ symbol: favorites.symbol })
      .from(favorites)
      .where(eq(favorites.userId, req.authUser!.id));
    return res.json({ symbols: rows.map((r) => r.symbol) });
  } catch (error) {
    console.error('Error loading favorites:', error);
    return res.status(500).json({ error: 'Unable to load favorites.' });
  }
});

router.post('/favorites/toggle', requireAuth, async (req: AuthRequest, res) => {
  const symbol = typeof req.body?.symbol === 'string' ? req.body.symbol.trim() : '';
  if (!symbol) return res.status(400).json({ error: 'Symbol is required.' });

  try {
    const existing = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, req.authUser!.id), eq(favorites.symbol, symbol)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(favorites).where(eq(favorites.id, existing[0].id));
      return res.json({ symbol, favorited: false });
    } else {
      await db.insert(favorites).values({ userId: req.authUser!.id, symbol });
      return res.json({ symbol, favorited: true });
    }
  } catch (error) {
    console.error('Error toggling favorite:', error);
    return res.status(500).json({ error: 'Unable to update favorites.' });
  }
});

router.get('/:symbol/orderbook', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol);
    const book = await getOrderBook(symbol);
    return res.json(book);
  } catch (error) {
    console.error('Orderbook error:', error);
    return res.status(500).json({ error: 'Unable to load order book.' });
  }
});

router.get('/:symbol/candles', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol);
    const interval = typeof req.query.interval === 'string' ? req.query.interval : '15m';
    const data = await getCandles(symbol, interval);
    return res.json(data);
  } catch (error) {
    console.error('Candles error:', error);
    return res.status(500).json({ error: 'Unable to load candlestick data.' });
  }
});

router.get('/:symbol', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol);
    const ticker = await getMarketTicker(symbol);
    if (!ticker) {
      return res.status(404).json({ error: 'Trading pair not found.' });
    }
    return res.json({ market: ticker });
  } catch (error) {
    console.error('Single market error:', error);
    return res.status(500).json({ error: 'Unable to load market quote.' });
  }
});

export default router;
