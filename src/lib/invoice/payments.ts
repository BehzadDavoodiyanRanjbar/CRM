import { isoToJalali, jalaliToIso, normalizeJalali } from '../jalali';
import { toEnDigits } from '../text';
import type { PaymentRow } from './types';

/** ردیف‌های ویرایشگر (تاریخ شمسی) ← ردیف‌های ذخیره‌شده (تاریخ میلادی)؛ ردیف کاملاً خالی نادیده گرفته می‌شود. */
export function paymentsFromForm(rows: Record<string, unknown>[] | null | undefined): PaymentRow[] {
  const out: PaymentRow[] = [];
  for (const r of rows ?? []) {
    const g = (k: string) => toEnDigits(String(r[k] ?? '').trim());
    if (!['iinn', 'acn', 'trmn', 'trn', 'pcn', 'pid', 'pmt', 'pv'].some((k) => g(k))) continue;
    const dj = normalizeJalali(g('dateJalali')); const n = (k: string) => { const v = Number(g(k).replace(/[,٬،\s]/g, '')); return g(k) && Number.isFinite(v) ? v : NaN; };
    out.push({ iinn: g('iinn'), acn: g('acn'), trmn: g('trmn'), trn: g('trn'), pcn: g('pcn'), pid: g('pid'), pmt: n('pmt'), pv: n('pv'), dateGregorian: dj ? jalaliToIso(dj) : '', timeHM: g('timeHM') || '12:00' });
  }
  return out;
}
/** عکسِ آن برای نمایش در ویرایشگر */
export function paymentsToForm(rows: unknown): Record<string, string>[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((p) => { const o = p as Record<string, unknown>; const s = (k: string) => (o[k] === undefined || o[k] === null || Number.isNaN(o[k]) ? '' : String(o[k])); return { iinn: s('iinn'), acn: s('acn'), trmn: s('trmn'), trn: s('trn'), pcn: s('pcn'), pid: s('pid'), pmt: s('pmt'), pv: s('pv'), dateJalali: o.dateGregorian ? isoToJalali(String(o.dateGregorian)) : '', timeHM: s('timeHM') || '12:00' }; });
}

