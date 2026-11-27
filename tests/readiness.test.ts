import { describe, expect, it } from 'vitest';
import { readiness, readyForProd } from '@/lib/invoice/readiness';

const full = { economicCode: '10101234567', taxMemoryId: 'A1B2C3', defaultSstid: '2710000000003', seller: { name: 'معین تراز', regNo: '1', nationalId: '2', postalCode: '3', phone: '4', province: 'خوزستان', city: 'اهواز', address: 'x' }, prod: { hasKey: true, orgKeyId: 'k' }, productCount: 2, unitCount: 5 };
describe('readiness', () => {
  it('complete data is ready', () => { expect(readyForProd(readiness(full))).toBe(true); expect(readiness(full).every((x) => x.ok)).toBe(true); });
  it('empty data is not ready and lists required failures', () => {
    const r = readiness({ ...full, economicCode: '', taxMemoryId: '', seller: { ...full.seller, name: '' }, prod: { hasKey: false, orgKeyId: '' }, productCount: 0 });
    expect(readyForProd(r)).toBe(false); expect(r.filter((x) => x.required && !x.ok).map((x) => x.key)).toEqual(['eco', 'mem', 'name', 'key', 'org', 'prod']);
  });
  it('bad formats fail', () => {
    expect(readiness({ ...full, economicCode: '123' }).find((x) => x.key === 'eco')!.ok).toBe(false);
    expect(readiness({ ...full, taxMemoryId: 'ABC' }).find((x) => x.key === 'mem')!.ok).toBe(false);
  });
  it('optional gaps do not block', () => { const r = readiness({ ...full, defaultSstid: '', unitCount: 0, seller: { ...full.seller, address: '' } }); expect(readyForProd(r)).toBe(true); expect(r.filter((x) => !x.ok).every((x) => !x.required)).toBe(true); });
});
