import { isValidJalaaliDate, toGregorian, toJalaali } from 'jalaali-js';
import { toEnDigits } from './text';

export interface Jdate { y: number; m: number; d: number }

/** Parse "1403/02/05" (ASCII or Persian digits, "/" or "-"). Returns null if invalid. */
export function parseJalali(input: string | null | undefined): Jdate | null {
  if (!input) return null;
  const m = toEnDigits(String(input)).trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (!isValidJalaaliDate(y, mo, d)) return null;
  return { y, m: mo, d };
}

export function formatJalali(j: Jdate): string {
  return `${j.y}/${String(j.m).padStart(2, '0')}/${String(j.d).padStart(2, '0')}`;
}

/** Jalali → absolute day number (days since Unix epoch in UTC) for arithmetic. */
export function jalaliToDayNumber(j: Jdate): number {
  const g = toGregorian(j.y, j.m, j.d);
  return Math.round(Date.UTC(g.gy, g.gm - 1, g.gd) / 86400000);
}

export function dayNumberToJalali(n: number): Jdate {
  const dt = new Date(n * 86400000);
  const j = toJalaali(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  return { y: j.jy, m: j.jm, d: j.jd };
}

/** Add days to a Jalali date string. Returns null when the input is invalid. */
export function addDaysJalali(date: string, days: number): string | null {
  const j = parseJalali(date);
  if (!j) return null;
  return formatJalali(dayNumberToJalali(jalaliToDayNumber(j) + days));
}

/** Negative: a<b, 0: equal, positive: a>b. */
export function compareJalali(a: string, b: string): number {
  const ja = parseJalali(a), jb = parseJalali(b);
  if (!ja || !jb) throw new Error('Invalid Jalali date');
  return jalaliToDayNumber(ja) - jalaliToDayNumber(jb);
}

/** Whole days from a to b (b − a). */
export function diffDaysJalali(a: string, b: string): number {
  return -compareJalali(a, b);
}

/** Today's Jalali date in the Asia/Tehran time zone. */
export function todayJalali(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now).split('-').map(Number);
  const j = toJalaali(parts[0], parts[1], parts[2]);
  return formatJalali({ y: j.jy, m: j.jm, d: j.jd });
}

/** Normalize user input to canonical "YYYY/MM/DD" or null. */
export function normalizeJalali(input: string | null | undefined): string | null {
  const j = parseJalali(input);
  return j ? formatJalali(j) : null;
}

/** "2026-11-07" (میلادی) → "1405/08/16"؛ ورودی نامعتبر → "". */
export function isoToJalali(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim()); if (!m) return '';
  const j = toJalaali(Number(m[1]), Number(m[2]), Number(m[3])); return formatJalali({ y: j.jy, m: j.jm, d: j.jd });
}
/** "1405/08/16" → "2026-11-07"؛ ورودی نامعتبر → "". */
export function jalaliToIso(s: string): string {
  const j = parseJalali(s); if (!j) return '';
  const g = toGregorian(j.y, j.m, j.d); return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
}
/** روز هفته‌ی یک تاریخ جلالی؛ شنبه = ۰ ... جمعه = ۶ */
export function jalaliWeekday(j: Jdate): number { return (new Date(jalaliToDayNumber(j) * 86400000).getUTCDay() + 1) % 7; }
export { jalaaliMonthLength as jalaliMonthLength } from 'jalaali-js';
