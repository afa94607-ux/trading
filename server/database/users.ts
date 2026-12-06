import { eq, and } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  users,
  userProfiles,
  practiceWallets,
  ledgerEntries,
  notifications,
  securityEvents,
  auditLogs,
  tradingPairs,
} from '../../src/db/schema.ts';
import { generateAccountNumber, generateRecordCode } from '../security/crypto.ts';

export const INITIAL_PRACTICE_USDT = '100000.00000000';

export interface CanonicalPair {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  name: string;
  category: 'crypto' | 'forex' | 'metals';
  minOrderSize: string;
  pricePrecision: number;
  qtyPrecision: number;
}

export const CANONICAL_PAIRS: CanonicalPair[] = [
  // Crypto (8)
  { symbol: 'BTC-USDT', baseAsset: 'BTC', quoteAsset: 'USDT', name: 'Bitcoin', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 4 },
  { symbol: 'ETH-USDT', baseAsset: 'ETH', quoteAsset: 'USDT', name: 'Ethereum', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 4 },
  { symbol: 'SOL-USDT', baseAsset: 'SOL', quoteAsset: 'USDT', name: 'Solana', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 3 },
  { symbol: 'DOGE-USDT', baseAsset: 'DOGE', quoteAsset: 'USDT', name: 'Dogecoin', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 5, qtyPrecision: 1 },
  { symbol: 'XRP-USDT', baseAsset: 'XRP', quoteAsset: 'USDT', name: 'Ripple', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  { symbol: 'BNB-USDT', baseAsset: 'BNB', quoteAsset: 'USDT', name: 'BNB', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 3 },
  { symbol: 'ADA-USDT', baseAsset: 'ADA', quoteAsset: 'USDT', name: 'Cardano', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 1 },
  { symbol: 'TRX-USDT', baseAsset: 'TRX', quoteAsset: 'USDT', name: 'TRON', category: 'crypto', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 1 },
  // Forex (6)
  { symbol: 'EUR/USD', baseAsset: 'EUR', quoteAsset: 'USD', name: 'Euro / US Dollar', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  { symbol: 'USD/JPY', baseAsset: 'USD', quoteAsset: 'JPY', name: 'US Dollar / Yen', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 2 },
  { symbol: 'GBP/USD', baseAsset: 'GBP', quoteAsset: 'USD', name: 'British Pound / USD', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  { symbol: 'GBP/AUD', baseAsset: 'GBP', quoteAsset: 'AUD', name: 'British Pound / AUD', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  { symbol: 'USD/CHF', baseAsset: 'USD', quoteAsset: 'CHF', name: 'US Dollar / Franc', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  { symbol: 'NZD/USD', baseAsset: 'NZD', quoteAsset: 'USD', name: 'NZ Dollar / USD', category: 'forex', minOrderSize: '10.00000000', pricePrecision: 4, qtyPrecision: 2 },
  // Precious Metals (2)
  { symbol: 'XAU/USD', baseAsset: 'XAU', quoteAsset: 'USD', name: 'Gold Spot', category: 'metals', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 3 },
  { symbol: 'XAG/USD', baseAsset: 'XAG', quoteAsset: 'USD', name: 'Silver Spot', category: 'metals', minOrderSize: '10.00000000', pricePrecision: 2, qtyPrecision: 2 },
];

let pairsSeeded = false;

export async function ensureTradingPairsSeeded(): Promise<void> {
  if (pairsSeeded) return;
  try {
    for (const pair of CANONICAL_PAIRS) {
      await db
        .insert(tradingPairs)
        .values({
          symbol: pair.symbol,
          baseAsset: pair.baseAsset,
          quoteAsset: pair.quoteAsset,
          name: pair.name,
          category: pair.category,
          minOrderSize: pair.minOrderSize,
          pricePrecision: pair.pricePrecision,
          qtyPrecision: pair.qtyPrecision,
          isActive: true,
        })
        .onConflictDoNothing({ target: tradingPairs.symbol });
    }
    pairsSeeded = true;
  } catch (error) {
    console.error('Failed to seed trading pairs:', error);
  }
}

export async function provisionUserResources(userId: number, displayName?: string) {
  try {
    await db
      .insert(userProfiles)
      .values({
        userId,
        displayName: displayName || '',
        preferredCurrency: 'USDT',
      })
      .onConflictDoNothing({ target: userProfiles.userId });

    const existingWallet = await db
      .select()
      .from(practiceWallets)
      .where(and(eq(practiceWallets.userId, userId), eq(practiceWallets.currency, 'USDT')))
      .limit(1);

    if (existingWallet.length === 0) {
      await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(practiceWallets)
          .values({
            userId,
            currency: 'USDT',
            availableBalance: INITIAL_PRACTICE_USDT,
            reservedMargin: '0.00000000',
          })
          .onConflictDoNothing()
          .returning();

        if (inserted.length > 0) {
          await tx.insert(ledgerEntries).values({
            userId,
            currency: 'USDT',
            entryType: 'initial_grant',
            amount: INITIAL_PRACTICE_USDT,
            balanceAfter: INITIAL_PRACTICE_USDT,
            referenceType: 'account_init',
            referenceId: generateRecordCode('INIT'),
            description: 'Initial practice trading credits (non-withdrawable paper balance)',
          });

          await tx.insert(notifications).values({
            userId,
            title: 'Welcome to Aurex Practice Desk',
            message:
              'Your independent paper-trading account has been provisioned with 100,000.00 USDT in virtual practice credits. Real-money funding and withdrawals are disabled.',
            category: 'system',
          });
        }
      });
    }
  } catch (error) {
    console.error('Failed to provision user resources:', error);
    throw new Error('Account initialization failed. Please try again.', { cause: error });
  }
}

export async function getOrCreateFirebaseUser(uid: string, email: string, name?: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    // Check if an email account already exists
    const byUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (byUid.length > 0) {
      await provisionUserResources(byUid[0].id, name);
      return byUid[0];
    }

    const byEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (byEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({ uid, emailVerified: true, updatedAt: new Date() })
        .where(eq(users.id, byEmail[0].id))
        .returning();
      await provisionUserResources(updated[0].id, name);
      return updated[0];
    }

    const accountNumber = generateAccountNumber();
    const inserted = await db
      .insert(users)
      .values({
        uid,
        accountNumber,
        email: normalizedEmail,
        emailVerified: true,
        country: 'US',
        language: 'en',
        theme: 'light',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail, updatedAt: new Date() },
      })
      .returning();

    await provisionUserResources(inserted[0].id, name || normalizedEmail.split('@')[0]);
    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateFirebaseUser:', error);
    throw new Error('Unable to load user profile. Please try again later.', { cause: error });
  }
}

export async function logSecurityEvent(params: {
  userId: number;
  eventType: string;
  ipAddress: string;
  userAgent: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(securityEvents).values({
      userId: params.userId,
      eventType: params.eventType,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent.slice(0, 240),
      metadataJson: JSON.stringify(params.metadata ?? {}),
    });
  } catch (error) {
    console.error('Failed to record security event:', error);
  }
}

export async function logAudit(params: {
  userId: number | null;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      userId: params.userId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? '',
      detailsJson: JSON.stringify(params.details ?? {}),
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}
