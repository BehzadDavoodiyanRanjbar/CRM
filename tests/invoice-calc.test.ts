import { describe, expect, it } from 'vitest';
import { calcItem, calcTotals, trunc } from '@/lib/invoice/calc';
import { taxId, verhoeff, innoOf } from '@/lib/invoice/taxid';
import { validateInvoice, hasErrors } from '@/lib/invoice/validate';
import type { InvoiceInput } from '@/lib/invoice/types';

const item = { sstid: '2720000000000', sstt: 'خدمات حسابرسی', am: 1, fee: 1_000_000, vra: 10 };
const base: InvoiceInput = { inty: 1, inp: 1, ins: 1, serialNo: 1, dateGregorian: '2026-01-10', timeHM: '10:30', setm: 1, items: [item] };
const seller = { economicCode: '12345678901', taxMemoryId: 'ABC123' };
const buyer = { personType: 2, economicCode: '10320000000' };
const ctx = { seller, buyer, todayGregorian: '2026-11-12' };

describe('invoice calculation (truncate, not round)', () => {
  it('truncates amounts', () => { expect(trunc(10.99)).toBe(10); expect(trunc(-10.99)).toBe(-10); expect(trunc(0.1 + 0.2)).toBe(0); });
  it('computes a row and totals', () => {
    const c = calcItem(1, { ...item, am: 3, fee: 333_333, dis: 100, odr: 2 });
    expect(c.prdis).toBe(999_999); expect(c.adis).toBe(999_899); expect(c.vam).toBe(99_989); expect(c.odam).toBe(19_997); expect(c.tsstam).toBe(999_899 + 99_989 + 19_997);
    const t = calcTotals([c, calcItem(1, item)]);
    expect(t.tbill).toBe(c.tsstam + 1_100_000); expect(t.tadis).toBe(999_899 + 1_000_000);
  });
  it('manual other-tax amount wins over the rate', () => { expect(calcItem(1, { ...item, odr: 5, odam: 7 }).odam).toBe(7); });
});

describe('tax id', () => {
  it('is 22 chars: memory id + 5 hex day + 10 hex serial + check digit', () => {
    const id = taxId('abc123', '2026-01-10', 255, '10:30');
    expect(id).toHaveLength(22); expect(id).toMatch(/^[0-9A-Z]{22}$/); expect(id.startsWith('ABC123')).toBe(true); expect(id.slice(11, 21)).toBe('00000000FF');
  });
  it('verhoeff detects a changed digit', () => { expect(verhoeff('236')).toBe(3); expect(innoOf(255)).toBe('00000000FF'); });
});

describe('validation', () => {
  it('accepts a good invoice', () => { expect(hasErrors(validateInvoice(base, ctx))).toBe(false); });
  it('rejects future date, bad sstid, missing buyer economic code and discount > price', () => {
    const bad = { ...base, dateGregorian: '2027-01-01', items: [{ ...item, sstid: '123', dis: 9_999_999_999 }] };
    const f = validateInvoice(bad, { ...ctx, buyer: { personType: 2 } }).filter((x) => x.level === 'error').map((x) => x.field);
    expect(f).toEqual(expect.arrayContaining(['date', 'sstid', 'dis', 'buyer.economicCode']));
  });
  it('mixed cash/credit settlement needs both amounts', () => { expect(hasErrors(validateInvoice({ ...base, setm: 3, cap: 100 }, ctx))).toBe(true); });
  it('return/correction needs a 22-char reference tax id', () => { expect(validateInvoice({ ...base, ins: 2 }, ctx).some((x) => x.field === 'ref' && x.level === 'error')).toBe(true); });
});
