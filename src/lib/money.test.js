import { describe, expect, it } from 'vitest';
import { computeBalances, formatMoney, parseMoney, settleUp, splitEqually } from './money.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

describe('parseMoney', () => {
  it('acepta coma y punto', () => {
    expect(parseMoney('12,5')).toBe(1250);
    expect(parseMoney('12.50')).toBe(1250);
    expect(parseMoney('1.234,56')).toBe(123456);
    expect(parseMoney(' 7 € ')).toBe(700);
    expect(parseMoney('19,99')).toBe(1999);
    expect(parseMoney('0,07')).toBe(7);
  });
  it('rechaza basura', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1,234')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
  });
});

describe('formatMoney', () => {
  it('formatea en euros', () => {
    expect(formatMoney(1250)).toBe('12,50 €');
    expect(formatMoney(-305)).toBe('−3,05 €');
    expect(formatMoney(500, { sign: true })).toBe('+5,00 €');
  });
});

describe('splitEqually', () => {
  it('siempre suma el total', () => {
    for (const amount of [1, 100, 1000, 999, 3333, 10001]) {
      for (const n of [1, 2, 3, 4, 7]) {
        const ids = Array.from({ length: n }, (_, i) => `m${i}`);
        const shares = splitEqually(amount, ids);
        expect(sum(shares.map((s) => s.share_cents))).toBe(amount);
        const vals = shares.map((s) => s.share_cents);
        expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('10 € entre 3', () => {
    expect(splitEqually(1000, ['a', 'b', 'c']).map((s) => s.share_cents)).toEqual([334, 333, 333]);
  });
});

describe('saldos', () => {
  const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const expenses = [
    { paid_by: 'a', amount_cents: 3000, shares: splitEqually(3000, ['a', 'b', 'c']) },
    { paid_by: 'b', amount_cents: 1200, shares: splitEqually(1200, ['a', 'b']) },
  ];
  it('calcula lo pagado menos lo que toca', () => {
    const bal = computeBalances(members, expenses);
    expect(bal).toEqual({ a: 1400, b: -400, c: -1000 });
    expect(sum(Object.values(bal))).toBe(0);
  });
  it('propone pagos que dejan todo a cero', () => {
    const bal = computeBalances(members, expenses);
    const pays = settleUp(bal);
    expect(pays).toEqual([
      { from: 'c', to: 'a', cents: 1000 },
      { from: 'b', to: 'a', cents: 400 },
    ]);
    for (const p of pays) {
      bal[p.from] += p.cents;
      bal[p.to] -= p.cents;
    }
    expect(Object.values(bal).every((v) => v === 0)).toBe(true);
  });
  it('un pago registrado salda la deuda', () => {
    const withPayment = [
      ...expenses,
      { paid_by: 'c', amount_cents: 1000, kind: 'settlement', shares: [{ member_id: 'a', share_cents: 1000 }] },
    ];
    expect(computeBalances(members, withPayment)).toEqual({ a: 400, b: -400, c: 0 });
  });
  it('aleatorio: nunca más de n-1 pagos y todo queda a cero', () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let t = 0; t < 200; t++) {
      const n = 2 + Math.floor(rnd() * 5);
      const ms = Array.from({ length: n }, (_, i) => ({ id: `m${i}` }));
      const es = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => {
        const amount = 1 + Math.floor(rnd() * 20000);
        const part = ms.filter(() => rnd() > 0.3).map((m) => m.id);
        const ids = part.length ? part : [ms[0].id];
        return { paid_by: ms[Math.floor(rnd() * n)].id, amount_cents: amount, shares: splitEqually(amount, ids) };
      });
      const bal = computeBalances(ms, es);
      const pays = settleUp(bal);
      expect(pays.length).toBeLessThanOrEqual(n - 1);
      for (const p of pays) {
        expect(p.cents).toBeGreaterThan(0);
        bal[p.from] += p.cents;
        bal[p.to] -= p.cents;
      }
      expect(Object.values(bal).every((v) => v === 0)).toBe(true);
    }
  });
});
