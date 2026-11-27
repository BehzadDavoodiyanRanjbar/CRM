/** فیلتر و جمع فهرست فاکتورها (تابع خالص؛ هم صفحه و هم خروجی‌ها از آن استفاده می‌کنند). */
export interface ListRow { id: string; serialNo: number; dateJalali: string; customerId: string; customer: string; inp: number; ins: number; pre: number; tax: number; tbill: number; status: string; superseded: boolean | number }
export interface ListFilter { from?: string; to?: string; customer?: string; inp?: string; ins?: string; status?: string; serial?: string }

const EN = (v: string) => v.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
/** «1405/1/5» یا «۱۴۰۵-۰۱-۰۵» → «1405/01/05» (برای مقایسه‌ی متنی) */
export const normJalali = (v: string | undefined | null) => { const m = EN(v ?? '').match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})$/); return m ? `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}` : ''; };

export function filterInvoices<T extends ListRow>(rows: T[], f: ListFilter): T[] {
  const from = normJalali(f.from), to = normJalali(f.to), serial = EN(f.serial ?? '');
  return rows.filter((x) => {
    const d = normJalali(x.dateJalali);
    if (from && d < from) return false; if (to && d > to) return false;
    if (f.customer && x.customerId !== f.customer) return false;
    if (f.inp && String(x.inp) !== f.inp) return false;
    if (f.ins && String(x.ins) !== f.ins) return false;
    if (f.status && x.status !== f.status) return false;
    if (serial && !String(x.serialNo).includes(serial)) return false;
    return true;
  });
}
/** ابطال‌شده، کنارگذاشته (جایگزین‌شده) و ردشده در جمع نمی‌آیند؛ برگشت از فروش منفی است. */
export const isCounted = (x: ListRow) => !x.superseded && x.ins !== 3 && x.status !== 'REJECTED';
export function invoiceTotals(rows: ListRow[]) {
  let sales = 0, returns = 0, skipped = 0, pre = 0, tax = 0, total = 0;
  for (const x of rows) {
    if (!isCounted(x)) { skipped++; continue; }
    const sg = x.ins === 4 ? -1 : 1; if (sg === 1) sales++; else returns++;
    pre += sg * x.pre; tax += sg * x.tax; total += sg * x.tbill;
  }
  return { count: sales + returns, sales, returns, skipped, pre, tax, total };
}
