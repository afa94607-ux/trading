import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  orders,
  positions,
  practiceWallets,
  ledgerEntries,
  contractSettlements,
  notifications,
} from '../../src/db/schema.ts';
import {
  addDec,
  subDec,
  mulDec,
  gteDec,
  gtDec,
  lteDec,
  toFixedInt,
  fromFixedInt,
  calculatePerpetualMetrics,
  calculateUnrealizedPnl,
  TAKER_FEE_RATE,
} from './decimal.ts';
import { getMarketTicker } from './marketData.ts';
import { CANONICAL_PAIRS, logAudit } from '../database/users.ts';
import { generateRecordCode } from '../security/crypto.ts';

export const DURATION_PAYOUT_TABLE: Record<number, { payoutRate: string; label: string }> = {
  60: { payoutRate: '0.1500', label: '15.00%' },
  180: { payoutRate: '0.3000', label: '30.00%' },
  360: { payoutRate: '0.5000', label: '50.00%' },
  720: { payoutRate: '0.7000', label: '70.00%' },
};

export interface PlaceOrderInput {
  userId: number;
  symbol: string;
  contractType: 'delivery' | 'perpetual' | 'usdt_m';
  side: 'up' | 'down' | 'long' | 'short';
  orderType?: 'market' | 'limit';
  marginMode?: 'cross' | 'isolated';
  leverage?: number;
  durationSeconds?: number;
  amount?: number; // Stake in USDT for delivery / usdt_m
  quantity?: number; // Base asset quantity for perpetual
  limitPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  idempotencyKey?: string;
}

export async function placePracticeOrder(input: PlaceOrderInput) {
  const pair = CANONICAL_PAIRS.find((p) => p.symbol === input.symbol);
  if (!pair) {
    throw new Error('Unsupported trading pair.');
  }

  // Idempotency protection against duplicate submissions
  if (input.idempotencyKey) {
    const existingOrder = await db
      .select()
      .from(orders)
      .where(
        and(eq(orders.userId, input.userId), eq(orders.idempotencyKey, input.idempotencyKey))
      )
      .limit(1);
    if (existingOrder.length > 0) {
      const existingPos = await db
        .select()
        .from(positions)
        .where(eq(positions.orderId, existingOrder[0].id))
        .limit(1);
      return { order: existingOrder[0], position: existingPos[0] ?? null, duplicate: true };
    }
  }

  const ticker = await getMarketTicker(input.symbol);
  if (!ticker || ticker.lastPrice == null || ticker.status === 'unavailable') {
    throw new Error(
      `Live market price for ${input.symbol} is currently unavailable. Practice order cannot be opened without a verified market quote.`
    );
  }

  const livePriceStr = ticker.lastPrice.toFixed(8);

  if (input.contractType === 'delivery' || input.contractType === 'usdt_m') {
    const duration = input.durationSeconds ?? 60;
    const durConfig = DURATION_PAYOUT_TABLE[duration];
    if (!durConfig) {
      throw new Error('Invalid contract duration. Allowed values: 60, 180, 360, or 720 seconds.');
    }
    if (input.side !== 'up' && input.side !== 'down') {
      throw new Error('Direction must be up or down for timed practice contracts.');
    }
    const stake = input.amount ?? 0;
    if (!Number.isFinite(stake) || stake < 10 || stake > 1_000_000) {
      throw new Error('Practice contract amount must be between 10 and 1,000,000 USDT.');
    }

    const stakeStr = stake.toFixed(8);
    const feeStr = '0.00000000';
    const openedAt = new Date();
    const expiresAt = new Date(openedAt.getTime() + duration * 1000);
    const orderCode = generateRecordCode('ORD');
    const positionCode = generateRecordCode('POS');

    const result = await db.transaction(async (tx) => {
      const walletRows = await tx
        .select()
        .from(practiceWallets)
        .where(and(eq(practiceWallets.userId, input.userId), eq(practiceWallets.currency, 'USDT')))
        .for('update');

      const wallet = walletRows[0];
      if (!wallet || !gteDec(wallet.availableBalance, stakeStr)) {
        throw new Error('Insufficient available USDT practice balance.');
      }

      const newAvailable = subDec(wallet.availableBalance, stakeStr);
      const newReserved = addDec(wallet.reservedMargin, stakeStr);

      await tx
        .update(practiceWallets)
        .set({
          availableBalance: newAvailable,
          reservedMargin: newReserved,
          updatedAt: new Date(),
        })
        .where(eq(practiceWallets.id, wallet.id));

      const [order] = await tx
        .insert(orders)
        .values({
          orderCode,
          userId: input.userId,
          symbol: input.symbol,
          contractType: input.contractType,
          side: input.side,
          orderType: 'market',
          marginMode: input.marginMode ?? 'cross',
          leverage: 1,
          durationSeconds: duration,
          payoutRate: durConfig.payoutRate,
          quantity: stakeStr,
          executedPrice: livePriceStr,
          notionalAmount: stakeStr,
          marginRequired: stakeStr,
          feeAmount: feeStr,
          status: 'filled',
          idempotencyKey: input.idempotencyKey || null,
        })
        .returning();

      const [position] = await tx
        .insert(positions)
        .values({
          positionCode,
          userId: input.userId,
          orderId: order.id,
          symbol: input.symbol,
          contractType: input.contractType,
          direction: input.side,
          marginMode: input.marginMode ?? 'cross',
          leverage: 1,
          quantity: stakeStr,
          stakeAmount: stakeStr,
          marginUsed: stakeStr,
          entryPrice: livePriceStr,
          feeAmount: feeStr,
          payoutRate: durConfig.payoutRate,
          durationSeconds: duration,
          openedAt,
          expiresAt,
          status: 'open',
        })
        .returning();

      await tx.insert(ledgerEntries).values({
        userId: input.userId,
        currency: 'USDT',
        entryType: 'order_margin_lock',
        amount: `-${stakeStr}`,
        balanceAfter: newAvailable,
        referenceType: 'position',
        referenceId: position.positionCode,
        description: `Reserved ${stake.toFixed(2)} USDT for ${duration}s ${input.symbol} ${input.side.toUpperCase()} practice contract`,
      });

      return { order, position };
    });

    await logAudit({
      userId: input.userId,
      action: 'place_practice_order',
      resourceType: 'position',
      resourceId: result.position.positionCode,
      details: { symbol: input.symbol, contractType: input.contractType, side: input.side, stake, duration },
    });

    return result;
  }

  // Perpetual Practice Contract
  if (input.side !== 'long' && input.side !== 'short') {
    throw new Error('Perpetual side must be long or short.');
  }
  const leverage = Math.max(1, Math.min(50, Math.floor(input.leverage ?? 1)));
  const qty = input.quantity ?? 0;
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Order quantity must be greater than zero.');
  }

  const orderType = input.orderType === 'limit' ? 'limit' : 'market';
  const execPriceStr =
    orderType === 'limit' && input.limitPrice && input.limitPrice > 0
      ? input.limitPrice.toFixed(8)
      : livePriceStr;

  const metrics = calculatePerpetualMetrics({
    side: input.side,
    entryPrice: execPriceStr,
    quantity: qty.toFixed(8),
    leverage,
    feeRate: TAKER_FEE_RATE,
  });

  if (lteDec(metrics.notionalAmount, '5.00000000')) {
    throw new Error('Minimum perpetual practice notional value is 5 USDT.');
  }

  const totalCost = addDec(metrics.requiredMargin, metrics.feeAmount);
  const orderCode = generateRecordCode('ORD');
  const positionCode = generateRecordCode('POS');

  const result = await db.transaction(async (tx) => {
    const walletRows = await tx
      .select()
      .from(practiceWallets)
      .where(and(eq(practiceWallets.userId, input.userId), eq(practiceWallets.currency, 'USDT')))
      .for('update');

    const wallet = walletRows[0];
    if (!wallet || !gteDec(wallet.availableBalance, totalCost)) {
      throw new Error('Insufficient available USDT practice balance for required margin and fees.');
    }

    const newAvailable = subDec(wallet.availableBalance, totalCost);
    const newReserved = addDec(wallet.reservedMargin, metrics.requiredMargin);

    await tx
      .update(practiceWallets)
      .set({
        availableBalance: newAvailable,
        reservedMargin: newReserved,
        updatedAt: new Date(),
      })
      .where(eq(practiceWallets.id, wallet.id));

    const isPendingLimit =
      orderType === 'limit' &&
      ((input.side === 'long' && toFixedInt(execPriceStr) < toFixedInt(livePriceStr)) ||
        (input.side === 'short' && toFixedInt(execPriceStr) > toFixedInt(livePriceStr)));

    const [order] = await tx
      .insert(orders)
      .values({
        orderCode,
        userId: input.userId,
        symbol: input.symbol,
        contractType: 'perpetual',
        side: input.side,
        orderType,
        marginMode: input.marginMode ?? 'cross',
        leverage,
        quantity: qty.toFixed(8),
        limitPrice: orderType === 'limit' ? execPriceStr : null,
        executedPrice: isPendingLimit ? null : livePriceStr,
        notionalAmount: metrics.notionalAmount,
        marginRequired: metrics.requiredMargin,
        feeAmount: metrics.feeAmount,
        stopLoss: input.stopLoss && input.stopLoss > 0 ? input.stopLoss.toFixed(8) : null,
        takeProfit: input.takeProfit && input.takeProfit > 0 ? input.takeProfit.toFixed(8) : null,
        status: isPendingLimit ? 'pending' : 'filled',
        idempotencyKey: input.idempotencyKey || null,
      })
      .returning();

    let position = null;
    if (!isPendingLimit) {
      const [pos] = await tx
        .insert(positions)
        .values({
          positionCode,
          userId: input.userId,
          orderId: order.id,
          symbol: input.symbol,
          contractType: 'perpetual',
          direction: input.side,
          marginMode: input.marginMode ?? 'cross',
          leverage,
          quantity: qty.toFixed(8),
          stakeAmount: metrics.notionalAmount,
          marginUsed: metrics.requiredMargin,
          entryPrice: livePriceStr,
          liquidationPrice: metrics.liquidationPrice,
          stopLoss: input.stopLoss && input.stopLoss > 0 ? input.stopLoss.toFixed(8) : null,
          takeProfit: input.takeProfit && input.takeProfit > 0 ? input.takeProfit.toFixed(8) : null,
          feeAmount: metrics.feeAmount,
          openedAt: new Date(),
          status: 'open',
        })
        .returning();
      position = pos;
    }

    await tx.insert(ledgerEntries).values({
      userId: input.userId,
      currency: 'USDT',
      entryType: 'order_margin_lock',
      amount: `-${totalCost}`,
      balanceAfter: newAvailable,
      referenceType: isPendingLimit ? 'order' : 'position',
      referenceId: isPendingLimit ? order.orderCode : position!.positionCode,
      description: `Perpetual ${input.side.toUpperCase()} ${qty} ${input.symbol} (${leverage}x ${input.marginMode ?? 'cross'}) margin + fee`,
    });

    return { order, position };
  });

  await logAudit({
    userId: input.userId,
    action: 'place_perpetual_order',
    resourceType: 'order',
    resourceId: result.order.orderCode,
    details: { symbol: input.symbol, side: input.side, leverage, qty, orderType },
  });

  return result;
}

/**
 * Atomically settles expired fixed-duration & USDT-M contracts using authoritative live market prices.
 */
export async function settleDueContracts(userId?: number) {
  try {
    const now = new Date();
    const whereClause = userId
      ? and(
          eq(positions.userId, userId),
          eq(positions.status, 'open'),
          lte(positions.expiresAt, now)
        )
      : and(eq(positions.status, 'open'), lte(positions.expiresAt, now));

    const duePositions = await db.select().from(positions).where(whereClause).limit(50);
    if (duePositions.length === 0) return;

    for (const pos of duePositions) {
      if (pos.contractType === 'perpetual' || !pos.expiresAt) continue;

      const ticker = await getMarketTicker(pos.symbol);
      const hasReliablePrice = ticker != null && ticker.lastPrice != null && ticker.status !== 'unavailable';
      const closingPriceStr = hasReliablePrice ? ticker!.lastPrice!.toFixed(8) : null;

      await db.transaction(async (tx) => {
        // Re-check row with lock to prevent duplicate settlement
        const locked = await tx
          .select()
          .from(positions)
          .where(and(eq(positions.id, pos.id), eq(positions.status, 'open')))
          .for('update');
        if (locked.length === 0) return;
        const p = locked[0];

        const walletRows = await tx
          .select()
          .from(practiceWallets)
          .where(and(eq(practiceWallets.userId, p.userId), eq(practiceWallets.currency, 'USDT')))
          .for('update');
        const wallet = walletRows[0];
        if (!wallet) return;

        let newStatus = 'unresolved';
        let outcome = 'unresolved';
        let payoutAmount = p.stakeAmount; // Default refund if unresolved
        let pnlAmount = '0.00000000';

        if (hasReliablePrice && closingPriceStr) {
          const openInt = toFixedInt(p.entryPrice);
          const closeInt = toFixedInt(closingPriceStr);

          if (closeInt === openInt) {
            newStatus = 'settled_draw';
            outcome = 'draw';
            payoutAmount = p.stakeAmount;
            pnlAmount = '0.00000000';
          } else {
            const isWin =
              (p.direction === 'up' && closeInt > openInt) ||
              (p.direction === 'down' && closeInt < openInt);
            if (isWin) {
              const profit = mulDec(p.stakeAmount, p.payoutRate ?? '0.1500');
              newStatus = 'settled_win';
              outcome = 'win';
              payoutAmount = addDec(p.stakeAmount, profit);
              pnlAmount = profit;
            } else {
              newStatus = 'settled_loss';
              outcome = 'loss';
              payoutAmount = '0.00000000';
              pnlAmount = `-${p.stakeAmount}`;
            }
          }
        }

        const updatedReserved = subDec(wallet.reservedMargin, p.marginUsed);
        const safeReserved = gtDec(updatedReserved, '0') ? updatedReserved : '0.00000000';
        const updatedAvailable = addDec(wallet.availableBalance, payoutAmount);

        await tx
          .update(practiceWallets)
          .set({
            availableBalance: updatedAvailable,
            reservedMargin: safeReserved,
            updatedAt: new Date(),
          })
          .where(eq(practiceWallets.id, wallet.id));

        await tx
          .update(positions)
          .set({
            closePrice: closingPriceStr,
            realizedPnl: pnlAmount,
            closedAt: new Date(),
            status: newStatus,
          })
          .where(eq(positions.id, p.id));

        await tx
          .insert(contractSettlements)
          .values({
            positionId: p.id,
            userId: p.userId,
            symbol: p.symbol,
            openingPrice: p.entryPrice,
            closingPrice: closingPriceStr,
            priceSource: ticker?.source ?? 'unavailable',
            outcome,
            payoutAmount,
            pnlAmount,
          })
          .onConflictDoNothing({ target: contractSettlements.positionId });

        if (gtDec(payoutAmount, '0')) {
          await tx.insert(ledgerEntries).values({
            userId: p.userId,
            currency: 'USDT',
            entryType: outcome === 'unresolved' ? 'unresolved_refund' : 'settlement_payout',
            amount: payoutAmount,
            balanceAfter: updatedAvailable,
            referenceType: 'position',
            referenceId: p.positionCode,
            description:
              outcome === 'unresolved'
                ? `Unresolved ${p.symbol} contract refunded due to missing market data`
                : `Settled ${p.symbol} ${p.durationSeconds}s ${p.direction.toUpperCase()} contract (${outcome.toUpperCase()})`,
          });
        }

        await tx.insert(notifications).values({
          userId: p.userId,
          title: `Practice Contract Settled: ${p.symbol}`,
          message:
            outcome === 'unresolved'
              ? `Position ${p.positionCode} was marked unresolved due to missing market data; ${Number(p.stakeAmount).toFixed(2)} USDT was returned.`
              : `Position ${p.positionCode} (${p.direction.toUpperCase()}) closed at ${Number(closingPriceStr).toFixed(2)}. Result: ${outcome.toUpperCase()} (${Number(pnlAmount) >= 0 ? '+' : ''}${Number(pnlAmount).toFixed(2)} USDT).`,
          category: 'trade',
        });
      });
    }
  } catch (error) {
    console.error('Error settling due contracts:', error);
  }
}

/**
 * Evaluates pending limit orders and perpetual liquidation / stop-loss / take-profit rules.
 */
export async function evaluatePerpetualRules(userId: number) {
  try {
    // 1. Trigger pending limit orders if market reached limit price
    const pendingOrders = await db
      .select()
      .from(orders)
      .where(and(eq(orders.userId, userId), eq(orders.status, 'pending')))
      .limit(20);

    for (const ord of pendingOrders) {
      const ticker = await getMarketTicker(ord.symbol);
      if (!ticker || ticker.lastPrice == null || !ord.limitPrice) continue;
      const mark = toFixedInt(ticker.lastPrice.toFixed(8));
      const lim = toFixedInt(ord.limitPrice);
      const shouldFill =
        (ord.side === 'long' && mark <= lim) || (ord.side === 'short' && mark >= lim);
      if (!shouldFill) continue;

      const metrics = calculatePerpetualMetrics({
        side: ord.side as 'long' | 'short',
        entryPrice: ord.limitPrice,
        quantity: ord.quantity,
        leverage: ord.leverage,
      });

      await db.transaction(async (tx) => {
        const locked = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, ord.id), eq(orders.status, 'pending')))
          .for('update');
        if (locked.length === 0) return;

        await tx
          .update(orders)
          .set({ status: 'filled', executedPrice: ord.limitPrice, updatedAt: new Date() })
          .where(eq(orders.id, ord.id));

        await tx.insert(positions).values({
          positionCode: generateRecordCode('POS'),
          userId: ord.userId,
          orderId: ord.id,
          symbol: ord.symbol,
          contractType: 'perpetual',
          direction: ord.side,
          marginMode: ord.marginMode,
          leverage: ord.leverage,
          quantity: ord.quantity,
          stakeAmount: ord.notionalAmount,
          marginUsed: ord.marginRequired,
          entryPrice: ord.limitPrice!,
          liquidationPrice: metrics.liquidationPrice,
          stopLoss: ord.stopLoss,
          takeProfit: ord.takeProfit,
          feeAmount: ord.feeAmount,
          openedAt: new Date(),
          status: 'open',
        });
      });
    }

    // 2. Check open perpetual positions for liquidation / SL / TP
    const openPerps = await db
      .select()
      .from(positions)
      .where(
        and(
          eq(positions.userId, userId),
          eq(positions.contractType, 'perpetual'),
          eq(positions.status, 'open')
        )
      );

    for (const pos of openPerps) {
      const ticker = await getMarketTicker(pos.symbol);
      if (!ticker || ticker.lastPrice == null) continue;
      const mark = toFixedInt(ticker.lastPrice.toFixed(8));
      const isLong = pos.direction === 'long';

      if (pos.liquidationPrice) {
        const liq = toFixedInt(pos.liquidationPrice);
        if ((isLong && mark <= liq) || (!isLong && mark >= liq)) {
          await closePerpetualPosition(userId, pos.id, 'liquidated');
          continue;
        }
      }
      if (pos.stopLoss) {
        const sl = toFixedInt(pos.stopLoss);
        if ((isLong && mark <= sl) || (!isLong && mark >= sl)) {
          await closePerpetualPosition(userId, pos.id, 'closed');
          continue;
        }
      }
      if (pos.takeProfit) {
        const tp = toFixedInt(pos.takeProfit);
        if ((isLong && mark >= tp) || (!isLong && mark <= tp)) {
          await closePerpetualPosition(userId, pos.id, 'closed');
          continue;
        }
      }
    }
  } catch (error) {
    console.error('Error evaluating perpetual rules:', error);
  }
}

export async function closePerpetualPosition(
  userId: number,
  positionId: number,
  targetStatus: 'closed' | 'liquidated' = 'closed'
) {
  const existing = await db
    .select()
    .from(positions)
    .where(and(eq(positions.id, positionId), eq(positions.userId, userId)))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Position not found.');
  }
  const pos = existing[0];
  if (pos.status !== 'open') {
    throw new Error('Position is already closed.');
  }
  if (pos.contractType !== 'perpetual') {
    throw new Error('Timed practice contracts settle automatically at expiration.');
  }

  const ticker = await getMarketTicker(pos.symbol);
  if (!ticker || ticker.lastPrice == null) {
    throw new Error(`Live price for ${pos.symbol} is unavailable; unable to close position right now.`);
  }
  const closePriceStr = ticker.lastPrice.toFixed(8);

  const rawPnl = calculateUnrealizedPnl({
    side: pos.direction as 'long' | 'short',
    entryPrice: pos.entryPrice,
    markPrice: closePriceStr,
    quantity: pos.quantity,
  });

  const closingNotional = mulDec(closePriceStr, pos.quantity);
  const closingFee = mulDec(closingNotional, TAKER_FEE_RATE);
  const netPnl = targetStatus === 'liquidated' ? `-${pos.marginUsed}` : subDec(rawPnl, closingFee);

  // Payout returned to available balance = max(0, marginUsed + netPnl)
  const rawReturn = addDec(pos.marginUsed, netPnl);
  const returnAmount = gtDec(rawReturn, '0') ? rawReturn : '0.00000000';
  const totalFee = addDec(pos.feeAmount, closingFee);

  const updated = await db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(positions)
      .where(and(eq(positions.id, pos.id), eq(positions.status, 'open')))
      .for('update');
    if (locked.length === 0) {
      throw new Error('Position is already closed.');
    }

    const walletRows = await tx
      .select()
      .from(practiceWallets)
      .where(and(eq(practiceWallets.userId, userId), eq(practiceWallets.currency, 'USDT')))
      .for('update');
    const wallet = walletRows[0];
    if (!wallet) throw new Error('Practice wallet not found.');

    const nextReserved = subDec(wallet.reservedMargin, pos.marginUsed);
    const safeReserved = gtDec(nextReserved, '0') ? nextReserved : '0.00000000';
    const nextAvailable = addDec(wallet.availableBalance, returnAmount);

    await tx
      .update(practiceWallets)
      .set({
        availableBalance: nextAvailable,
        reservedMargin: safeReserved,
        updatedAt: new Date(),
      })
      .where(eq(practiceWallets.id, wallet.id));

    const [closedPos] = await tx
      .update(positions)
      .set({
        closePrice: closePriceStr,
        realizedPnl: netPnl,
        feeAmount: totalFee,
        closedAt: new Date(),
        status: targetStatus,
      })
      .where(eq(positions.id, pos.id))
      .returning();

    await tx
      .insert(contractSettlements)
      .values({
        positionId: pos.id,
        userId,
        symbol: pos.symbol,
        openingPrice: pos.entryPrice,
        closingPrice: closePriceStr,
        priceSource: ticker.source,
        outcome: targetStatus,
        payoutAmount: returnAmount,
        pnlAmount: netPnl,
      })
      .onConflictDoNothing({ target: contractSettlements.positionId });

    await tx.insert(ledgerEntries).values({
      userId,
      currency: 'USDT',
      entryType: 'position_close',
      amount: returnAmount,
      balanceAfter: nextAvailable,
      referenceType: 'position',
      referenceId: pos.positionCode,
      description: `Closed perpetual ${pos.direction.toUpperCase()} ${pos.symbol} at ${Number(closePriceStr).toFixed(2)} (Realized P&L: ${Number(netPnl) >= 0 ? '+' : ''}${Number(netPnl).toFixed(2)} USDT)`,
    });

    return closedPos;
  });

  await logAudit({
    userId,
    action: 'close_perpetual_position',
    resourceType: 'position',
    resourceId: updated.positionCode,
    details: { closePrice: closePriceStr, realizedPnl: netPnl, status: targetStatus },
  });

  return updated;
}

export async function cancelPendingOrder(userId: number, orderId: number) {
  return db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId), eq(orders.status, 'pending')))
      .for('update');
    if (locked.length === 0) {
      throw new Error('Pending order not found.');
    }
    const ord = locked[0];
    const refund = addDec(ord.marginRequired, ord.feeAmount);

    const walletRows = await tx
      .select()
      .from(practiceWallets)
      .where(and(eq(practiceWallets.userId, userId), eq(practiceWallets.currency, 'USDT')))
      .for('update');
    const wallet = walletRows[0];
    if (!wallet) throw new Error('Practice wallet not found.');

    const nextReserved = subDec(wallet.reservedMargin, ord.marginRequired);
    const safeReserved = gtDec(nextReserved, '0') ? nextReserved : '0.00000000';
    const nextAvailable = addDec(wallet.availableBalance, refund);

    await tx
      .update(practiceWallets)
      .set({
        availableBalance: nextAvailable,
        reservedMargin: safeReserved,
        updatedAt: new Date(),
      })
      .where(eq(practiceWallets.id, wallet.id));

    const [cancelled] = await tx
      .update(orders)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(orders.id, ord.id))
      .returning();

    await tx.insert(ledgerEntries).values({
      userId,
      currency: 'USDT',
      entryType: 'order_cancel_refund',
      amount: refund,
      balanceAfter: nextAvailable,
      referenceType: 'order',
      referenceId: ord.orderCode,
      description: `Cancelled pending limit order ${ord.orderCode} (${ord.symbol})`,
    });

    return cancelled;
  });
}

export async function getEnrichedUserPositions(userId: number) {
  await settleDueContracts(userId);
  await evaluatePerpetualRules(userId);

  const rows = await db
    .select()
    .from(positions)
    .where(eq(positions.userId, userId))
    .orderBy(desc(positions.openedAt))
    .limit(200);

  const nowMs = Date.now();
  const enriched = await Promise.all(
    rows.map(async (p) => {
      const ticker = await getMarketTicker(p.symbol);
      const currentPrice = ticker?.lastPrice ?? null;
      let unrealizedPnl = '0.00000000';
      if (p.status === 'open' && currentPrice != null) {
        if (p.contractType === 'perpetual') {
          unrealizedPnl = calculateUnrealizedPnl({
            side: p.direction as 'long' | 'short',
            entryPrice: p.entryPrice,
            markPrice: currentPrice.toFixed(8),
            quantity: p.quantity,
          });
        } else {
          const openInt = toFixedInt(p.entryPrice);
          const curInt = toFixedInt(currentPrice.toFixed(8));
          const winning =
            (p.direction === 'up' && curInt > openInt) ||
            (p.direction === 'down' && curInt < openInt);
          const losing =
            (p.direction === 'up' && curInt < openInt) ||
            (p.direction === 'down' && curInt > openInt);
          if (winning) unrealizedPnl = mulDec(p.stakeAmount, p.payoutRate ?? '0.1500');
          else if (losing) unrealizedPnl = `-${p.stakeAmount}`;
        }
      }

      const remainingSeconds =
        p.status === 'open' && p.expiresAt
          ? Math.max(0, Math.ceil((new Date(p.expiresAt).getTime() - nowMs) / 1000))
          : 0;

      return {
        ...p,
        currentPrice,
        unrealizedPnl: fromFixedInt(toFixedInt(unrealizedPnl), 4),
        remainingSeconds,
        serverTimeMs: nowMs,
      };
    })
  );

  return enriched;
}

export async function getUserAccountSummary(userId: number) {
  await settleDueContracts(userId);
  await evaluatePerpetualRules(userId);

  const wallets = await db
    .select()
    .from(practiceWallets)
    .where(eq(practiceWallets.userId, userId));

  const openPositions = await db
    .select()
    .from(positions)
    .where(and(eq(positions.userId, userId), eq(positions.status, 'open')));

  const realizedAgg = await db
    .select({
      totalRealized: sql<string>`COALESCE(SUM(${positions.realizedPnl}), 0)`,
    })
    .from(positions)
    .where(and(eq(positions.userId, userId)));

  const usdtWallet = wallets.find((w) => w.currency === 'USDT');
  let availableUsdt = usdtWallet ? usdtWallet.availableBalance : '0.00000000';
  let reservedMargin = usdtWallet ? usdtWallet.reservedMargin : '0.00000000';

  // Value other converted practice assets in USDT using live prices
  let otherAssetsUsdt = '0.00000000';
  for (const w of wallets) {
    if (w.currency === 'USDT') continue;
    if (!gtDec(w.availableBalance, '0')) continue;
    const sym = w.currency === 'XAU' || w.currency === 'XAG' ? `${w.currency}/USD` : `${w.currency}-USDT`;
    const ticker = await getMarketTicker(sym);
    if (ticker?.lastPrice != null) {
      otherAssetsUsdt = addDec(otherAssetsUsdt, mulDec(w.availableBalance, ticker.lastPrice.toFixed(8)));
    }
  }

  let unrealizedPnl = '0.00000000';
  for (const p of openPositions) {
    const ticker = await getMarketTicker(p.symbol);
    if (!ticker || ticker.lastPrice == null) continue;
    if (p.contractType === 'perpetual') {
      const u = calculateUnrealizedPnl({
        side: p.direction as 'long' | 'short',
        entryPrice: p.entryPrice,
        markPrice: ticker.lastPrice.toFixed(8),
        quantity: p.quantity,
      });
      unrealizedPnl = addDec(unrealizedPnl, u);
    }
  }

  const totalAssets = addDec(addDec(addDec(availableUsdt, reservedMargin), otherAssetsUsdt), unrealizedPnl);
  const realizedPnl = realizedAgg[0]?.totalRealized ?? '0.00000000';
  const baseEquity = toFixedInt(addDec(availableUsdt, reservedMargin));
  const profitPercent =
    baseEquity > 0n
      ? Number(((Number(unrealizedPnl) / Number(fromFixedInt(baseEquity, 4))) * 100).toFixed(2))
      : 0;

  return {
    totalAssets: fromFixedInt(toFixedInt(totalAssets), 2),
    availableBalance: fromFixedInt(toFixedInt(availableUsdt), 2),
    reservedMargin: fromFixedInt(toFixedInt(reservedMargin), 2),
    otherAssetsValueUsdt: fromFixedInt(toFixedInt(otherAssetsUsdt), 2),
    unrealizedPnl: fromFixedInt(toFixedInt(unrealizedPnl), 2),
    realizedPnl: fromFixedInt(toFixedInt(realizedPnl), 2),
    profitPercent,
    openPositionCount: openPositions.length,
    wallets: wallets.map((w) => ({
      currency: w.currency,
      availableBalance: fromFixedInt(toFixedInt(w.availableBalance), 6),
      reservedMargin: fromFixedInt(toFixedInt(w.reservedMargin), 6),
    })),
  };
}
