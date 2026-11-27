import { describe, expect, it } from 'vitest';
import { filterInvoices, invoiceTotals, isCounted, normJalali, type ListRow } from '@/lib/invoice/list-filter';

const row = (o: Partial<ListRow>): ListRow => ({ id: 'x', serialNo: 1, dateJalali: '1405/08/20', customerId: 'c1', customer: 'الف', inp: 1, ins: 1, pre: 100, tax: 10, tbill: 110, status: 'CONFIRMED', superseded: false, ...o });

describe('فهرست فاکتورها — فیلتر', () => {
  const rows = [row({ id: 'a', serialNo: 10, dateJalali: '1405/08/03' }), row({ id: 'b', serialNo: 11, dateJalali: '1405/08/20', customerId: 'c2', status: 'READY' }), row({ id: 'c', serialNo: 120, dateJalali: '1405/09/01', ins: 3 })];
  it('بازه‌ی تاریخ (ارقام فارسی و بدون صفر پیشرو هم پذیرفته می‌شود)', () => {
    expect(filterInvoices(rows, { from: '۱۴۰۵/۸/۴', to: '1405/08/30' }).map((x) => x.id)).toEqual(['b']);
    expect(normJalali('1405-1-5')).toBe('1405/01/05'); expect(normJalali('خراب')).toBe('');
  });
  it('مشتری، وضعیت، موضوع و سریال', () => {
    expect(filterInvoices(rows, { customer: 'c2' }).map((x) => x.id)).toEqual(['b']);
    expect(filterInvoices(rows, { status: 'READY' }).map((x) => x.id)).toEqual(['b']);
    expect(filterInvoices(rows, { ins: '3' }).map((x) => x.id)).toEqual(['c']);
    expect(filterInvoices(rows, { serial: '۱۲' }).map((x) => x.id)).toEqual(['c']);
    expect(filterInvoices(rows, {}).length).toBe(3);
  });
});

describe('فهرست فاکتورها — جمع‌ها', () => {
  it('ابطال‌شده، کنارگذاشته و ردشده در جمع نمی‌آیند؛ برگشت منفی است', () => {
    const rows = [row({ tbill: 110 }), row({ ins: 4, pre: 50, tax: 5, tbill: 55 }), row({ ins: 3 }), row({ superseded: true }), row({ status: 'REJECTED' })];
    expect(rows.map(isCounted)).toEqual([true, true, false, false, false]);
    expect(invoiceTotals(rows)).toEqual({ count: 2, sales: 1, returns: 1, skipped: 3, pre: 50, tax: 5, total: 55 });
  });
  it('فهرست خالی', () => { expect(invoiceTotals([])).toEqual({ count: 0, sales: 0, returns: 0, skipped: 0, pre: 0, tax: 0, total: 0 }); });
});
