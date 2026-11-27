/** خروجی اکسل تراز مالیاتی — با فرمول‌های زنده (کاربر می‌تواند عددها را در اکسل تغییر دهد) + قالب دستی خالی. */
import ExcelJS from 'exceljs';
import { ACC_TYPE_LABELS, type TaxResult } from './engine';

const FILL = (c: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } });
const NUM = '#,##0;[Red]-#,##0';
const head = (ws: ExcelJS.Worksheet) => { const r = ws.getRow(1); r.height = 24; r.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = FILL('FF1F4E79'); c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }); };
const rtl = (ws: ExcelJS.Worksheet) => { ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }]; };

export interface TaxInfo { title: string; customer: string; projectName: string; year: number }

export async function buildTaxWorkbook(info: TaxInfo | null, r: TaxResult | null): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(); wb.creator = 'معین تراز خوزستان'; wb.created = new Date();
  const sum = wb.addWorksheet('تراز مالیاتی'); rtl(sum);
  sum.columns = [{ header: 'ردیف', width: 7 }, { header: 'شرح', width: 56 }, { header: 'مبلغ (ریال)', width: 24 }, { header: 'توضیح', width: 60 }];
  head(sum);
  const adj = wb.addWorksheet('تعدیلات'); rtl(adj);
  adj.columns = [{ header: 'شرح تعدیل', width: 34 }, { header: 'حساب', width: 34 }, { header: 'نوع', width: 10 }, { header: 'مبنا (ریال)', width: 20 }, { header: 'درصد اعمال', width: 11 }, { header: 'مبلغ (ریال)', width: 20 }, { header: 'اعمال شود؟', width: 12 }, { header: 'مرجع / یادداشت', width: 52 }];
  head(adj);
  const rows = r ? r.adjustments : [];
  const blank = r ? 5 : 12;
  rows.forEach((a) => adj.addRow([a.label, a.manual ? '' : `${a.code ? a.code + ' - ' : ''}${a.name}`, a.dir === 'ADD' ? 'افزایش' : 'کاهش', a.base, a.pct, null, a.enabled ? 'بله' : 'خیر', a.ref || a.hint]));
  for (let i = 0; i < blank; i++) adj.addRow(['', '', '', 0, 100, null, 'بله', '']);
  adj.eachRow((row, n) => { if (n === 1) return;
    const a = rows[n - 2]; row.getCell(6).value = { formula: `ROUND(D${n}*E${n}/100,0)`, result: a ? a.amount : 0 };
    row.getCell(4).numFmt = NUM; row.getCell(6).numFmt = NUM; row.getCell(4).fill = FILL('FFFFF2CC'); row.getCell(5).fill = FILL('FFFFF2CC'); row.getCell(7).fill = FILL('FFFFF2CC'); row.getCell(3).fill = FILL('FFFFF2CC');
    row.eachCell((c) => { c.alignment = { vertical: 'top', wrapText: true, horizontal: Number(c.col) >= 4 && Number(c.col) <= 6 ? 'left' : 'right' }; }); });
  for (let n = 2; n <= adj.rowCount; n++) {
    adj.getCell(`C${n}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"افزایش,کاهش"'] };
    adj.getCell(`G${n}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"بله,خیر"'] };
  }
  const SA = `'تعدیلات'!`;
  const items: [string, string, number | { formula: string; result: number }, string, boolean?][] = [
    ['سود (زیان) قبل از مالیات طبق تراز آزمایشی', r ? '' : '', r ? r.profit : 0, r ? 'درآمدها − هزینه‌ها (طبق طبقه‌بندی حساب‌ها)' : 'سود (زیان) حسابداری را وارد کنید', true],
    ['(+) تعدیلات افزایشی (هزینه‌های غیرقابل قبول و …)', '', { formula: `SUMIFS(${SA}F:F,${SA}C:C,"افزایش",${SA}G:G,"بله")`, result: r ? r.addTotal : 0 }, 'از برگه‌ی «تعدیلات» محاسبه می‌شود'],
    ['(−) تعدیلات کاهشی (درآمد معاف و …)', '', { formula: `SUMIFS(${SA}F:F,${SA}C:C,"کاهش",${SA}G:G,"بله")`, result: r ? r.subTotal - r.taxDepreciation : 0 }, 'از برگه‌ی «تعدیلات» محاسبه می‌شود'],
    ['(−) استهلاک مالیاتی قابل قبول', '', r ? r.taxDepreciation : 0, 'طبق جدول استهلاک مالیاتی (ماده ۱۴۹ و جدول‌های آن)؛ ورودی', true],
    ['سود (زیان) قبل از کسر زیان سنواتی', '', { formula: 'C2+C3-C4-C5', result: r ? r.beforeLoss : 0 }, '= ردیف ۱ + ۲ − ۳ − ۴'],
    ['زیان سنواتی قابل انتقال (ورودی)', '', r ? r.params.lossCarried : 0, 'زیان قطعی‌شده‌ی سال‌های قبل که هنوز قابل استفاده است', true],
    ['زیان سنواتی استفاده‌شده', '', { formula: 'IF(C6>0,MIN(C7,C6),0)', result: r ? r.lossUsed : 0 }, 'حداکثر تا سقف سود همین سال'],
    ['درآمد مشمول مالیات', '', { formula: 'MAX(0,C6-C8)', result: r ? r.taxable : 0 }, ''],
    ['نرخ مالیات', '', r ? r.params.rateBp / 10000 : 0.25, 'نرخ سال مربوط را از مقررات کنترل کنید؛ ورودی', true],
    ['مالیات متعلقه', '', { formula: 'ROUND(C9*C10,0)', result: r ? r.tax : 0 }, '= درآمد مشمول × نرخ'],
    ['(−) پرداخت‌های علی‌الحساب و مالیات‌های کسرشده (ورودی)', '', r ? r.params.withheld : 0, 'طبق گواهی‌های کسر مالیات و رسیدهای پرداخت', true],
    ['مالیات قابل پرداخت (منفی = مازاد پرداختی)', '', { formula: 'C11-C12', result: r ? r.payable : 0 }, '= مالیات متعلقه − کسورات'],
    ['زیان سال جاری قابل انتقال به سال‌های بعد', '', { formula: 'IF(C6<0,-C6,0)', result: r ? r.yearLoss : 0 }, 'فقط اگر نتیجه‌ی ردیف ۵ منفی باشد'],
  ];
  items.forEach(([label, , val, note, input], i) => {
    const row = sum.addRow([i + 1, label, val, note]); const c = row.getCell(3); c.numFmt = i === 8 ? '0.00%' : NUM; c.alignment = { horizontal: 'left' };
    if (input) c.fill = FILL('FFFFF2CC');
    if ([4, 7, 11, 12].includes(i)) row.font = { bold: true };
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' }; row.getCell(4).alignment = { wrapText: true, vertical: 'top' };
  });
  sum.addRow([]);
  sum.addRow(['', info ? `${info.customer} — ${info.projectName} — ${info.title}` : 'قالب دستی تراز مالیاتی', '', '']).font = { bold: true };
  sum.addRow(['', 'خانه‌های زرد ورودی‌اند؛ خانه‌های دیگر با فرمول محاسبه می‌شوند. نرخ و ضوابط تعدیلات را با آخرین مقررات کنترل کنید.', '', '']).getCell(2).alignment = { wrapText: true };
  if (r) {
    const cls = wb.addWorksheet('طبقه‌بندی حساب‌ها'); rtl(cls);
    cls.columns = [{ header: 'کد', width: 12 }, { header: 'نام حساب', width: 40 }, { header: 'بدهکار', width: 20 }, { header: 'بستانکار', width: 20 }, { header: 'نوع حساب', width: 24 }, { header: 'تغییر دستی؟', width: 12 }];
    head(cls);
    r.lines.forEach((l) => { const row = cls.addRow([l.code ?? '', l.name, l.debit ?? 0, l.credit ?? 0, ACC_TYPE_LABELS[l.type], l.type !== l.auto ? 'بله' : '']); row.getCell(3).numFmt = NUM; row.getCell(4).numFmt = NUM; });
    const w = wb.addWorksheet('هشدارها'); rtl(w); w.columns = [{ header: 'هشدار', width: 120 }]; head(w);
    (r.warnings.length ? r.warnings : ['هشداری وجود ندارد.']).forEach((x) => w.addRow([x]));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const buildTaxTemplate = () => buildTaxWorkbook(null, null);
