import { sheetRows, parseNumber } from '../fin-import';
import { isoToJalali, normalizeJalali } from '../jalali';
import { searchKey, toEnDigits } from '../text';
import type { Dataset, InvKind, InvRow } from './types';
import { isMoodian, isSalesSide } from './types';

type Raw = (string | number | null)[];
export const MAX_RECON_ROWS = 50000;
export type Field = 'taxId' | 'invoiceNo' | 'date' | 'cpId' | 'cpName' | 'net' | 'vat' | 'total' | 'status' | 'subject' | 'note' | 'debit' | 'credit';

export interface ParsedInvoices { rows: InvRow[]; warnings: string[]; columns: Partial<Record<Field, string>>; skipped: number }

const inc = (k: string, ws: string[]) => ws.some((w) => k.includes(w));

/** سرستون → فیلد (قاعده‌های مرتب؛ اولین قاعده‌ی منطبق برنده است). `side` تعیین می‌کند ستون «خریدار/فروشنده» طرف حساب است یا خودِ موسسه. */
export function classifyHeader(raw: string, dataset: Dataset): Field | null {
  const k = searchKey(raw); if (!k) return null;
  const sales = isSalesSide(dataset);
  const mine = sales ? 'فروشنده' : 'خریدار';   // این ستون‌ها مربوط به خودِ مؤدی‌اند
  const other = sales ? 'خریدار' : 'فروشنده';
  if (inc(k, ['شماره منحصر', 'شماره یکتا', 'شناسه یکتا', 'شماره مالیاتی', 'tax id', 'taxid', 'شماره منحصربه']) || k === 'شماره منحصر به فرد مالیاتی') return 'taxId';
  if (inc(k, ['شناسه ملی', 'کد ملی', 'شماره ملی', 'کد اقتصادی', 'شماره اقتصادی', 'شناسه/کد', 'کد/شناسه', 'شناسه اقتصادی', 'national'])) {
    if (k.includes(mine) && !k.includes(other)) return null;
    return 'cpId';
  }
  if (inc(k, ['قبل از مالیات', 'قبل از ارزش', 'بدون مالیات', 'پس از تخفیف', 'پس از کسر تخفیف', 'بعد از تخفیف', 'خالص', 'مبلغ ناخالص بدون', 'net'])) return 'net';
  if (inc(k, ['نرخ', 'درصد', 'شماره', 'پرداخت']) === false && inc(k, ['ارزش افزوده', 'مالیات', 'vat', 'مالیات و عوارض'])) return 'vat';
  if (inc(k, ['جمع کل', 'مبلغ کل', 'مبلغ نهایی', 'قابل پرداخت', 'مبلغ فاکتور', 'جمع فاکتور', 'مبلغ صورتحساب', 'جمع صورتحساب', 'مجموع', 'total', 'مبلغ ریالی']) || k === 'مبلغ' || k === 'جمع') return 'total';
  if (k.includes('بدهکار')) return 'debit';
  if (k.includes('بستانکار')) return 'credit';
  if (inc(k, ['شماره صورتحساب', 'شماره صورت حساب', 'شماره فاکتور', 'شماره سند', 'شماره', 'invoice', 'ش فاکتور', 'ش صورتحساب', 'سریال'])) return 'invoiceNo';
  if (k.includes('تاریخ') || k === 'date') return 'date';
  if (inc(k, ['موضوع'])) return 'subject';
  if (k.includes('وضعیت') || k === 'status') return 'status';
  if (inc(k, ['نام', 'طرف حساب', 'مشتری', 'تامین', 'تأمین', 'فروشنده', 'خریدار', 'party', 'name'])) {
    if (k.includes(mine) && !k.includes(other)) return null;
    return 'cpName';
  }
  if (inc(k, ['شرح', 'توضیح', 'بابت', 'حساب', 'سرفصل', 'note', 'description'])) return 'note';
  return null;
}

/** اولویت انتخاب وقتی چند ستون به یک فیلد می‌رسند (کوچک‌تر بهتر). */
function prio(field: Field, k: string): number {
  if (field === 'date') return k.includes('صدور') ? 0 : inc(k, ['فاکتور', 'صورتحساب', 'صورت حساب']) ? 1 : k.includes('ثبت') ? 3 : 2;
  if (field === 'invoiceNo') return inc(k, ['صورتحساب', 'صورت حساب', 'فاکتور']) ? 0 : k.includes('سند') ? 2 : 1;
  if (field === 'vat') return k.includes('جمع') ? 0 : 1;
  if (field === 'total') return inc(k, ['صورتحساب', 'فاکتور', 'جمع کل', 'مبلغ کل']) ? 0 : 1;
  if (field === 'cpName') return inc(k, ['طرف حساب', 'خریدار', 'فروشنده', 'مشتری', 'تامین', 'تأمین']) ? 0 : 1;
  return 0;
}

export function findInvoiceHeader(rows: Raw[], dataset: Dataset): { row: number; map: Partial<Record<Field, number>>; labels: Partial<Record<Field, string>> } | null {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const best: Partial<Record<Field, { i: number; p: number }>> = {};
    rows[r].forEach((c, i) => {
      if (typeof c !== 'string') return;
      const f = classifyHeader(c, dataset); if (!f) return;
      const p = prio(f, searchKey(c)); const cur = best[f];
      if (!cur || p < cur.p) best[f] = { i, p };
    });
    const f = Object.keys(best) as Field[];
    const hasAmount = f.some((x) => ['total', 'net', 'vat', 'debit', 'credit'].includes(x));
    const hasId = f.some((x) => ['invoiceNo', 'taxId', 'date'].includes(x));
    if (f.length >= 3 && hasAmount && hasId) {
      const map: Partial<Record<Field, number>> = {}; const labels: Partial<Record<Field, string>> = {};
      for (const x of f) { map[x] = best[x]!.i; labels[x] = String(rows[r][best[x]!.i]); }
      return { row: r, map, labels };
    }
  }
  return null;
}

/** تاریخ شمسی/میلادی/سریال اکسل → «1405/07/12» (یا null) */
export function toJalaliDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { const ms = Math.round((v - 25569) * 86400000); return isoToJalali(new Date(ms).toISOString().slice(0, 10)) || null; }
    return null;
  }
  const s = toEnDigits(String(v)).trim();
  const m = s.match(/(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    if (y >= 1300 && y < 1500) return normalizeJalali(`${m[1]}/${m[2]}/${m[3]}`);
    if (y >= 1900 && y < 2200) return isoToJalali(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`) || null;
  }
  const c = s.match(/^(\d{2})(\d{2})(\d{2})$/); // 050712
  if (c) return normalizeJalali(`14${c[1]}/${c[2]}/${c[3]}`);
  return null;
}

export const cleanId = (v: unknown): string | null => { const d = toEnDigits(String(v ?? '')).replace(/\D/g, ''); return d.length >= 5 ? d : null; };
export const cleanTaxId = (v: unknown): string | null => { const s = toEnDigits(String(v ?? '')).replace(/[^0-9A-Za-z]/g, '').toUpperCase(); return s.length >= 8 ? s : null; };
const txt = (v: unknown, n = 300): string | null => { const s = v === null || v === undefined ? '' : String(v).trim(); return s ? s.slice(0, n) : null; };

export function kindOf(status: string | null, subject: string | null): InvKind {
  const s = searchKey(`${status ?? ''} ${subject ?? ''}`);
  if (inc(s, ['ابطال', 'باطل', 'cancel'])) return 'CANCELLED';
  if (inc(s, ['رد شده', 'ردشده', 'ناموفق', 'خطا', 'reject', 'failed'])) return 'REJECTED';
  if (inc(s, ['در انتظار', 'درانتظار', 'pending', 'در حال بررسی', 'ارسال شده'])) return 'PENDING';
  if (inc(s, ['برگشت'])) return 'RETURN';
  if (inc(s, ['اصلاح'])) return 'CORRECTION';
  return 'NORMAL';
}

/** خواندن گزارش خرید/فروش/هزینه (xlsx یا CSV) با تشخیص خودکار سرستون‌ها. */
export async function parseInvoiceFile(bytes: Buffer, fileName: string, dataset: Dataset): Promise<ParsedInvoices> {
  const rows = await sheetRows(bytes, fileName);
  if (!rows.length) throw new Error('فایل خالی است');
  const h = findInvoiceHeader(rows, dataset);
  if (!h) throw new Error('سرستون‌ها تشخیص داده نشد. فایل باید دست‌کم ستون‌های «شماره صورتحساب/فاکتور» (یا شماره منحصربه‌فرد مالیاتی یا تاریخ) و مبلغ («جمع کل» یا «مبلغ قبل از مالیات» و «مالیات بر ارزش افزوده») داشته باشد. فایل «قالب استاندارد» را دانلود کنید.');
  const m = h.map; const warnings: string[] = []; const out: InvRow[] = []; let skipped = 0; let badDate = 0; let rowInconsistent = 0;
  const get = (r: Raw, f: Field) => (m[f] === undefined ? null : r[m[f]!]);
  const sales = isSalesSide(dataset);
  for (let ri = h.row + 1; ri < rows.length; ri++) {
    const r = rows[ri];
    if (r.every((c) => c === null || c === '')) continue;
    const first = searchKey(String(r.find((c) => c !== null && c !== '') ?? ''));
    if (/^(جمع|مجموع|total|جمع کل)/.test(first)) continue;       // ردیف جمع انتهای گزارش
    let net = parseNumber(get(r, 'net')), vat = parseNumber(get(r, 'vat')), total = parseNumber(get(r, 'total'));
    if (total === null && net === null && vat === null) { const d = parseNumber(get(r, sales ? 'credit' : 'debit')) ?? parseNumber(get(r, sales ? 'debit' : 'credit')); if (d !== null) total = d; }
    const invoiceNo = txt(toEnDigits(String(get(r, 'invoiceNo') ?? '')), 60), taxId = cleanTaxId(get(r, 'taxId'));
    if (total === null && net === null && vat === null) { skipped++; continue; }
    if (!invoiceNo && !taxId && !get(r, 'date')) { skipped++; continue; }
    if (total === null && net !== null && vat !== null) total = net + vat;
    else if (net === null && total !== null && vat !== null) net = total - vat;
    else if (vat === null && total !== null && net !== null) vat = total - net;
    else if (total !== null && net !== null && vat !== null && Math.abs(net + vat - total) > 1000) rowInconsistent++;
    const dateRaw = get(r, 'date'); const date = toJalaliDate(dateRaw); if (dateRaw && !date) badDate++;
    const status = txt(get(r, 'status'), 60), subject = txt(get(r, 'subject'), 60);
    const kind = kindOf(status, subject);
    // برگشت از فروش/خرید: اگر مبلغ‌ها مثبت آمده‌اند منفی حساب می‌شوند
    const sign = kind === 'RETURN' && (total ?? net ?? 0) > 0 ? -1 : 1;
    out.push({ dataset, rowNo: ri + 1, invoiceNo, taxId, date, cpId: cleanId(get(r, 'cpId')), cpName: txt(get(r, 'cpName'), 200),
      net: net === null ? null : net * sign, vat: vat === null ? null : vat * sign, total: total === null ? null : total * sign, status, subject, note: txt(get(r, 'note'), 300), kind });
    if (out.length > MAX_RECON_ROWS) throw new Error(`تعداد ردیف‌ها بیش از ${MAX_RECON_ROWS.toLocaleString('fa-IR')} است؛ فایل را به دوره‌های کوچک‌تر تقسیم کنید`);
  }
  if (!out.length) throw new Error('هیچ ردیف صورتحسابی با مبلغ در فایل پیدا نشد');
  if (skipped) warnings.push(`${skipped.toLocaleString('fa-IR')} ردیف بدون مبلغ یا بدون شناسه نادیده گرفته شد`);
  if (badDate) warnings.push(`تاریخ ${badDate.toLocaleString('fa-IR')} ردیف خوانده نشد (فرمت مثل 1405/07/12 یا 2026-10-04 باشد)`);
  if (rowInconsistent) warnings.push(`در ${rowInconsistent.toLocaleString('fa-IR')} ردیف «مبلغ + مالیات» با «جمع کل» برابر نبود`);
  if (m.vat === undefined && !out.some((x) => x.vat !== null)) warnings.push('ستون مالیات بر ارزش افزوده پیدا نشد؛ مقایسه فقط روی جمع کل انجام می‌شود');
  if (!isMoodian(dataset) && m.cpId === undefined) warnings.push('ستون شناسه ملی/کد اقتصادی طرف حساب پیدا نشد؛ تطبیق با شماره صورتحساب، تاریخ و مبلغ انجام می‌شود (دقت کمتر)');
  if (m.taxId === undefined && isMoodian(dataset)) warnings.push('ستون «شماره منحصربه‌فرد مالیاتی» پیدا نشد');
  return { rows: out, warnings, columns: h.labels, skipped };
}
