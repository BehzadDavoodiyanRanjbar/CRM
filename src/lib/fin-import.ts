import ExcelJS from 'exceljs';
import { searchKey, toEnDigits } from './text';

/** ردیف خوانده‌شده از خروجی نرم‌افزار حسابداری (تراز آزمایشی یا صورت مالی) */
export interface FinRow { code: string | null; name: string; debit: number | null; credit: number | null; amount: number }
export interface FinParse { rows: FinRow[]; totalDebit: number | null; totalCredit: number | null; warnings: string[]; columns: { code?: string; name: string; debit?: string; credit?: string; amount?: string } }

export const MAX_FIN_ROWS = 20000;
type Raw = (string | number | null)[];

/** عدد از متن یا سلول: ارقام فارسی، جداکننده‌ی هزارگان، پرانتز/منفی‌ پایانی؛ null برای خالی یا غیرعددی */
export function parseNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  let s = toEnDigits(String(v)).replace(/[,٬،\s ]/g, '').replace(/[−–]/g, '-').replace(/٫/g, '.');
  if (s === '' || s === '-') return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s));
  return neg ? -n : n;
}

function csvRows(text: string): Raw[] {
  const t = text.replace(/^﻿/, '');
  const first = t.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t', '|'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Raw[] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row.map((x) => x.trim() || null)); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row.map((x) => x.trim() || null)); }
  return rows;
}

function decodeCsv(buf: Buffer): string {
  const u8 = buf.toString('utf8');
  if (!u8.includes('�')) return u8;
  try { return new TextDecoder('windows-1256').decode(buf); } catch { return u8; }
}

function cellValue(v: ExcelJS.CellValue): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellValue((v as { result: ExcelJS.CellValue }).result);
    if ('richText' in v) return v.richText.map((r) => r.text).join('').trim() || null;
    if ('text' in v) return String((v as { text: unknown }).text).trim() || null;
  }
  return null;
}

export async function sheetRows(bytes: Buffer, fileName: string): Promise<Raw[]> {
  if (/\.csv$|\.txt$/i.test(fileName)) return csvRows(decodeCsv(bytes));
  if (!/\.xlsx$|\.xlsm$/i.test(fileName)) throw new Error('فقط فایل اکسل (xlsx) یا CSV پذیرفته می‌شود. فایل xls قدیمی را در اکسل با «Save As → xlsx» ذخیره کنید.');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer); } catch { throw new Error('فایل اکسل خوانده نشد؛ مطمئن شوید سالم و بدون رمز است'); }
  let best: Raw[] = [];
  for (const ws of wb.worksheets) {
    const rows: Raw[] = [];
    ws.eachRow({ includeEmpty: false }, (r) => { const arr: Raw = []; for (let c = 1; c <= ws.columnCount; c++) arr.push(cellValue(r.getCell(c).value)); rows.push(arr); });
    if (rows.length > best.length) best = rows;
  }
  return best;
}

const has = (k: string, words: string[]) => words.some((w) => k.includes(w));
const CODE = ['کد', 'شماره حساب', 'code'];
const NAME = ['نام حساب', 'عنوان حساب', 'شرح حساب', 'شرح', 'عنوان', 'نام', 'account', 'name', 'description'];
const DEBIT = ['بدهکار', 'بده', 'debit'];
const CREDIT = ['بستانکار', 'بستان', 'credit'];
const AMOUNT = ['مبلغ', 'مانده', 'مقدار', 'amount', 'balance', 'سال جاری', 'سال مالی'];

interface Header { row: number; code?: number; name: number; debit?: number; credit?: number; amount?: number }

function findHeader(rows: Raw[]): Header | null {
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const keys = rows[r].map((c) => (typeof c === 'string' ? searchKey(c) : ''));
    const name = keys.findIndex((k) => k && has(k, NAME) && !has(k, DEBIT) && !has(k, CREDIT) && !has(k, ['کد']));
    if (name < 0) continue;
    const idx = (words: string[], skip: (k: string) => boolean = () => false) => keys.map((k, i) => (k && has(k, words) && !skip(k) ? i : -1)).filter((i) => i >= 0);
    const pick = (list: number[]) => (list.length ? (list.find((i) => keys[i].includes('مانده')) ?? list[list.length - 1]) : undefined);
    const debit = pick(idx(DEBIT)), credit = pick(idx(CREDIT));
    const amount = idx(AMOUNT, (k) => has(k, DEBIT) || has(k, CREDIT)).at(-1);
    const code = keys.findIndex((k, i) => i !== name && k && has(k, CODE));
    if ((debit !== undefined && credit !== undefined) || amount !== undefined) return { row: r, name, code: code >= 0 ? code : undefined, debit, credit, amount: debit !== undefined && credit !== undefined ? undefined : amount };
  }
  return null;
}

/** خواندن تراز آزمایشی/صورت مالی از اکسل یا CSV با تشخیص خودکار سرستون‌ها (فارسی/انگلیسی). */
export async function parseFinancialFile(bytes: Buffer, fileName: string): Promise<FinParse> {
  const rows = await sheetRows(bytes, fileName);
  if (!rows.length) throw new Error('فایل خالی است');
  const h = findHeader(rows);
  if (!h) throw new Error('سرستون‌ها تشخیص داده نشد. فایل باید ستون «نام/عنوان حساب» و ستون‌های «بدهکار» و «بستانکار» (یا یک ستون «مبلغ/مانده») داشته باشد.');
  const head = rows[h.row]; const label = (i?: number) => (i === undefined ? undefined : String(head[i] ?? ''));
  const out: FinRow[] = []; const warnings: string[] = []; let td: number | null = null; let tc: number | null = null; let skipped = 0;
  for (const r of rows.slice(h.row + 1)) {
    const name = r[h.name] === null || r[h.name] === undefined ? '' : String(r[h.name]).trim();
    const code = h.code !== undefined && r[h.code] !== null && r[h.code] !== undefined ? toEnDigits(String(r[h.code])).trim() || null : null;
    const debit = h.debit !== undefined ? parseNumber(r[h.debit]) : null, credit = h.credit !== undefined ? parseNumber(r[h.credit]) : null;
    const single = h.amount !== undefined ? parseNumber(r[h.amount]) : null;
    if (!name && !code) continue;
    if (/^(جمع|total|مجموع)/i.test(searchKey(name))) { if (debit !== null) td = debit; if (credit !== null) tc = credit; continue; }
    if (debit === null && credit === null && single === null) { skipped++; continue; }
    out.push({ code, name: name || `حساب ${code}`, debit, credit, amount: h.amount !== undefined && h.debit === undefined ? (single ?? 0) : (debit ?? 0) - (credit ?? 0) });
    if (out.length > MAX_FIN_ROWS) throw new Error(`تعداد ردیف‌ها بیش از ${MAX_FIN_ROWS.toLocaleString('fa-IR')} است`);
  }
  if (!out.length) throw new Error('هیچ ردیف عددی در فایل پیدا نشد');
  if (skipped) warnings.push(`${skipped.toLocaleString('fa-IR')} ردیف بدون مبلغ (عنوان گروه‌ها) نادیده گرفته شد`);
  if (td === null && h.debit !== undefined && h.credit !== undefined) { td = out.reduce((a, x) => a + (x.debit ?? 0), 0); tc = out.reduce((a, x) => a + (x.credit ?? 0), 0); }
  return { rows: out, totalDebit: td, totalCredit: tc, warnings, columns: { code: label(h.code), name: label(h.name)!, debit: label(h.debit), credit: label(h.credit), amount: label(h.amount) } };
}

export interface CompareRow { key: string; code: string | null; name: string; current: number | null; previous: number | null; change: number; pct: number | null; flag: 'NEW' | 'REMOVED' | 'BIG' | null }

/** مقایسه‌ی دو دوره بر پایه‌ی کد حساب (یا نام در نبود کد). */
export function compareLines(cur: { code: string | null; name: string; amount: number }[], prev: { code: string | null; name: string; amount: number }[], bigPct = 30): CompareRow[] {
  const key = (x: { code: string | null; name: string }) => (x.code ? `c:${x.code}` : `n:${searchKey(x.name)}`);
  const sum = (list: typeof cur) => { const m = new Map<string, { code: string | null; name: string; amount: number }>(); for (const x of list) { const k = key(x); const e = m.get(k); if (e) e.amount += x.amount; else m.set(k, { ...x }); } return m; };
  const a = sum(cur), b = sum(prev); const rows: CompareRow[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const c = a.get(k), p = b.get(k); const cv = c?.amount ?? null, pv = p?.amount ?? null; const change = (cv ?? 0) - (pv ?? 0);
    const pct = pv ? Math.round((change / Math.abs(pv)) * 100) : null;
    const flag = !p ? 'NEW' : !c ? 'REMOVED' : pct !== null && Math.abs(pct) >= bigPct ? 'BIG' : null;
    rows.push({ key: k, code: (c ?? p)!.code, name: (c ?? p)!.name, current: cv, previous: pv, change, pct, flag });
  }
  return rows;
}
