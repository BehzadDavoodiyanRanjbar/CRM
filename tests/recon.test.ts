import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { classifyHeader, parseInvoiceFile, toJalaliDate, kindOf } from '@/lib/recon/parse';
import { reconcile, noKey } from '@/lib/recon/engine';
import type { Dataset, InvRow, Params } from '@/lib/recon/types';

const P: Params = { year: 1405, quarter: 2, toleranceRial: 1000, dateDays: 7 };
let n = 0;
const row = (dataset: Dataset, o: Partial<InvRow>): InvRow => ({ dataset, rowNo: ++n, invoiceNo: null, taxId: null, date: '1405/04/10', cpId: null, cpName: null, net: null, vat: null, total: null, status: null, subject: null, note: null, kind: 'NORMAL', ...o });
const amt = (net: number) => ({ net, vat: Math.round(net * 0.1), total: Math.round(net * 1.1) });

async function xlsx(headers: string[], rows: (string | number)[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('گزارش');
  ws.addRow(['گزارش آزمایشی']); ws.addRow(headers); rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('recon / header recognition', () => {
  it('Moodian-style and accounting-style headers', () => {
    const c = (h: string, d: Dataset = 'MOODIAN_SALES') => classifyHeader(h, d);
    expect(c('شماره منحصر به فرد مالیاتی')).toBe('taxId');
    expect(c('شماره منحصربه‌فرد مالیاتی')).toBe('taxId');
    expect(c('مبلغ قبل از مالیات')).toBe('net');
    expect(c('مبلغ کل پس از کسر تخفیف')).toBe('net');
    expect(c('مالیات بر ارزش افزوده')).toBe('vat');
    expect(c('جمع مالیات')).toBe('vat');
    expect(c('نرخ مالیات بر ارزش افزوده')).toBeNull();
    expect(c('مبلغ کل صورتحساب')).toBe('total');
    expect(c('جمع کل')).toBe('total');
    expect(c('شماره فاکتور')).toBe('invoiceNo');
    expect(c('تاریخ صدور صورتحساب')).toBe('date');
    expect(c('موضوع صورتحساب')).toBe('subject');
    expect(c('شناسه ملی خریدار', 'MOODIAN_SALES')).toBe('cpId');
    expect(c('شناسه ملی فروشنده', 'MOODIAN_SALES')).toBeNull();   // خودِ مؤدی
    expect(c('شناسه ملی فروشنده', 'MOODIAN_PURCHASES')).toBe('cpId');
    expect(c('نام خریدار', 'MOODIAN_SALES')).toBe('cpName');
    expect(c('نام فروشنده', 'MOODIAN_SALES')).toBeNull();
  });
  it('dates: jalali, gregorian, excel serial; kinds', () => {
    expect(toJalaliDate('۱۴۰۵/۰۴/۰۵')).toBe('1405/04/05');
    expect(toJalaliDate('2026-06-26')).toBe('1405/04/05');
    expect(toJalaliDate(46199)).toBe('1405/04/05');
    expect(toJalaliDate('بی‌معنی')).toBeNull();
    expect(kindOf('تأیید شده', 'ابطالی')).toBe('CANCELLED');
    expect(kindOf('رد شده', null)).toBe('REJECTED');
    expect(kindOf('موفق', 'برگشت از فروش')).toBe('RETURN');
    expect(kindOf('موفق', 'اصلی')).toBe('NORMAL');
    expect(noKey('F-۰۰۱۲')).toBe(noKey('f0012'));
  });
});

describe('recon / file parsing', () => {
  it('reads a Moodian sales xlsx, derives missing amounts, skips total rows', async () => {
    const buf = await xlsx(['ردیف', 'شماره منحصر به فرد مالیاتی', 'شماره صورتحساب', 'تاریخ صدور', 'موضوع صورتحساب', 'شناسه ملی خریدار', 'نام خریدار', 'مبلغ کل پس از کسر تخفیف', 'جمع مالیات بر ارزش افزوده', 'وضعیت'],
      [[1, 'A1B2C3D4E5F6A7', '۱۰۱', '۱۴۰۵/۰۴/۱۰', 'اصلی', '10100000001', 'شرکت الف', 1000000, 100000, 'تأیید شده'],
       [2, 'A1B2C3D4E5F6A8', '102', '2026-06-27', 'برگشت از فروش', '10100000002', 'شرکت ب', 500000, 50000, 'تأیید شده'],
       ['جمع', '', '', '', '', '', '', 1500000, 150000, '']]);
    const r = await parseInvoiceFile(buf, 'sales.xlsx', 'MOODIAN_SALES');
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ taxId: 'A1B2C3D4E5F6A7', invoiceNo: '101', date: '1405/04/10', cpId: '10100000001', net: 1000000, vat: 100000, total: 1100000, kind: 'NORMAL' });
    expect(r.rows[1]).toMatchObject({ kind: 'RETURN', total: -550000, net: -500000 });
    expect(r.columns.net).toBe('مبلغ کل پس از کسر تخفیف');
  });
  it('accounting export with only debit/credit amounts', async () => {
    const buf = await xlsx(['شماره سند', 'تاریخ', 'شرح', 'بدهکار', 'بستانکار'], [['12', '1405/05/01', 'هزینه حمل', 2200000, 0]]);
    const r = await parseInvoiceFile(buf, 'exp.xlsx', 'ACC_EXPENSES');
    expect(r.rows[0]).toMatchObject({ invoiceNo: '12', total: 2200000 });
  });
  it('clear errors', async () => {
    await expect(parseInvoiceFile(await xlsx(['الف', 'ب'], [['1', '2']]), 'x.xlsx', 'ACC_SALES')).rejects.toThrow('سرستون‌ها تشخیص داده نشد');
    await expect(parseInvoiceFile(Buffer.from('x'), 'x.pdf', 'ACC_SALES')).rejects.toThrow();
  });
});

describe('recon / matching', () => {
  const sales = () => {
    n = 0;
    return [
      // مطابق با شماره منحصربه‌فرد
      row('MOODIAN_SALES', { taxId: 'TAX0000000000001', invoiceNo: '1', cpId: '111', ...amt(1_000_000) }),
      row('ACC_SALES', { taxId: 'TAX0000000000001', invoiceNo: '1', cpId: '111', ...amt(1_000_000) }),
      // مطابق با شماره + طرف حساب (بدون شماره مالیاتی در حسابداری، با صفر ابتدایی)
      row('MOODIAN_SALES', { taxId: 'TAX0000000000002', invoiceNo: '0002', cpId: '222', ...amt(2_000_000) }),
      row('ACC_SALES', { invoiceNo: '2', cpId: '0222', ...amt(2_000_000) }),
      // اختلاف مبلغ
      row('MOODIAN_SALES', { taxId: 'TAX0000000000003', invoiceNo: '3', cpId: '333', ...amt(3_000_000) }),
      row('ACC_SALES', { invoiceNo: '3', cpId: '333', ...amt(2_500_000) }),
      // فقط در مودیان
      row('MOODIAN_SALES', { taxId: 'TAX0000000000004', invoiceNo: '4', cpId: '444', ...amt(400_000) }),
      // فقط در حسابداری
      row('ACC_SALES', { invoiceNo: '9', cpId: '999', ...amt(900_000) }),
      // ابطال‌شده در مودیان و در حسابداری نیست → خارج از مغایرت
      row('MOODIAN_SALES', { taxId: 'TAX0000000000005', invoiceNo: '5', cpId: '555', kind: 'CANCELLED', ...amt(500_000) }),
      // دوره‌ی متفاوت: مودیان تیر، حسابداری مهر
      row('MOODIAN_SALES', { taxId: 'TAX0000000000006', invoiceNo: '6', cpId: '666', date: '1405/06/30', ...amt(600_000) }),
      row('ACC_SALES', { invoiceNo: '6', cpId: '666', date: '1405/07/02', ...amt(600_000) }),
      // تکراری در حسابداری
      row('ACC_SALES', { invoiceNo: '1', cpId: '111', ...amt(1_000_000) }),
      // بدون شماره: طرف حساب + مبلغ + تاریخ نزدیک
      row('MOODIAN_SALES', { taxId: 'TAX0000000000007', invoiceNo: null, cpId: '777', date: '1405/04/12', ...amt(700_000) }),
      row('ACC_SALES', { invoiceNo: null, cpId: '777', date: '1405/04/14', ...amt(700_000) }),
    ];
  };
  it('classifies every case', () => {
    const r = reconcile(sales(), P).sales;
    expect(r.matched.map((x) => x.by).sort()).toEqual(['CP_AMOUNT_DATE', 'NO_CP', 'TAXID']);
    const diffBy = Object.fromEntries(r.diff.map((x) => [x.a.invoiceNo ?? 'none', x.flags]));
    expect(diffBy['3']).toEqual(expect.arrayContaining(['AMOUNT', 'VAT']));
    expect(diffBy['6']).toContain('PERIOD');
    expect(r.onlyA.map((x) => x.invoiceNo)).toEqual(['4']);
    expect(r.onlyB.map((x) => x.invoiceNo)).toEqual(['9']);
    expect(r.excluded.map((x) => x.invoiceNo)).toEqual(['5']);
    expect(r.duplicates).toHaveLength(1);
    expect(r.outOfPeriod.map((x) => x.invoiceNo)).toEqual(['6']);
  });
  it('one-to-one: every row lands in exactly one bucket', () => {
    const rows = sales(); const r = reconcile(rows, P).sales;
    const total = r.matched.length * 2 + r.diff.length * 2 + r.onlyA.length + r.onlyB.length + r.excluded.length + r.duplicates.length;
    expect(total).toBe(rows.length);
  });
  it('totals exclude cancelled and give a per-counterparty difference', () => {
    const r = reconcile(sales(), P).sales;
    expect(r.totalsA.count).toBe(6);                           // بدون ابطال‌شده
    expect(r.byCp.find((x) => x.cpId === '333')?.diff).toBe(550_000);
  });
  it('purchases = purchases + expenses; VAT summary', () => {
    n = 0;
    const rows = [
      row('MOODIAN_PURCHASES', { taxId: 'P1', invoiceNo: '10', cpId: '1', ...amt(1_000_000) }),
      row('ACC_PURCHASES', { invoiceNo: '10', cpId: '1', ...amt(1_000_000) }),
      row('MOODIAN_PURCHASES', { taxId: 'P2', invoiceNo: '11', cpId: '2', ...amt(2_000_000) }),
      row('ACC_EXPENSES', { invoiceNo: '11', cpId: '2', ...amt(2_000_000) }),
      row('ACC_EXPENSES', { invoiceNo: '77', cpId: '7', ...amt(300_000) }),
      row('MOODIAN_SALES', { taxId: 'S1', invoiceNo: '1', cpId: '9', ...amt(5_000_000) }),
      row('ACC_SALES', { invoiceNo: '1', cpId: '9', ...amt(5_000_000) }),
    ];
    const r = reconcile(rows, P);
    expect(r.purchases.matched).toHaveLength(2);
    expect(r.purchases.onlyB.map((x) => x.invoiceNo)).toEqual(['77']);
    expect(r.vat.salesVatA).toBe(500_000); expect(r.vat.purchVatA).toBe(300_000); expect(r.vat.payableA).toBe(200_000);
    expect(r.vat.purchVatB).toBe(330_000); expect(r.vat.payableB).toBe(170_000); expect(r.vat.payableDiff).toBe(30_000);
    expect(r.vat.purchVatOnlyB).toBe(30_000);
  });
  it('missing datasets are called out', () => {
    expect(reconcile([], P).notes.join(' ')).toContain('بارگذاری نشده');
  });
});
