import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { GoogleGenAI } from '@google/genai';
import { db } from '../../src/db/index.ts';
import {
  notifications,
  supportTickets,
  practiceWallets,
  ledgerEntries,
} from '../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateLoanSchedule,
  addDec,
  subDec,
  mulDec,
  divDec,
  gteDec,
  fromFixedInt,
  toFixedInt,
} from '../services/decimal.ts';
import { getMarketTicker } from '../services/marketData.ts';
import { generateRecordCode } from '../security/crypto.ts';

const router = Router();

// 1. Loan Calculator (Calculator only — never issues real loans or creates artificial debts)
const loanCalcSchema = z.object({
  amount: z.number().positive().max(10_000_000),
  currency: z.enum(['USDT', 'USDC', 'BTC', 'ETH']).default('USDT'),
  days: z.union([z.literal(7), z.literal(15), z.literal(30), z.literal(60), z.literal(90)]),
});

const LOAN_DAILY_RATES: Record<number, number> = {
  7: 0.25,
  15: 0.30,
  30: 0.35,
  60: 0.38,
  90: 0.40,
};

router.post('/finance/loan-calculator', (req, res) => {
  const parsed = loanCalcSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid loan amount and duration (7, 15, 30, 60, or 90 days).' });
  }
  const { amount, currency, days } = parsed.data;
  const dailyRatePercent = LOAN_DAILY_RATES[days] ?? 0.40;
  const calculation = calculateLoanSchedule({
    principal: amount,
    days,
    dailyRatePercent,
  });

  return res.json({
    ...calculation,
    currency,
    calculatorOnly: true,
    disclosure:
      'Illustrative loan calculation only. Real credit issuance is disabled until an authorized lending provider and legal disclosures are integrated.',
  });
});

// 2. Currency Conversion Preview & Practice Execution
const CONVERTIBLE_CURRENCIES = ['USDT', 'BTC', 'ETH', 'SOL', 'DOGE', 'XRP', 'BNB', 'ADA', 'TRX', 'XAU', 'XAG'] as const;

async function getUsdRateForAsset(currency: string): Promise<{ rate: number | null; source: string }> {
  if (currency === 'USDT') return { rate: 1, source: 'USDT Peg Reference' };
  const sym = currency === 'XAU' || currency === 'XAG' ? `${currency}/USD` : `${currency}-USDT`;
  const ticker = await getMarketTicker(sym);
  if (!ticker || ticker.lastPrice == null || ticker.status === 'unavailable') {
    return { rate: null, source: 'unavailable' };
  }
  return { rate: ticker.lastPrice, source: ticker.source };
}

const conversionSchema = z.object({
  fromCurrency: z.enum(CONVERTIBLE_CURRENCIES),
  toCurrency: z.enum(CONVERTIBLE_CURRENCIES),
  amount: z.number().positive().max(10_000_000),
});

router.post('/finance/conversion-preview', async (req, res) => {
  const parsed = conversionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please select valid currencies and a positive amount.' });
  }
  const { fromCurrency, toCurrency, amount } = parsed.data;
  if (fromCurrency === toCurrency) {
    return res.status(400).json({ error: 'Source and destination currencies must differ.' });
  }

  const [fromQuote, toQuote] = await Promise.all([
    getUsdRateForAsset(fromCurrency),
    getUsdRateForAsset(toCurrency),
  ]);

  if (fromQuote.rate == null || toQuote.rate == null) {
    return res.status(503).json({
      error: 'Live exchange rate is currently unavailable for one of the selected assets.',
    });
  }

  const feeRate = '0.0010'; // 0.10% transparent practice conversion fee
  const amountStr = amount.toFixed(8);
  const feeInSource = mulDec(amountStr, feeRate);
  const netSource = subDec(amountStr, feeInSource);
  const crossRate = divDec(fromQuote.rate.toFixed(8), toQuote.rate.toFixed(8));
  const estimatedReceive = mulDec(netSource, crossRate);

  return res.json({
    fromCurrency,
    toCurrency,
    amount: fromFixedInt(toFixedInt(amountStr), 6),
    exchangeRate: fromFixedInt(toFixedInt(crossRate), 8),
    feePercent: 0.1,
    feeAmount: fromFixedInt(toFixedInt(feeInSource), 6),
    estimatedReceive: fromFixedInt(toFixedInt(estimatedReceive), 6),
    rateSource: fromCurrency === 'USDT' ? toQuote.source : `${fromQuote.source} / ${toQuote.source}`,
    updatedAt: new Date().toISOString(),
  });
});

router.post('/finance/conversion-execute', requireAuth, async (req: AuthRequest, res) => {
  const parsed = conversionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid conversion request.' });
  }
  const { fromCurrency, toCurrency, amount } = parsed.data;
  if (fromCurrency === toCurrency) {
    return res.status(400).json({ error: 'Source and destination currencies must differ.' });
  }

  const [fromQuote, toQuote] = await Promise.all([
    getUsdRateForAsset(fromCurrency),
    getUsdRateForAsset(toCurrency),
  ]);

  if (fromQuote.rate == null || toQuote.rate == null) {
    return res.status(503).json({
      error: 'Live exchange rate is unavailable; practice conversion cannot execute right now.',
    });
  }

  const amountStr = amount.toFixed(8);
  const feeInSource = mulDec(amountStr, '0.0010');
  const netSource = subDec(amountStr, feeInSource);
  const crossRate = divDec(fromQuote.rate.toFixed(8), toQuote.rate.toFixed(8));
  const receiveStr = mulDec(netSource, crossRate);
  const refCode = generateRecordCode('CNV');

  try {
    await db.transaction(async (tx) => {
      const srcRows = await tx
        .select()
        .from(practiceWallets)
        .where(
          and(eq(practiceWallets.userId, req.authUser!.id), eq(practiceWallets.currency, fromCurrency))
        )
        .for('update');
      const srcWallet = srcRows[0];
      if (!srcWallet || !gteDec(srcWallet.availableBalance, amountStr)) {
        throw new Error(`Insufficient practice ${fromCurrency} balance.`);
      }

      const nextSrcBal = subDec(srcWallet.availableBalance, amountStr);
      await tx
        .update(practiceWallets)
        .set({ availableBalance: nextSrcBal, updatedAt: new Date() })
        .where(eq(practiceWallets.id, srcWallet.id));

      const dstRows = await tx
        .select()
        .from(practiceWallets)
        .where(
          and(eq(practiceWallets.userId, req.authUser!.id), eq(practiceWallets.currency, toCurrency))
        )
        .for('update');

      let nextDstBal: string;
      if (dstRows.length === 0) {
        nextDstBal = receiveStr;
        await tx.insert(practiceWallets).values({
          userId: req.authUser!.id,
          currency: toCurrency,
          availableBalance: nextDstBal,
          reservedMargin: '0.00000000',
        });
      } else {
        nextDstBal = addDec(dstRows[0].availableBalance, receiveStr);
        await tx
          .update(practiceWallets)
          .set({ availableBalance: nextDstBal, updatedAt: new Date() })
          .where(eq(practiceWallets.id, dstRows[0].id));
      }

      await tx.insert(ledgerEntries).values([
        {
          userId: req.authUser!.id,
          currency: fromCurrency,
          entryType: 'conversion_debit',
          amount: `-${amountStr}`,
          balanceAfter: nextSrcBal,
          referenceType: 'conversion',
          referenceId: refCode,
          description: `Practice conversion ${amount} ${fromCurrency} → ${Number(receiveStr).toFixed(6)} ${toCurrency}`,
        },
        {
          userId: req.authUser!.id,
          currency: toCurrency,
          entryType: 'conversion_credit',
          amount: receiveStr,
          balanceAfter: nextDstBal,
          referenceType: 'conversion',
          referenceId: refCode,
          description: `Received ${Number(receiveStr).toFixed(6)} ${toCurrency} from practice conversion`,
        },
      ]);
    });

    return res.json({
      referenceCode: refCode,
      fromCurrency,
      toCurrency,
      spentAmount: fromFixedInt(toFixedInt(amountStr), 6),
      receivedAmount: fromFixedInt(toFixedInt(receiveStr), 6),
      exchangeRate: fromFixedInt(toFixedInt(crossRate), 8),
    });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Practice conversion failed.' });
  }
});

// 3. Notifications
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications error:', error);
    return res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    return res.json({ ok: true });
  } catch (error) {
    console.error('Read notifications error:', error);
    return res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

// 4. Customer Support Tickets
const createTicketSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  category: z.enum(['general', 'trading', 'account', 'security', 'bug']).default('general'),
  message: z.string().trim().min(5).max(2000),
});

router.get('/support/tickets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, req.authUser!.id))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(50);

    return res.json({
      tickets: rows.map((t) => ({
        ...t,
        messages: JSON.parse(t.messagesJson || '[]'),
      })),
    });
  } catch (error) {
    console.error('Load tickets error:', error);
    return res.status(500).json({ error: 'Unable to load support tickets.' });
  }
});

router.post('/support/tickets', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a subject and message (at least 5 characters).' });
  }

  const now = new Date().toISOString();
  const initialMessages = [
    {
      sender: 'user',
      text: parsed.data.message,
      timestamp: now,
    },
    {
      sender: 'support',
      text: 'Thank you for contacting Aurex Support. Your ticket has been logged with our desk. Reminder: Aurex staff will never ask for your password, 2FA code, wallet recovery phrase, or private keys.',
      timestamp: now,
    },
  ];

  try {
    const [created] = await db
      .insert(supportTickets)
      .values({
        ticketCode: generateRecordCode('SUP'),
        userId: req.authUser!.id,
        subject: parsed.data.subject,
        category: parsed.data.category,
        status: 'open',
        messagesJson: JSON.stringify(initialMessages),
      })
      .returning();

    return res.status(201).json({
      ticket: {
        ...created,
        messages: initialMessages,
      },
    });
  } catch (error) {
    console.error('Create ticket error:', error);
    return res.status(500).json({ error: 'Unable to create support ticket.' });
  }
});

router.post('/support/tickets/:id/reply', requireAuth, async (req: AuthRequest, res) => {
  const ticketId = Number(req.params.id);
  const text = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!Number.isInteger(ticketId) || text.length < 2 || text.length > 2000) {
    return res.status(400).json({ error: 'Please enter a valid message.' });
  }

  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, req.authUser!.id)))
      .limit(1);
    if (rows.length === 0) return res.status(404).json({ error: 'Ticket not found.' });

    const existingMsgs = JSON.parse(rows[0].messagesJson || '[]');
    existingMsgs.push({
      sender: 'user',
      text,
      timestamp: new Date().toISOString(),
    });

    const [updated] = await db
      .update(supportTickets)
      .set({
        messagesJson: JSON.stringify(existingMsgs),
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, ticketId))
      .returning();

    return res.json({
      ticket: {
        ...updated,
        messages: existingMsgs,
      },
    });
  } catch (error) {
    console.error('Ticket reply error:', error);
    return res.status(500).json({ error: 'Unable to send reply.' });
  }
});

// 5. Visual Studio — Create & Edit Images via gemini-nano-banana-2.1 (Server-side @google/genai)
const imageStudioSchema = z.object({
  prompt: z.string().trim().min(3).max(1500),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '9:16', '16:9']).default('1:1'),
  imageSize: z.enum(['1K', '2K']).default('1K'),
  sourceImageBase64: z.string().optional(),
  sourceImageMimeType: z.string().optional(),
});

router.post('/studio/generate-image', requireAuth, async (req: AuthRequest, res) => {
  const parsed = imageStudioSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid image prompt.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(400).json({
      error:
        'A paid Gemini API key is required for gemini-nano-banana-2.1 image generation. Configure GEMINI_API_KEY in Settings > Secrets.',
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];
    if (parsed.data.sourceImageBase64 && parsed.data.sourceImageMimeType) {
      parts.push({
        inlineData: {
          data: parsed.data.sourceImageBase64,
          mimeType: parsed.data.sourceImageMimeType,
        },
      });
    }
    parts.push({ text: parsed.data.prompt });

    const response = await ai.models.generateContent({
      model: 'gemini-nano-banana-2.1',
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio: parsed.data.aspectRatio,
          imageSize: parsed.data.imageSize,
        },
      },
    });

    let imageUrl: string | null = null;
    let textNote = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        textNote += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(502).json({
        error: textNote || 'The model did not return an image for this prompt.',
      });
    }

    return res.json({ imageUrl, textNote });
  } catch (error: any) {
    console.error('Image studio error:', error);
    const msg = error?.message || 'Image generation failed.';
    if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')) {
      return res.status(403).json({
        error:
          'Unable to authenticate with gemini-nano-banana-2.1. Please select a billing-enabled API key in Settings > Secrets.',
      });
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      return res.status(429).json({
        error:
          'Quota reached for gemini-nano-banana-2.1. Please attach a paid billing-enabled API key in Settings > Secrets.',
      });
    }
    return res.status(502).json({ error: msg });
  }
});

export default router;
