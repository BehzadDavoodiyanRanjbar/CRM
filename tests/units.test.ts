process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { DalError } from '@/lib/dal/core';
import * as inv from '@/lib/dal/invoices';
import { parseUnitsText } from '@/lib/invoice/units-import';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); });

describe('units import parser', () => {
  it('accepts tab/comma/semicolon/space, Persian digits, quotes; skips header and reports bad lines; last duplicate wins', () => {
    const r = parseUnitsText('﻿کد\tعنوان\n۱۶۲۷\tعدد\n164,"کیلوگرم"\n165;متر\n"1676" "نفر"\n16103   ساعت کاری\nxyz بد\n123456789\tطولانی\n164\tکیلو');
    expect(r.rows).toEqual([{ code: '1627', title: 'عدد' }, { code: '164', title: 'کیلو' }, { code: '165', title: 'متر' }, { code: '1676', title: 'نفر' }, { code: '16103', title: 'ساعت کاری' }]);
    expect(r.skipped).toEqual(['123456789\tطولانی']); // «xyz بد» بدون عدد در ابتدای سطر سرتیتر فرض می‌شود
  });
  it('empty input gives no rows', () => { expect(parseUnitsText('').rows).toEqual([]); expect(parseUnitsText('\n\n  \n').skipped).toEqual([]); });
});

describe('tax units (DAL)', () => {
  it('manager only; tenant isolated; save/update/delete; titles merge built-in codes with own list', async () => {
    expect(await codeOf(() => inv.listUnits(w.a.staff))).toBe('FORBIDDEN'); expect(await codeOf(() => inv.importUnits(w.a.sup, '1 x'))).toBe('FORBIDDEN');
    expect(await codeOf(() => inv.saveUnit(w.a.manager, { code: 'abc', title: 'x' }))).toBe('INVALID');
    expect(await codeOf(() => inv.saveUnit(w.a.manager, { code: '12', title: '' }))).toBe('INVALID');
    await inv.saveUnit(w.a.manager, { code: '۹۹۱', title: 'بسته' }); await inv.saveUnit(w.a.manager, { code: '991', title: 'بسته‌بندی' });
    const l = await inv.listUnits(w.a.manager); expect(l).toHaveLength(1); expect(l[0].title).toBe('بسته‌بندی');
    expect((await inv.listUnits(w.b.manager))).toHaveLength(0);
    const t = await inv.unitTitles(w.a.manager); expect(t['991']).toBe('بسته‌بندی'); expect(t['1627']).toBe('عدد');
    await inv.saveUnit(w.a.manager, { code: '1627', title: 'قطعه' }); expect((await inv.unitTitles(w.a.manager))['1627']).toBe('قطعه');
    expect((await inv.unitTitles(w.b.manager))['1627']).toBe('عدد'); // موسسه‌ی دیگر تغییر نمی‌بیند
    await inv.deleteUnit(w.b.manager, l[0].id); expect(await inv.listUnits(w.a.manager)).toHaveLength(2); // حذف با موسسه‌ی دیگر اثری ندارد
    await inv.deleteUnit(w.a.manager, l[0].id); expect(await inv.listUnits(w.a.manager)).toHaveLength(1);
  });
  it('import adds new, updates changed titles, counts skipped, rejects empty', async () => {
    const r = await inv.importUnits(w.a.manager, '1627\tقطعه\n164\tکیلوگرم\nبد خط\n165\tمتر طول');
    expect(r.added).toBe(2); expect(r.updated).toBe(0); expect(r.skipped).toHaveLength(0);
    const r2 = await inv.importUnits(w.a.manager, '164\tکیلوگرم\n165\tمتر');
    expect(r2).toMatchObject({ added: 0, updated: 1 });
    expect(await codeOf(() => inv.importUnits(w.a.manager, 'فقط عنوان\n---'))).toBe('INVALID');
  });
});
