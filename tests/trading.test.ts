import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDec,
  subDec,
  mulDec,
  divDec,
  calculatePerpetualMetrics,
  calculateUnrealizedPnl,
  calculateLoanSchedule,
} from '../server/services/decimal.ts';
import {
  hashPassword,
  verifyPassword,
  generateTotpSecret,
  computeTotpCode,
  verifyTotpCode,
} from '../server/security/crypto.ts';

test('fixed-point decimal arithmetic avoids floating-point drift', () => {
  assert.equal(addDec('0.1', '0.2'), '0.30000000');
  assert.equal(subDec('100000.00', '125.75'), '99874.25000000');
  assert.equal(mulDec('1000', '0.15'), '150.00000000');
  assert.equal(divDec('100', '4'), '25.00000000');
});

test('perpetual contract margin, fee, liquidation price, and PnL calculations', () => {
  const longMetrics = calculatePerpetualMetrics({
    side: 'long',
    entryPrice: '60000',
    quantity: '0.5',
    leverage: 10,
  });
  assert.equal(longMetrics.notionalAmount, '30000.00000000');
  assert.equal(longMetrics.requiredMargin, '3000.00000000');
  assert.equal(longMetrics.feeAmount, '15.00000000'); // 0.05% of 30000
  assert.equal(longMetrics.liquidationPrice, '54300.00000000'); // 60000 * (1 - 0.1 + 0.005)

  const shortMetrics = calculatePerpetualMetrics({
    side: 'short',
    entryPrice: '60000',
    quantity: '0.5',
    leverage: 10,
  });
  assert.equal(shortMetrics.liquidationPrice, '65700.00000000'); // 60000 * (1 + 0.1 - 0.005)

  const longPnl = calculateUnrealizedPnl({
    side: 'long',
    entryPrice: '60000',
    markPrice: '61200',
    quantity: '0.5',
  });
  assert.equal(longPnl, '600.00000000');

  const shortPnl = calculateUnrealizedPnl({
    side: 'short',
    entryPrice: '60000',
    markPrice: '61200',
    quantity: '0.5',
  });
  assert.equal(shortPnl, '-600.00000000');
});

test('loan calculator computes transparent interest and total repayment', () => {
  const result = calculateLoanSchedule({
    principal: '10000',
    days: 90,
    dailyRatePercent: 0.4,
  });
  assert.equal(result.dailyInterest, '40.0000');
  assert.equal(result.totalInterest, '3600.0000');
  assert.equal(result.totalRepayment, '13600.0000');
  assert.equal(result.annualizedRatePercent, 146);
  assert.ok(result.schedule.length > 0);
});

test('scrypt password hashing and RFC-6238 TOTP 2FA verification', async () => {
  const hash = await hashPassword('StrongPass!2026');
  assert.notEqual(hash, 'StrongPass!2026');
  assert.equal(await verifyPassword('StrongPass!2026', hash), true);
  assert.equal(await verifyPassword('WrongPass!2026', hash), false);

  const secret = generateTotpSecret();
  const code = computeTotpCode(secret);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code), true);
  assert.equal(verifyTotpCode(secret, '000000'), code === '000000');
});
