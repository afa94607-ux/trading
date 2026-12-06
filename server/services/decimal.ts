/**
 * Fixed-point decimal arithmetic (8 decimal places via BigInt)
 * Eliminates IEEE-754 floating-point drift in financial ledger & trading calculations.
 */

const DECIMALS = 8;
const SCALE = 100_000_000n;

export function toFixedInt(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') return value;
  const raw = typeof value === 'number' ? value.toFixed(DECIMALS) : String(value).trim();
  if (!raw || raw === 'NaN' || raw === 'Infinity' || raw === '-Infinity') {
    throw new Error('Invalid numeric input');
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = intPartRaw.replace(/^0+(?=\d)/, '') || '0';
  const fracPadded = (fracPartRaw + '00000000').slice(0, DECIMALS);
  const combined = BigInt(intPart) * SCALE + BigInt(fracPadded);
  return negative ? -combined : combined;
}

export function fromFixedInt(val: bigint, decimals = 8): string {
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const intPart = abs / SCALE;
  const fracPart = (abs % SCALE).toString().padStart(DECIMALS, '0');
  const truncatedFrac = decimals > 0 ? fracPart.slice(0, Math.min(decimals, DECIMALS)) : '';
  const sign = negative && (intPart > 0n || BigInt(truncatedFrac || '0') > 0n) ? '-' : '';
  return decimals > 0 ? `${sign}${intPart.toString()}.${truncatedFrac}` : `${sign}${intPart.toString()}`;
}

export function addDec(a: string | number, b: string | number): string {
  return fromFixedInt(toFixedInt(a) + toFixedInt(b));
}

export function subDec(a: string | number, b: string | number): string {
  return fromFixedInt(toFixedInt(a) - toFixedInt(b));
}

export function mulDec(a: string | number, b: string | number): string {
  return fromFixedInt((toFixedInt(a) * toFixedInt(b)) / SCALE);
}

export function divDec(a: string | number, b: string | number): string {
  const denom = toFixedInt(b);
  if (denom === 0n) throw new Error('Division by zero');
  return fromFixedInt((toFixedInt(a) * SCALE) / denom);
}

export function gtDec(a: string | number, b: string | number): boolean {
  return toFixedInt(a) > toFixedInt(b);
}

export function gteDec(a: string | number, b: string | number): boolean {
  return toFixedInt(a) >= toFixedInt(b);
}

export function ltDec(a: string | number, b: string | number): boolean {
  return toFixedInt(a) < toFixedInt(b);
}

export function lteDec(a: string | number, b: string | number): boolean {
  return toFixedInt(a) <= toFixedInt(b);
}

export function maxZeroDec(a: string | number): string {
  const v = toFixedInt(a);
  return v < 0n ? '0.00000000' : fromFixedInt(v);
}

export const TAKER_FEE_RATE = '0.0005'; // 0.05% simulation fee
export const MAINTENANCE_MARGIN_RATE = '0.005'; // 0.5% maintenance margin

export function calculatePerpetualMetrics(params: {
  side: 'long' | 'short';
  entryPrice: string | number;
  quantity: string | number;
  leverage: number;
  feeRate?: string;
}) {
  const entry = toFixedInt(params.entryPrice);
  const qty = toFixedInt(params.quantity);
  const lev = BigInt(Math.max(1, Math.min(50, Math.floor(params.leverage))));
  const notional = (entry * qty) / SCALE;
  const requiredMargin = notional / lev;
  const fee = (notional * toFixedInt(params.feeRate ?? TAKER_FEE_RATE)) / SCALE;

  // Estimated liquidation price (isolated approximation with 0.5% maintenance margin)
  const mmr = toFixedInt(MAINTENANCE_MARGIN_RATE);
  const invLev = SCALE / lev;
  let liqPrice: bigint;
  if (params.side === 'long') {
    // entry * (1 - 1/lev + mmr)
    const factor = SCALE - invLev + mmr;
    liqPrice = factor > 0n ? (entry * factor) / SCALE : 0n;
  } else {
    // entry * (1 + 1/lev - mmr)
    const factor = SCALE + invLev - mmr;
    liqPrice = (entry * factor) / SCALE;
  }

  return {
    notionalAmount: fromFixedInt(notional),
    requiredMargin: fromFixedInt(requiredMargin),
    feeAmount: fromFixedInt(fee),
    liquidationPrice: fromFixedInt(liqPrice),
  };
}

export function calculateUnrealizedPnl(params: {
  side: 'long' | 'short';
  entryPrice: string | number;
  markPrice: string | number;
  quantity: string | number;
}): string {
  const entry = toFixedInt(params.entryPrice);
  const mark = toFixedInt(params.markPrice);
  const qty = toFixedInt(params.quantity);
  const diff = params.side === 'long' ? mark - entry : entry - mark;
  return fromFixedInt((diff * qty) / SCALE);
}

export function calculateLoanSchedule(params: {
  principal: string | number;
  days: number;
  dailyRatePercent: number; // e.g., 0.40 for 0.40% daily
}) {
  const principalInt = toFixedInt(params.principal);
  if (principalInt <= 0n) {
    throw new Error('Principal must be greater than zero');
  }
  const dailyRateDec = (params.dailyRatePercent / 100).toFixed(8);
  const dailyInterest = (principalInt * toFixedInt(dailyRateDec)) / SCALE;
  const totalInterest = dailyInterest * BigInt(params.days);
  const totalRepayment = principalInt + totalInterest;
  const annualizedRatePercent = Number((params.dailyRatePercent * 365).toFixed(2));

  const installments = params.days <= 15 ? 1 : Math.ceil(params.days / 15);
  const perInstallmentPrincipal = principalInt / BigInt(installments);
  const perInstallmentInterest = totalInterest / BigInt(installments);
  const schedule: Array<{
    installment: number;
    dayOffset: number;
    principal: string;
    interest: string;
    totalDue: string;
    remainingPrincipal: string;
  }> = [];

  let remaining = principalInt;
  for (let i = 1; i <= installments; i++) {
    const isLast = i === installments;
    const pPart = isLast ? remaining : perInstallmentPrincipal;
    const iPart = isLast ? totalInterest - perInstallmentInterest * BigInt(installments - 1) : perInstallmentInterest;
    remaining = remaining - pPart;
    schedule.push({
      installment: i,
      dayOffset: Math.min(params.days, Math.round((params.days / installments) * i)),
      principal: fromFixedInt(pPart, 4),
      interest: fromFixedInt(iPart, 4),
      totalDue: fromFixedInt(pPart + iPart, 4),
      remainingPrincipal: fromFixedInt(remaining > 0n ? remaining : 0n, 4),
    });
  }

  return {
    principal: fromFixedInt(principalInt, 4),
    days: params.days,
    dailyRatePercent: params.dailyRatePercent,
    annualizedRatePercent,
    dailyInterest: fromFixedInt(dailyInterest, 4),
    totalInterest: fromFixedInt(totalInterest, 4),
    totalRepayment: fromFixedInt(totalRepayment, 4),
    schedule,
  };
}
