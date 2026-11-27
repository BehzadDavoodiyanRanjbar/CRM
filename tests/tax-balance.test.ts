process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-tax';
import { beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { makeWorld, type World } from './helpers/world';
import * as fs from '@/lib/dal/fin-statements';
import * as tax from '@/lib/dal/tax-balance';
import { DalError } from '@/lib/dal/core';
import { classifyAccount, computeTax, emptyData } from '@/lib/tax/engine';
import { buildTaxTemplate, buildTaxWorkbook } from '@/lib/tax/export';

process.on('exit', () => { try { rmSync('.tmp-uploads-tax', { recursive: true, force: true }); } catch { /* ignore */ } });
let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); }, 180000);

const M = 1_000_000;
// میلیون ریال: دارایی‌ها ۱۶٬۷۵۰ + هزینه‌ها ۱۸٬۳۲۰ بدهکار؛ درآمد ۲۰٬۰۹۰ و بقیه بستانکار
const ROWS: [string, string, number, number][] = [
  ['1101', 'صندوق', 150, 0], ['1102', 'بانک', 3200, 0], ['1201', 'حساب‌های دریافتنی', 4800, 0], ['1301', 'موجودی کالا', 2600, 0], ['1501', 'دارایی‌های ثابت', 6000, 0], ['1502', 'استهلاک انباشته', 0, 1900],
  ['2101', 'حساب‌های پرداختنی', 0, 3900], ['2102', 'مالیات و عوارض پرداختنی', 0, 450], ['2103', 'ذخیره حقوق و مزایا', 0, 600], ['3101', 'سرمایه', 0, 2000], ['3201', 'سود انباشته', 0, 6130],
  ['4101', 'فروش', 0, 20000], ['5101', 'بهای تمام‌شده کالای فروش‌رفته', 13500, 0], ['5201', 'حقوق و دستمزد', 2800, 0], ['5202', 'اجاره', 600, 0], ['5203', 'هزینه استهلاک', 700, 0],
  ['5204', 'جرایم و خسارت دیرکرد', 80, 0], ['5205', 'هزینه پذیرایی و هدایا', 120, 0], ['5206', 'هزینه‌های عمومی و اداری', 520, 0], ['6101', 'درآمد سود سپرده', 0, 90],
];
async function tbFile() {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('t'); ws.addRow(['کد حساب', 'نام حساب', 'بدهکار', 'بستانکار']);
  ROWS.forEach(([c, n, d, cr]) => ws.addRow([c, n, d * M, cr * M])); return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('classification', () => {
  it('classifies typical account names', () => {
    const c = (n: string) => classifyAccount(n);
    expect(c('صندوق')).toBe('ASSET'); expect(c('استهلاک انباشته ساختمان')).toBe('ASSET'); expect(c('حساب‌های پرداختنی')).toBe('LIABILITY'); expect(c('سرمایه')).toBe('EQUITY'); expect(c('سرمایه‌گذاری بلندمدت')).toBe('ASSET');
    expect(c('فروش محصولات')).toBe('INCOME'); expect(c('درآمد سود سپرده')).toBe('INCOME'); expect(c('بهای تمام‌شده کالای فروش‌رفته')).toBe('EXPENSE'); expect(c('هزینه استهلاک')).toBe('EXPENSE');
    expect(c('حقوق و دستمزد')).toBe('EXPENSE'); expect(c('حقوق پرداختنی')).toBe('LIABILITY'); expect(c('کارمزد دریافتی')).toBe('INCOME'); expect(c('xyz')).toBe('UNKNOWN');
  });
});

describe('tax engine', () => {
  const lines = ROWS.map(([c, n, d, cr], i) => ({ id: `l${i}`, code: c, name: n, debit: d * M || null, credit: cr * M || null, amount: (d - cr) * M }));
  it('computes profit, rule-based adjustments, loss use and tax', () => {
    const r = computeTax(lines, emptyData(), { rateBp: 2500, lossCarried: 200 * M, withheld: 120 * M, taxDepreciation: 650 * M });
    expect(r.profit).toBe(1770 * M); expect(r.tbDebit).toBe(r.tbCredit);
    // پیش‌فرض: جرایم (۸۰) + استهلاک (۷۰۰) فعال؛ هدایا غیرفعال
    expect(r.addTotal).toBe(780 * M); expect(r.subTotal).toBe(650 * M);
    expect(r.beforeLoss).toBe((1770 + 780 - 650) * M); expect(r.lossUsed).toBe(200 * M); expect(r.taxable).toBe(1700 * M);
    expect(r.tax).toBe(425 * M); expect(r.payable).toBe(305 * M);
    expect(r.adjustments.find((a) => a.ruleId === 'gift')?.enabled).toBe(false);
    expect(r.warnings).toEqual([]);
  });
  it('honours overrides: enabling gifts at 50%, manual adjustment, missing tax depreciation warning, loss year', () => {
    const gift = lines.find((l) => l.name.includes('پذیرایی'))!;
    const r = computeTax(lines, { types: {}, auto: { [`gift:${gift.id}`]: { on: true, pct: 50 } }, manual: [{ id: 'm1', label: 'درآمد معاف', dir: 'SUB', amount: 100 * M }] }, { rateBp: 2500, lossCarried: 0, withheld: 0, taxDepreciation: null });
    expect(r.addTotal).toBe((780 + 60) * M); expect(r.subTotal).toBe(100 * M);
    expect(r.warnings.some((x) => x.includes('استهلاک مالیاتی'))).toBe(true);
    const l = computeTax([{ id: 'a', code: null, name: 'فروش', debit: null, credit: 10, amount: -10 }, { id: 'b', code: null, name: 'هزینه اجاره', debit: 50, credit: null, amount: 50 }, { id: 'c', code: null, name: 'بانک', debit: 40, credit: null, amount: 40 }], emptyData(), { rateBp: 2500, lossCarried: 5, withheld: 0, taxDepreciation: null });
    expect(l.beforeLoss).toBe(-40); expect(l.taxable).toBe(0); expect(l.yearLoss).toBe(40); expect(l.lossUsed).toBe(0); expect(l.tax).toBe(0);
  });
  it('warns on unbalanced trial balance and unknown accounts', () => {
    const r = computeTax([{ id: 'a', code: null, name: 'xyz', debit: 100000, credit: null, amount: 100000 }], emptyData(), { rateBp: 2500, lossCarried: 0, withheld: 0, taxDepreciation: null });
    expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  });
});

describe('tax balance DAL', () => {
  it('creates from a project trial balance, edits, exports, isolates tenants and cleans up', async () => {
    const { a, b } = w;
    const st = await fs.uploadStatement(a.manager, a.projectId, { kind: 'TRIAL_BALANCE', periodEnd: '1404/12/29', software: 'هلو' }, { name: 'tb.xlsx', bytes: await tbFile() });
    expect(await codeOf(() => tax.createTaxBalance(a.manager, a.projectId, { statementId: 'nope' }))).toBe('INVALID');
    expect(await codeOf(() => tax.createTaxBalance(b.manager, a.projectId, { statementId: st.id }))).toBe('NOT_FOUND');
    expect(await codeOf(() => tax.createTaxBalance(a.manager, a.projectId, { statementId: st.id, ratePct: '150' }))).toBe('INVALID');
    expect(await codeOf(() => tax.createTaxBalance(a.manager, a.projectId, { statementId: st.id, lossCarried: '-5' }))).toBe('INVALID');
    const run = await tax.createTaxBalance(a.manager, a.projectId, { statementId: st.id, year: 1404, ratePct: '25', lossCarried: '۲۰۰٬۰۰۰٬۰۰۰', withheld: '120000000', taxDepreciation: '650000000' });
    let d = await tax.taxBalanceResult(a.manager, a.projectId, run.id);
    expect(d.result.profit).toBe(1770 * M); expect(d.result.taxable).toBe(1700 * M); expect(d.result.payable).toBe(305 * M);
    // تعدیل: فعال‌کردن هدایا با ۵۰٪
    const gift = d.result.adjustments.find((x) => x.ruleId === 'gift')!;
    await tax.saveAutoAdjustments(a.manager, a.projectId, run.id, [{ key: gift.key, on: true, pct: '50' }, { key: 'bogus:1', on: true }]);
    await tax.addManualAdjustment(a.manager, a.projectId, run.id, { label: 'درآمد معاف', dir: 'SUB', amount: '10000000', note: 'مدرک' });
    expect(await codeOf(() => tax.addManualAdjustment(a.manager, a.projectId, run.id, { label: 'x', dir: 'ADD', amount: '0' }))).toBe('INVALID');
    d = await tax.taxBalanceResult(a.manager, a.projectId, run.id);
    expect(d.result.addTotal).toBe(840 * M); expect(d.result.subTotal).toBe(660 * M); expect(d.result.taxable).toBe((1770 + 840 - 660 - 200) * M);
    // طبقه‌بندی: «هزینه‌های عمومی» را دارایی کنیم → سود بیشتر؛ برگشت به حالت خودکار حذف override
    const gen = d.result.lines.find((l) => l.name.includes('عمومی'))!;
    await tax.saveClassification(a.manager, a.projectId, run.id, { [gen.id]: 'ASSET', other: 'EXPENSE' });
    expect((await tax.taxBalanceResult(a.manager, a.projectId, run.id)).result.profit).toBe((1770 + 520) * M);
    await tax.saveClassification(a.manager, a.projectId, run.id, { [gen.id]: 'EXPENSE' });
    expect((await tax.taxBalanceResult(a.manager, a.projectId, run.id)).data.types).toEqual({});
    expect(await codeOf(() => tax.saveClassification(a.manager, a.projectId, run.id, { [gen.id]: 'BAD' }))).toBe('INVALID');
    await tax.updateTaxParams(a.manager, a.projectId, run.id, { ratePct: '20', lossCarried: '0', withheld: '0' });
    d = await tax.taxBalanceResult(a.manager, a.projectId, run.id);
    expect(d.result.params.rateBp).toBe(2000); expect(d.result.params.taxDepreciation).toBeNull();
    // خروجی اکسل با فرمول
    const buf = await buildTaxWorkbook({ title: d.title, customer: d.customer, projectName: d.projectName, year: d.year }, d.result);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(expect.arrayContaining(['تراز مالیاتی', 'تعدیلات', 'طبقه‌بندی حساب‌ها', 'هشدارها']));
    const f = wb.getWorksheet('تراز مالیاتی')!.getCell('C11').value as { formula?: string };
    expect(f.formula).toBe('ROUND(C9*C10,0)');
    const t = new ExcelJS.Workbook(); await t.xlsx.load((await buildTaxTemplate()) as unknown as ExcelJS.Buffer); expect(t.worksheets.map((s) => s.name)).toEqual(['تراز مالیاتی', 'تعدیلات']);
    // سایر موسسه‌ها و نقش‌های بدون fs.manage
    expect(await codeOf(() => tax.taxBalanceResult(b.manager, a.projectId, run.id))).toBe('NOT_FOUND');
    expect(await codeOf(() => tax.listTaxBalances(b.manager, a.projectId))).toBe('NOT_FOUND');
    expect(await codeOf(() => tax.deleteTaxBalance(b.manager, a.projectId, run.id))).toBe('NOT_FOUND');
    expect((await tax.listTbStatements(a.manager, a.projectId)).map((x) => x.id)).toContain(st.id);
    // حذف صورت، تراز وابسته را هم پاک می‌کند
    await fs.deleteStatement(a.manager, st.id);
    expect(await tax.listTaxBalances(a.manager, a.projectId)).toEqual([]);
  });
});
