import ExcelJS from 'exceljs';
import { toFaDigits } from '../text';
import { FLAG_LABELS, MATCH_LABELS, QUARTER_LABELS_FA, type Pair, type ReconResult, type SideResult } from './engine';
import { DATASET_LABELS, type InvRow } from './types';

const NUM = '#,##0;[Red]-#,##0';
const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E8C' } };

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: (string | number | null)[][], widths?: number[], numCols: number[] = []) {
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  ws.addRow(headers);
  const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = HEAD_FILL; h.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; h.height = 28;
  for (const r of rows) ws.addRow(r);
  headers.forEach((_, i) => { const col = ws.getColumn(i + 1); col.width = widths?.[i] ?? 16; if (numCols.includes(i)) col.numFmt = NUM; });
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return ws;
}

const flagsText = (p: Pair) => p.flags.map((f) => FLAG_LABELS[f]).join('؛ ');
const kindFa: Record<string, string> = { NORMAL: 'عادی', CORRECTION: 'اصلاحی', RETURN: 'برگشتی', CANCELLED: 'ابطال‌شده', REJECTED: 'رد شده', PENDING: 'در انتظار' };

function pairRows(list: Pair[]) {
  return list.map((p) => [p.a.invoiceNo, p.b.invoiceNo, p.a.date, p.b.date, p.a.cpId ?? p.b.cpId, p.a.cpName ?? p.b.cpName,
    p.a.net, p.b.net, p.a.vat, p.b.vat, p.a.total, p.b.total, p.diffTotal, p.diffVat, flagsText(p), MATCH_LABELS[p.by], p.a.rowNo, p.b.rowNo]);
}
const PAIR_HEAD = ['شماره (مودیان)', 'شماره (حسابداری)', 'تاریخ (مودیان)', 'تاریخ (حسابداری)', 'شناسه طرف حساب', 'نام طرف حساب', 'مبلغ قبل از مالیات (مودیان)', 'مبلغ قبل از مالیات (حسابداری)', 'مالیات (مودیان)', 'مالیات (حسابداری)', 'جمع (مودیان)', 'جمع (حسابداری)', 'اختلاف جمع', 'اختلاف مالیات', 'نوع مغایرت', 'روش تطابق', 'ردیف در فایل مودیان', 'ردیف در فایل حسابداری'];
const PAIR_W = [14, 14, 12, 12, 16, 26, 16, 16, 15, 15, 16, 16, 15, 15, 40, 30, 10, 10];
const PAIR_NUM = [6, 7, 8, 9, 10, 11, 12, 13];
const singleRows = (list: InvRow[]) => list.map((r) => [DATASET_LABELS[r.dataset], r.invoiceNo, r.taxId, r.date, r.cpId, r.cpName, r.net, r.vat, r.total, kindFa[r.kind] ?? r.kind, r.status, r.note, r.rowNo]);
const SINGLE_HEAD = ['منبع', 'شماره صورتحساب', 'شماره منحصربه‌فرد مالیاتی', 'تاریخ', 'شناسه طرف حساب', 'نام طرف حساب', 'مبلغ قبل از مالیات', 'مالیات', 'جمع', 'نوع', 'وضعیت', 'شرح', 'ردیف در فایل'];
const SINGLE_W = [26, 14, 26, 12, 16, 28, 16, 14, 16, 12, 14, 30, 10];
const SINGLE_NUM = [6, 7, 8];

function sideSheets(wb: ExcelJS.Workbook, label: string, s: SideResult, bName: string) {
  sheet(wb, `${label} - مغایرت‌ها`, PAIR_HEAD, pairRows(s.diff), PAIR_W, PAIR_NUM);
  sheet(wb, `${label} - فقط مودیان`, SINGLE_HEAD, singleRows(s.onlyA), SINGLE_W, SINGLE_NUM);
  sheet(wb, `${label} - فقط ${bName}`, SINGLE_HEAD, singleRows(s.onlyB), SINGLE_W, SINGLE_NUM);
  sheet(wb, `${label} - مطابق`, PAIR_HEAD, pairRows(s.matched), PAIR_W, PAIR_NUM);
  const other: (string | number | null)[][] = [
    ...s.excluded.map((r) => ['ابطال/رد در مودیان و ثبت‌نشده در حسابداری (مغایرت نیست)', ...singleRows([r])[0]]),
    ...s.duplicates.map((r) => ['ردیف تکراری', ...singleRows([r])[0]]),
    ...s.outOfPeriod.map((r) => ['تاریخ خارج از فصل انتخابی', ...singleRows([r])[0]]),
  ];
  sheet(wb, `${label} - سایر`, ['دسته', ...SINGLE_HEAD], other, [34, ...SINGLE_W], SINGLE_NUM.map((i) => i + 1));
}

export function quarterTitle(q: number, y: number) { return `${QUARTER_LABELS_FA[q]} ${toFaDigits(y)}`; }

/** گزارش اکسل مغایرت‌گیری: خلاصه + برگه‌های فروش و خرید + طرف حساب‌ها. */
export async function buildReconWorkbook(info: { title: string; customer: string; files: { dataset: keyof typeof DATASET_LABELS; fileName: string; rows: number }[] }, r: ReconResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(); wb.creator = 'معین تراز'; wb.created = new Date();
  const ws = wb.addWorksheet('خلاصه', { views: [{ rightToLeft: true }] });
  ws.columns = [{ width: 44 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }];
  const put = (vals: (string | number | null)[], o: { bold?: boolean; fill?: string; num?: boolean } = {}) => {
    const row = ws.addRow(vals); if (o.bold) row.font = { bold: true };
    if (o.fill) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill! } }; });
    if (o.num) row.eachCell((c, i) => { if (i > 1 && typeof c.value === 'number') c.numFmt = NUM; }); return row;
  };
  put([info.title], { bold: true }).font = { bold: true, size: 14 };
  put(['مشتری', info.customer]); put(['دوره', quarterTitle(r.params.quarter, r.params.year)]);
  put(['حد مجاز اختلاف مبلغ (ریال)', r.params.toleranceRial]); put(['حد مجاز اختلاف تاریخ (روز)', r.params.dateDays]);
  put(['فایل‌های بارگذاری‌شده']); info.files.forEach((f) => put([DATASET_LABELS[f.dataset], f.fileName, f.rows]));
  put([]);
  const block = (title: string, s: SideResult, bName: string) => {
    put([title], { bold: true, fill: 'FFE8EEF7' });
    put(['', 'سامانه مودیان', bName, 'اختلاف'], { bold: true });
    put(['تعداد صورتحساب', s.totalsA.count, s.totalsB.count, s.totalsA.count - s.totalsB.count], { num: true });
    put(['جمع مبلغ قبل از مالیات', s.totalsA.net, s.totalsB.net, s.totalsA.net - s.totalsB.net], { num: true });
    put(['جمع مالیات بر ارزش افزوده', s.totalsA.vat, s.totalsB.vat, s.totalsA.vat - s.totalsB.vat], { num: true });
    put(['جمع کل', s.totalsA.total, s.totalsB.total, s.totalsA.total - s.totalsB.total], { num: true });
    put(['مطابق کامل', s.matched.length]); put(['دارای مغایرت (مبلغ/مالیات/دوره/تاریخ/طرف حساب)', s.diff.length]);
    put(['فقط در سامانه مودیان', s.onlyA.length]); put([`فقط در ${bName}`, s.onlyB.length]);
    put(['ابطال/رد در مودیان (مغایرت نیست)', s.excluded.length]); put(['ردیف تکراری', s.duplicates.length]); put(['خارج از فصل', s.outOfPeriod.length]);
    put(['ماه', 'مودیان — جمع', `${bName} — جمع`, 'اختلاف'], { bold: true });
    for (const m of s.byMonth) put([`ماه ${toFaDigits(m.month)}`, m.a.total, m.b.total, m.a.total - m.b.total], { num: true });
    put([]);
  };
  block('فروش', r.sales, 'نرم‌افزار حسابداری'); block('خرید و هزینه', r.purchases, 'نرم‌افزار حسابداری (خرید + هزینه)');
  put(['خلاصه‌ی ارزش افزوده (برآورد برای کنترل اظهارنامه)'], { bold: true, fill: 'FFE8EEF7' });
  put(['', 'بر پایه‌ی مودیان', 'بر پایه‌ی حسابداری', 'اختلاف'], { bold: true });
  put(['مالیات فروش', r.vat.salesVatA, r.vat.salesVatB, r.vat.salesVatA - r.vat.salesVatB], { num: true });
  put(['مالیات خرید و هزینه', r.vat.purchVatA, r.vat.purchVatB, r.vat.purchVatA - r.vat.purchVatB], { num: true });
  put(['مالیات قابل پرداخت (فروش − خرید)؛ منفی = اعتبار', r.vat.payableA, r.vat.payableB, r.vat.payableDiff], { num: true, bold: true });
  put(['مالیات خریدِ ثبت‌شده فقط در حسابداری (در خطر عدم پذیرش)', null, r.vat.purchVatOnlyB]); put(['مالیات خریدِ ثبت‌شده فقط در مودیان (ثبت‌نشده در دفاتر)', r.vat.purchVatOnlyA]);
  put([]); put(['یادداشت‌ها'], { bold: true }); r.notes.forEach((n) => put([n]));
  sideSheets(wb, 'فروش', r.sales, 'حسابداری'); sideSheets(wb, 'خرید', r.purchases, 'حسابداری');
  const cpRows = (side: string, s: SideResult) => s.byCp.map((c) => [side, c.cpId, c.name, c.countA, c.countB, c.a, c.b, c.diff]);
  sheet(wb, 'طرف حساب‌ها', ['بخش', 'شناسه', 'نام', 'تعداد (مودیان)', 'تعداد (حسابداری)', 'جمع (مودیان)', 'جمع (حسابداری)', 'اختلاف'], [...cpRows('فروش', r.sales), ...cpRows('خرید', r.purchases)], [10, 16, 30, 12, 12, 18, 18, 18], [5, 6, 7]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** قالب استاندارد ورود گزارش (برای نرم‌افزارهایی که خروجی‌شان تشخیص داده نمی‌شود). */
export async function buildReconTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = sheet(wb, 'گزارش', ['شماره منحصربه‌فرد مالیاتی', 'شماره صورتحساب', 'تاریخ (شمسی)', 'شناسه ملی / کد ملی طرف حساب', 'نام طرف حساب', 'مبلغ قبل از مالیات', 'مالیات بر ارزش افزوده', 'جمع کل', 'وضعیت', 'موضوع', 'شرح'],
    [['A1B2C3D4E5F6G7', '101', '1405/04/10', '10100000001', 'شرکت نمونه', 1000000, 100000, 1100000, 'تأیید شده', 'اصلی', 'نمونه — این ردیف را پاک کنید']], [28, 16, 14, 22, 28, 18, 18, 18, 14, 14, 30], [5, 6, 7]);
  void ws;
  const help = wb.addWorksheet('راهنما', { views: [{ rightToLeft: true }] }); help.getColumn(1).width = 110;
  ['هر نوع گزارش (فروش مودیان، خرید مودیان، فروش حسابداری، خرید حسابداری، هزینه‌ها) را در یک فایل جدا بارگذاری کنید.',
    'فقط ستون‌های «شماره صورتحساب»، «تاریخ» و مبلغ لازم است؛ بقیه اختیاری‌اند، ولی هر چه ستون‌های شناسه (شماره منحصربه‌فرد مالیاتی و شناسه ملی طرف حساب) کامل‌تر باشد تطابق دقیق‌تر است.',
    'تاریخ شمسی (1405/04/10) یا میلادی (2026-06-26) پذیرفته می‌شود. ارقام فارسی هم مشکلی ندارد.',
    'اگر مالیات یا جمع کل خالی باشد، از دو ستون دیگر محاسبه می‌شود.',
    'برگشت از فروش/خرید را با «موضوع = برگشت از فروش» یا با مبلغ منفی بنویسید. صورتحساب ابطال‌شده را با «وضعیت/موضوع = ابطال» مشخص کنید.',
    'خروجی اکثر نرم‌افزارهای حسابداری و گزارش سامانه مودیان بدون تغییر هم خوانده می‌شود؛ این قالب برای حالتی است که ستون‌ها تشخیص داده نشد.'].forEach((t) => help.addRow([t]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
