import { Router } from 'express';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { orders, contractSettlements } from '../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  placePracticeOrder,
  closePerpetualPosition,
  cancelPendingOrder,
  getEnrichedUserPositions,
} from '../services/tradingEngine.ts';
import { createRateLimiter } from '../security/crypto.ts';

const router = Router();

const orderRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: 'orders',
});

const placeOrderSchema = z.object({
  symbol: z.string().min(3).max(20),
  contractType: z.enum(['delivery', 'perpetual', 'usdt_m']),
  side: z.enum(['up', 'down', 'long', 'short']),
  orderType: z.enum(['market', 'limit']).optional(),
  marginMode: z.enum(['cross', 'isolated']).optional(),
  leverage: z.number().int().min(1).max(50).optional(),
  durationSeconds: z.number().int().optional(),
  amount: z.number().positive().optional(),
  quantity: z.number().positive().optional(),
  limitPrice: z.number().positive().optional(),
  stopLoss: z.number().positive().optional(),
  takeProfit: z.number().positive().optional(),
  idempotencyKey: z.string().max(100).optional(),
});

router.post('/orders', requireAuth, orderRateLimit, async (req: AuthRequest, res) => {
  const parsed = placeOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid order parameters.',
      details: parsed.error.issues.map((i) => i.message),
    });
  }

  try {
    const result = await placePracticeOrder({
      ...parsed.data,
      userId: req.authUser!.id,
    });
    return res.status(201).json({
      ...result,
      serverTimeMs: Date.now(),
    });
  } catch (error: any) {
    const msg = error?.message || 'Failed to place practice order.';
    const status = msg.includes('unavailable') ? 503 : 400;
    return res.status(status).json({ error: msg });
  }
});

router.get('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.authUser!.id))
      .orderBy(desc(orders.createdAt))
      .limit(200);
    return res.json({ orders: rows });
  } catch (error) {
    console.error('Fetch orders error:', error);
    return res.status(500).json({ error: 'Unable to load orders.' });
  }
});

router.post('/orders/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  try {
    const cancelled = await cancelPendingOrder(req.authUser!.id, orderId);
    return res.json({ order: cancelled });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Could not cancel order.' });
  }
});

router.get('/positions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const allPositions = await getEnrichedUserPositions(req.authUser!.id);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const symbolFilter = typeof req.query.symbol === 'string' ? req.query.symbol : '';
    const typeFilter = typeof req.query.contractType === 'string' ? req.query.contractType : '';

    let filtered = allPositions;
    if (statusFilter === 'open') {
      filtered = filtered.filter((p) => p.status === 'open');
    } else if (statusFilter === 'closed') {
      filtered = filtered.filter((p) => p.status !== 'open');
    }
    if (symbolFilter) {
      filtered = filtered.filter((p) => p.symbol === symbolFilter);
    }
    if (typeFilter) {
      filtered = filtered.filter((p) => p.contractType === typeFilter);
    }

    return res.json({
      positions: filtered,
      serverTimeMs: Date.now(),
    });
  } catch (error) {
    console.error('Fetch positions error:', error);
    return res.status(500).json({ error: 'Unable to load positions.' });
  }
});

router.post('/positions/:id/close', requireAuth, async (req: AuthRequest, res) => {
  const positionId = Number(req.params.id);
  if (!Number.isInteger(positionId) || positionId <= 0) {
    return res.status(400).json({ error: 'Invalid position ID.' });
  }
  try {
    const closed = await closePerpetualPosition(req.authUser!.id, positionId, 'closed');
    return res.json({ position: closed });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Unable to close position.' });
  }
});

router.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const allPositions = await getEnrichedUserPositions(req.authUser!.id);
    const closed = allPositions.filter((p) => p.status !== 'open');
    const settlements = await db
      .select()
      .from(contractSettlements)
      .where(eq(contractSettlements.userId, req.authUser!.id))
      .orderBy(desc(contractSettlements.settledAt))
      .limit(200);

    return res.json({
      positions: closed,
      settlements,
    });
  } catch (error) {
    console.error('Fetch history error:', error);
    return res.status(500).json({ error: 'Unable to load trading history.' });
  }
});

export default router;
