import { parseJalali } from './jalali';
import type { DossierType } from './labels';

// ---------- دستیار قاعده‌محور (بدون هوش مصنوعی): فهرست پیشنهادی مدارک و کنترل خودکار صورت‌های مالی ----------

export interface DocSuggestion { key: string; title: string; description: string }

/** فهرست پیشنهادیِ عمومی. دامنه‌ی هر کار فرق می‌کند؛ قبل از ارسال برای مشتری، موارد غیرلازم را بردارید. */
export const DOC_SUGGESTIONS: Record<DossierType, DocSuggestion[]> = {
  ACCOUNTING: [
    { key: 'tb', title: 'تراز آزمایشی پایان دوره', description: 'خروجی تراز آزمایشی (ترجیحاً ۴ ستونی) از نرم‌افزار حسابداری، با فایل اکسل' },
    { key: 'gl', title: 'دفتر کل و معین', description: 'گردش حساب‌های اصلی دوره' },
    { key: 'bank', title: 'صورت‌حساب بانکی همه‌ی حساب‌ها', description: 'از ابتدا تا انتهای دوره به‌همراه مانده‌ی پایان دوره' },
    { key: 'cash', title: 'گزارش صندوق و تنخواه', description: 'مانده و گردش صندوق و تنخواه‌گردان‌ها' },
    { key: 'ar_ap', title: 'ریز مانده‌ی بدهکاران و بستانکاران', description: 'مانده‌ی هر شخص در پایان دوره' },
    { key: 'payroll', title: 'لیست حقوق و دستمزد و لیست بیمه', description: 'لیست‌های ماهانه‌ی دوره' },
    { key: 'fixed', title: 'فهرست دارایی‌های ثابت و استهلاک', description: 'شامل تاریخ خرید، بهای تمام‌شده و استهلاک انباشته' },
    { key: 'invoices', title: 'فاکتورهای خرید و فروش دوره', description: 'یا خروجی صورت‌حساب‌های سامانه‌ی مؤدیان' },
    { key: 'stock', title: 'گزارش موجودی کالا', description: 'در صورت وجود انبار' },
  ],
  AUDIT: [
    { key: 'fs', title: 'صورت‌های مالی دوره‌ی جاری و دوره‌ی قبل', description: 'ترازنامه، سود و زیان، جریان وجه نقد و یادداشت‌ها' },
    { key: 'tb', title: 'تراز آزمایشی پایان دوره', description: 'همراه با ریز حساب‌ها' },
    { key: 'ledgers', title: 'دفاتر قانونی', description: 'دفتر روزنامه و کل' },
    { key: 'minutes', title: 'صورتجلسات هیئت‌مدیره و مجامع', description: 'مربوط به دوره و پس از پایان دوره' },
    { key: 'contracts', title: 'قراردادهای عمده', description: 'فروش، خرید، تسهیلات و اجاره' },
    { key: 'bank_confirm', title: 'اطلاعات حساب‌ها و تسهیلات بانکی', description: 'برای ارسال تأییدیه‌ی بانک' },
    { key: 'stock_count', title: 'گزارش موجودی‌گردانی پایان دوره', description: 'در صورت وجود موجودی کالا' },
    { key: 'related', title: 'فهرست اشخاص وابسته و معاملات با آن‌ها', description: '' },
    { key: 'tax_docs', title: 'اظهارنامه‌ها و برگ‌های تشخیص/قطعی مالیات', description: 'سال‌های قبل و آخرین وضعیت' },
    { key: 'lawyer', title: 'فهرست دعاوی و تعهدات احتمالی', description: 'در صورت وجود' },
  ],
  TAX: [
    { key: 'fs', title: 'صورت‌های مالی و تراز آزمایشی سال مالیاتی', description: 'برای تنظیم اظهارنامه‌ی عملکرد' },
    { key: 'prev_return', title: 'اظهارنامه‌ی سال قبل و برگ‌های تشخیص/قطعی', description: 'آخرین وضعیت پرونده‌ی مالیاتی' },
    { key: 'vat', title: 'اظهارنامه‌های ارزش افزوده‌ی دوره‌ها', description: 'و اسناد پرداخت' },
    { key: 'transactions', title: 'فهرست معاملات فصلی', description: 'ارسال‌شده به سازمان امور مالیاتی' },
    { key: 'payroll_tax', title: 'لیست حقوق و مالیات حقوق پرداختی', description: 'ماهانه‌ی سال' },
    { key: 'fixed', title: 'فهرست دارایی‌های ثابت و استهلاک', description: '' },
    { key: 'expense_docs', title: 'اسناد هزینه‌های عمده', description: 'برای هزینه‌های مبلغ‌دار یا محل ابهام' },
    { key: 'tax_letters', title: 'مکاتبات و ابلاغیه‌های مالیاتی', description: 'در صورت وجود' },
  ],
  INSURANCE: [
    { key: 'lists', title: 'لیست‌های بیمه‌ی ماهانه', description: 'همه‌ی ماه‌های دوره' },
    { key: 'payroll', title: 'لیست حقوق و دستمزد', description: 'ماهانه' },
    { key: 'paid', title: 'اسناد پرداخت حق بیمه', description: 'فیش‌ها یا رسیدهای پرداخت' },
    { key: 'staff', title: 'فهرست کارکنان با تاریخ شروع و پایان کار', description: '' },
    { key: 'contractors', title: 'قراردادهای پیمانکاری و لیست‌های آن‌ها', description: 'در صورت وجود' },
    { key: 'prev_audit', title: 'نتیجه‌ی بازرسی یا مفاصاحساب قبلی', description: 'در صورت وجود' },
  ],
  OTHER: [
    { key: 'general', title: 'مدارک و اطلاعات مورد نیاز', description: 'فهرست را با دامنه‌ی کار هماهنگ کنید' },
  ],
};

export type Level = 'ERROR' | 'WARN' | 'INFO';
export interface Finding { level: Level; code: string; message: string }
export interface CheckLine { code: string | null; name: string; debit: number | null; credit: number | null }
export interface CheckInput {
  kind: string; periodEnd: string; projectYear: number; rowCount: number; totalDebit: number | null; totalCredit: number | null;
  lines: CheckLine[]; otherSamePeriod?: number;
}
const nf = (n: number) => n.toLocaleString('fa-IR');

/** کنترل‌های خودکار صورت مالی بارگذاری‌شده. پیام‌ها طوری نوشته شده‌اند که به مشتری هم قابل نمایش باشد. */
export function checkStatement(i: CheckInput): Finding[] {
  const out: Finding[] = [];
  if (i.rowCount === 0) { out.push({ level: 'ERROR', code: 'EMPTY', message: 'فایل هیچ ردیفی ندارد؛ فایل درست را بارگذاری کنید' }); return out; }
  if (i.kind === 'TRIAL_BALANCE' && i.totalDebit !== null && i.totalCredit !== null && i.totalDebit !== i.totalCredit)
    out.push({ level: 'ERROR', code: 'UNBALANCED', message: `تراز متوازن نیست؛ جمع بدهکار و بستانکار ${nf(Math.abs(i.totalDebit - i.totalCredit))} ریال اختلاف دارد` });
  const pe = parseJalali(i.periodEnd);
  if (pe && pe.y !== i.projectYear) out.push({ level: 'WARN', code: 'PERIOD', message: `پایان دوره (${i.periodEnd.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])}) با سال پروژه (${String(i.projectYear).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])}) هم‌خوان نیست؛ مطمئن شوید دوره‌ی درست را انتخاب کرده‌اید` });
  const coded = i.lines.filter((l) => l.code && l.code.trim());
  if (coded.length && coded.length < i.lines.length) out.push({ level: 'INFO', code: 'MISSING_CODE', message: `${nf(i.lines.length - coded.length)} ردیف کد حساب ندارد` });
  const byCode = new Map<string, CheckLine[]>(); for (const l of coded) { const k = l.code!.trim(); (byCode.get(k) ?? byCode.set(k, []).get(k)!).push(l); }
  const dupSame = [...byCode.entries()].filter(([, ls]) => ls.length > 1 && new Set(ls.map((x) => x.name.trim())).size === 1);
  const dupDiff = [...byCode.entries()].filter(([, ls]) => new Set(ls.map((x) => x.name.trim())).size > 1);
  if (dupSame.length) out.push({ level: 'WARN', code: 'DUP_ROWS', message: `${nf(dupSame.length)} کد حساب با نام یکسان بیش از یک بار آمده است (مثلاً ${dupSame[0][0]}) — ردیف تکراری یا جمع‌های میانی ممکن است در فایل باشد` });
  if (dupDiff.length) out.push({ level: 'WARN', code: 'DUP_CODE', message: `${nf(dupDiff.length)} کد حساب برای چند نام مختلف به کار رفته است (مثلاً ${dupDiff[0][0]})` });
  const neg = i.lines.filter((l) => (l.debit ?? 0) < 0 || (l.credit ?? 0) < 0).length;
  if (neg) out.push({ level: 'WARN', code: 'NEGATIVE', message: `${nf(neg)} ردیف مبلغ منفی در ستون بدهکار یا بستانکار دارد` });
  const zero = i.lines.filter((l) => !(l.debit ?? 0) && !(l.credit ?? 0)).length;
  if (zero) out.push({ level: 'INFO', code: 'ZERO', message: `${nf(zero)} ردیف مبلغ ندارد (صفر یا خالی)` });
  if (i.otherSamePeriod && i.otherSamePeriod > 0) out.push({ level: 'WARN', code: 'DUP_STATEMENT', message: 'برای همین نوع و همین پایان دوره قبلاً فایل دیگری بارگذاری شده است' });
  return out;
}
export const worst = (f: Finding[]): Level | null => (f.some((x) => x.level === 'ERROR') ? 'ERROR' : f.some((x) => x.level === 'WARN') ? 'WARN' : f.length ? 'INFO' : null);
