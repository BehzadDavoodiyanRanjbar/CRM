import { diffDaysJalali } from '../jalali';
import { searchKey, toEnDigits } from '../text';
import type { Dataset, InvRow, Params } from './types';
import { isMoodian } from './types';

/** نوع تطابق: چقدر مطمئن هستیم دو ردیف یک صورتحساب‌اند */
export type MatchBy = 'TAXID' | 'NO_CP' | 'NO_ONLY' | 'CP_AMOUNT_DATE';
export const MATCH_LABELS: Record<MatchBy, string> = {
  TAXID: 'شماره منحصربه‌فرد مالیاتی', NO_CP: 'شماره صورتحساب + شناسه طرف حساب', NO_ONLY: 'فقط شماره صورتحساب (طرف حساب نامشخص یا متفاوت)', CP_AMOUNT_DATE: 'طرف حساب + مبلغ + تاریخ (بدون شماره)',
};
export type Flag = 'AMOUNT' | 'VAT' | 'PERIOD' | 'DATE' | 'CP' | 'CANCELLED' | 'REJECTED' | 'PENDING' | 'WEAK';
export const FLAG_LABELS: Record<Flag, string> = {
  AMOUNT: 'اختلاف مبلغ', VAT: 'اختلاف مالیات', PERIOD: 'تعلق به دوره‌ی دیگر', DATE: 'اختلاف تاریخ', CP: 'طرف حساب متفاوت',
  CANCELLED: 'ابطال‌شده در سامانه مودیان ولی در حسابداری ثبت است', REJECTED: 'رد شده در سامانه مودیان', PENDING: 'در انتظار تأیید در سامانه مودیان', WEAK: 'تطابق ضعیف؛ بررسی دستی',
};
export interface Pair { a: InvRow; b: InvRow; by: MatchBy; flags: Flag[]; diffNet: number | null; diffVat: number | null; diffTotal: number | null; dateDiff: number | null }
export interface Totals { count: number; net: number; vat: number; total: number }
export interface SideResult {
  side: 'SALES' | 'PURCHASES';
  matched: Pair[]; diff: Pair[]; onlyA: InvRow[]; onlyB: InvRow[]; excluded: InvRow[]; duplicates: InvRow[]; outOfPeriod: InvRow[];
  totalsA: Totals; totalsB: Totals; byCp: CpDiff[]; byMonth: MonthRow[];
}
export interface CpDiff { key: string; cpId: string | null; name: string | null; a: number; b: number; diff: number; countA: number; countB: number }
export interface MonthRow { month: number; a: Totals; b: Totals }
export interface VatSummary {
  salesVatA: number; salesVatB: number; purchVatA: number; purchVatB: number;
  payableA: number; payableB: number; payableDiff: number;
  purchVatOnlyB: number; purchVatOnlyA: number; salesVatOnlyA: number; salesVatOnlyB: number;
}
export interface ReconResult { params: Params; sales: SideResult; purchases: SideResult; vat: VatSummary; notes: string[] }

const zero = (): Totals => ({ count: 0, net: 0, vat: 0, total: 0 });
const addT = (t: Totals, r: InvRow) => { t.count++; t.net += r.net ?? 0; t.vat += r.vat ?? 0; t.total += r.total ?? r.net ?? 0; };
export const QUARTER_LABELS_FA = ['', 'فصل بهار', 'فصل تابستان', 'فصل پاییز', 'فصل زمستان'] as const;
export const quarterMonths = (q: number): [number, number] => [(q - 1) * 3 + 1, q * 3];
export function monthOf(date: string | null): { y: number; m: number } | null { const m = date?.match(/^(\d{4})\/(\d{2})\//); return m ? { y: Number(m[1]), m: Number(m[2]) } : null; }
export function inPeriod(date: string | null, p: Params): boolean {
  const d = monthOf(date); if (!d) return true; // تاریخ نامشخص: خارج از دوره حساب نمی‌شود
  const [a, b] = quarterMonths(p.quarter); return d.y === p.year && d.m >= a && d.m <= b;
}

export const noKey = (s: string | null): string => (s ? toEnDigits(s).replace(/[^0-9A-Za-z؀-ۿ]/g, '').toLowerCase().replace(/^0+/, '') : '');
const numCore = (s: string | null): string => (s ? toEnDigits(s).replace(/\D/g, '').replace(/^0+/, '') : '');
const cpKey = (s: string | null): string => (s ? s.replace(/^0+/, '') : '');
const nameKey = (s: string | null): string => (s ? searchKey(s).replace(/[^0-9a-z؀-ۿ]/g, '') : '');
const tot = (r: InvRow) => r.total ?? r.net ?? 0;

/** ردیف‌های تکراری داخل یک گزارش (همان شماره مالیاتی، یا همان شماره+طرف حساب+مبلغ) */
function splitDuplicates(rows: InvRow[]): { keep: InvRow[]; dups: InvRow[] } {
  const seen = new Set<string>(); const keep: InvRow[] = []; const dups: InvRow[] = [];
  for (const r of rows) {
    const keys = [r.taxId ? `t:${r.taxId}` : null, r.invoiceNo ? `n:${noKey(r.invoiceNo)}|${cpKey(r.cpId)}|${tot(r)}` : null].filter((k): k is string => k !== null);
    if (keys.some((k) => seen.has(k))) { dups.push(r); continue; }
    keys.forEach((k) => seen.add(k));
    keep.push(r);
  }
  return { keep, dups };
}

type Cand = { a: InvRow; b: InvRow; by: MatchBy; score: number };

function matchSide(A: InvRow[], B: InvRow[], p: Params): { pairs: Pair[]; onlyA: InvRow[]; onlyB: InvRow[] } {
  const usedA = new Set<InvRow>(), usedB = new Set<InvRow>(); const pairs: { a: InvRow; b: InvRow; by: MatchBy }[] = [];
  const run = (by: MatchBy, keyA: (r: InvRow) => string | null, keyB: (r: InvRow) => string | null, ok: (a: InvRow, b: InvRow) => boolean = () => true) => {
    const idx = new Map<string, InvRow[]>();
    for (const b of B) { if (usedB.has(b)) continue; const k = keyB(b); if (k) (idx.get(k) ?? idx.set(k, []).get(k)!).push(b); }
    for (const a of A) {
      if (usedA.has(a)) continue; const k = keyA(a); if (!k) continue;
      const list = (idx.get(k) ?? []).filter((b) => !usedB.has(b) && ok(a, b)); if (!list.length) continue;
      list.sort((x, y) => Math.abs(tot(x) - tot(a)) - Math.abs(tot(y) - tot(a)) || (dateGap(a, x) - dateGap(a, y)));
      const b = list[0]; usedA.add(a); usedB.add(b); pairs.push({ a, b, by });
    }
  };
  const dateGap = (a: InvRow, b: InvRow) => (a.date && b.date ? Math.abs(diffDaysJalali(a.date, b.date)) : 9999);
  run('TAXID', (r) => r.taxId, (r) => r.taxId);
  run('NO_CP', (r) => (r.invoiceNo && r.cpId ? `${noKey(r.invoiceNo)}|${cpKey(r.cpId)}` : null), (r) => (r.invoiceNo && r.cpId ? `${noKey(r.invoiceNo)}|${cpKey(r.cpId)}` : null));
  // شماره صورتحساب مشابه (فقط عددی) + همان طرف حساب
  run('NO_CP', (r) => (numCore(r.invoiceNo) && r.cpId ? `${numCore(r.invoiceNo)}|${cpKey(r.cpId)}` : null), (r) => (numCore(r.invoiceNo) && r.cpId ? `${numCore(r.invoiceNo)}|${cpKey(r.cpId)}` : null));
  // فقط شماره: وقتی مبلغ هم نزدیک است یا شناسه‌ی یکی از طرفین خالی است
  run('NO_ONLY', (r) => (numCore(r.invoiceNo).length >= 2 ? numCore(r.invoiceNo) : null), (r) => (numCore(r.invoiceNo).length >= 2 ? numCore(r.invoiceNo) : null),
    (a, b) => Math.abs(tot(a) - tot(b)) <= Math.max(p.toleranceRial, Math.abs(tot(a)) * 0.01) || !a.cpId || !b.cpId);
  // طرف حساب + مبلغ + تاریخ نزدیک
  run('CP_AMOUNT_DATE', (r) => (r.cpId ? `${cpKey(r.cpId)}|${tot(r)}` : null), (r) => (r.cpId ? `${cpKey(r.cpId)}|${tot(r)}` : null), (a, b) => dateGap(a, b) <= p.dateDays);
  // بدون شناسه: نام + مبلغ + تاریخ
  run('CP_AMOUNT_DATE', (r) => (!r.cpId && nameKey(r.cpName) ? `${nameKey(r.cpName)}|${tot(r)}` : null), (r) => (!r.cpId && nameKey(r.cpName) ? `${nameKey(r.cpName)}|${tot(r)}` : null), (a, b) => dateGap(a, b) <= p.dateDays);
  const out: Pair[] = pairs.map(({ a, b, by }) => comparePair(a, b, by, p));
  return { pairs: out, onlyA: A.filter((r) => !usedA.has(r)), onlyB: B.filter((r) => !usedB.has(r)) };
}

function comparePair(a: InvRow, b: InvRow, by: MatchBy, p: Params): Pair {
  const flags: Flag[] = []; const tol = p.toleranceRial;
  const dn = a.net !== null && b.net !== null ? a.net - b.net : null;
  const dv = a.vat !== null && b.vat !== null ? a.vat - b.vat : null;
  const dt = a.total !== null && b.total !== null ? a.total - b.total : (a.net !== null && b.net !== null ? a.net - b.net : null);
  if (dt !== null && Math.abs(dt) > tol) flags.push('AMOUNT');
  else if (dn !== null && Math.abs(dn) > tol) flags.push('AMOUNT');
  if (dv !== null && Math.abs(dv) > tol) flags.push('VAT');
  const pa = inPeriod(a.date, p), pb = inPeriod(b.date, p);
  if (pa !== pb) flags.push('PERIOD');
  const dd = a.date && b.date ? diffDaysJalali(a.date, b.date) : null;
  if (dd !== null && Math.abs(dd) > p.dateDays && pa === pb) flags.push('DATE');
  if (a.cpId && b.cpId && cpKey(a.cpId) !== cpKey(b.cpId)) flags.push('CP');
  const m = isMoodian(a.dataset) ? a : isMoodian(b.dataset) ? b : null;
  if (m?.kind === 'CANCELLED') flags.push('CANCELLED');
  if (m?.kind === 'REJECTED') flags.push('REJECTED');
  if (m?.kind === 'PENDING') flags.push('PENDING');
  if (by === 'NO_ONLY' && !flags.includes('CP')) flags.push('WEAK');
  return { a, b, by, flags, diffNet: dn, diffVat: dv, diffTotal: dt, dateDiff: dd };
}

function side(kind: 'SALES' | 'PURCHASES', A0: InvRow[], B0: InvRow[], p: Params): SideResult {
  const dA = splitDuplicates(A0), dB = splitDuplicates(B0);
  // ابطال/رد/در انتظار مودیان: اگر در حسابداری نیست، «خارج از مغایرت» حساب می‌شود
  const A = dA.keep, B = dB.keep;
  const m = matchSide(A, B, p);
  const excluded: InvRow[] = []; const onlyA: InvRow[] = [];
  for (const r of m.onlyA) (['CANCELLED', 'REJECTED'].includes(r.kind) ? excluded : onlyA).push(r);
  const pairs = m.pairs;
  const matched = pairs.filter((x) => x.flags.length === 0), diff = pairs.filter((x) => x.flags.length > 0);
  // جمع‌ها: صورتحساب‌های معتبر (غیر ابطال/رد)
  const valid = (r: InvRow) => r.kind !== 'CANCELLED' && r.kind !== 'REJECTED';
  const totalsA = zero(), totalsB = zero(); A.filter(valid).forEach((r) => addT(totalsA, r)); B.forEach((r) => addT(totalsB, r));
  const outOfPeriod = [...A, ...B].filter((r) => !inPeriod(r.date, p));
  // به تفکیک طرف حساب
  const cp = new Map<string, CpDiff>();
  const touch = (r: InvRow, isA: boolean) => {
    const k = r.cpId ? `id:${cpKey(r.cpId)}` : r.cpName ? `nm:${nameKey(r.cpName)}` : 'none';
    const e = cp.get(k) ?? cp.set(k, { key: k, cpId: r.cpId, name: r.cpName, a: 0, b: 0, diff: 0, countA: 0, countB: 0 }).get(k)!;
    if (!e.name && r.cpName) e.name = r.cpName;
    if (isA) { e.a += tot(r); e.countA++; } else { e.b += tot(r); e.countB++; }
  };
  A.filter(valid).forEach((r) => touch(r, true)); B.forEach((r) => touch(r, false));
  const byCp = [...cp.values()].map((e) => ({ ...e, diff: e.a - e.b })).filter((e) => Math.abs(e.diff) > p.toleranceRial).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
  const [m1] = quarterMonths(p.quarter); const byMonth: MonthRow[] = [0, 1, 2].map((i) => ({ month: m1 + i, a: zero(), b: zero() }));
  const put = (r: InvRow, key: 'a' | 'b') => { const d = monthOf(r.date); if (!d || d.y !== p.year) return; const row = byMonth.find((x) => x.month === d.m); if (row) addT(row[key], r); };
  A.filter(valid).forEach((r) => put(r, 'a')); B.forEach((r) => put(r, 'b'));
  return { side: kind, matched, diff, onlyA, onlyB: m.onlyB, excluded, duplicates: [...dA.dups, ...dB.dups], outOfPeriod, totalsA, totalsB, byCp, byMonth };
}

/** مغایرت‌گیری کامل فروش و خرید. A = سامانه مودیان، B = نرم‌افزار حسابداری (خرید = «خرید» + «هزینه‌ها»). */
export function reconcile(rows: InvRow[], p: Params): ReconResult {
  const by = (d: Dataset) => rows.filter((r) => r.dataset === d);
  const sales = side('SALES', by('MOODIAN_SALES'), by('ACC_SALES'), p);
  const purchases = side('PURCHASES', by('MOODIAN_PURCHASES'), [...by('ACC_PURCHASES'), ...by('ACC_EXPENSES')], p);
  const sumVat = (l: InvRow[]) => l.reduce((s, r) => s + (r.vat ?? 0), 0);
  const notes: string[] = [];
  const has = (d: Dataset) => by(d).length > 0;
  if (!has('MOODIAN_SALES') || !has('ACC_SALES')) notes.push('گزارش فروش یکی از دو طرف بارگذاری نشده است؛ نتیجه‌ی بخش فروش کامل نیست.');
  if (!has('MOODIAN_PURCHASES') || (!has('ACC_PURCHASES') && !has('ACC_EXPENSES'))) notes.push('گزارش خرید/هزینه‌ی یکی از دو طرف بارگذاری نشده است؛ نتیجه‌ی بخش خرید کامل نیست.');
  notes.push('اعتبار مالیات خرید فقط برای صورتحساب‌هایی است که در سامانه مودیان ثبت و معتبر باشند و مشمول کسر باشند؛ شرایط قانونی هر مورد را طبق آخرین مقررات کنترل کنید.');
  const vat: VatSummary = {
    salesVatA: sales.totalsA.vat, salesVatB: sales.totalsB.vat, purchVatA: purchases.totalsA.vat, purchVatB: purchases.totalsB.vat,
    payableA: sales.totalsA.vat - purchases.totalsA.vat, payableB: sales.totalsB.vat - purchases.totalsB.vat, payableDiff: 0,
    purchVatOnlyB: sumVat(purchases.onlyB), purchVatOnlyA: sumVat(purchases.onlyA), salesVatOnlyA: sumVat(sales.onlyA), salesVatOnlyB: sumVat(sales.onlyB),
  };
  vat.payableDiff = vat.payableA - vat.payableB;
  return { params: p, sales, purchases, vat, notes };
}

export const sideCounts = (s: SideResult) => ({ matched: s.matched.length, diff: s.diff.length, onlyA: s.onlyA.length, onlyB: s.onlyB.length, excluded: s.excluded.length, duplicates: s.duplicates.length, outOfPeriod: s.outOfPeriod.length });
