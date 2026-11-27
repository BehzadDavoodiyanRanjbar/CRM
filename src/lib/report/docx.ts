import { AlignmentType, BorderStyle, Document, Footer, Header, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } from 'docx';
import { toFaDigits } from '../text';
import type { ReportData, ReportItem } from './types';

/** فونتی که روی هر رایانه‌ی ویندوز هست و حروف فارسی را درست نشان می‌دهد. */
const FONT = 'Tahoma';
const NAVY = '1F4E8C'; const HEAD = 'DCE6F2'; const SOFT = 'F3F6FA'; const WARN = 'FFF4CE';
const fa = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : toFaDigits(String(v)));
const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : toFaDigits(Math.round(n).toLocaleString('en-US')));
const pct = (x: number) => toFaDigits(Math.round(x * 100)) + '٪';

const run = (text: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) =>
  new TextRun({ text, font: FONT, rightToLeft: true, bold: o.bold, size: o.size ?? 21, color: o.color, italics: o.italics });
const p = (text: string, o: { bold?: boolean; size?: number; color?: string; center?: boolean; before?: number; after?: number; shade?: string; keepNext?: boolean } = {}) =>
  new Paragraph({ bidirectional: true, alignment: o.center ? AlignmentType.CENTER : undefined, keepNext: o.keepNext, spacing: { before: o.before ?? 0, after: o.after ?? 100, line: 340 },
    shading: o.shade ? { type: ShadingType.CLEAR, fill: o.shade } : undefined, children: [run(text, o)] });
const h1 = (t: string) => new Paragraph({ bidirectional: true, keepNext: true, spacing: { before: 320, after: 140 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 2 } }, children: [run(t, { bold: true, size: 28, color: NAVY })] });
const h2 = (t: string) => new Paragraph({ bidirectional: true, keepNext: true, spacing: { before: 220, after: 100 }, children: [run(t, { bold: true, size: 23, color: '333333' })] });
const body = (text: string) => text.split('\n').filter((l) => l.trim()).map((l) => p(l, { after: 120 }));

const line = { style: BorderStyle.SINGLE, size: 4, color: 'B8C2CF' };
const borders = { top: line, bottom: line, left: line, right: line };
const cell = (text: string, w: number, o: { head?: boolean; span?: number; shade?: string; bold?: boolean; center?: boolean } = {}) => new TableCell({
  width: { size: w, type: WidthType.DXA }, columnSpan: o.span, borders, verticalAlign: VerticalAlign.CENTER, margins: { top: 50, bottom: 50, left: 70, right: 70 },
  shading: o.head ? { type: ShadingType.CLEAR, fill: HEAD } : o.shade ? { type: ShadingType.CLEAR, fill: o.shade } : undefined,
  children: text.split('\n').map((l) => new Paragraph({ bidirectional: true, alignment: o.center ? AlignmentType.CENTER : undefined, spacing: { after: 0, line: 300 }, children: [run(l, { size: 18, bold: o.head || o.bold })] })),
});
const total = (w: number[]) => w.reduce((a, b) => a + b, 0);
function table(head: string[], rows: (string | { text: string; span: number; shade?: string })[][], w: number[]) {
  return new Table({
    visuallyRightToLeft: true, width: { size: total(w), type: WidthType.DXA }, columnWidths: w,
    rows: [new TableRow({ tableHeader: true, cantSplit: true, children: head.map((t, i) => cell(t, w[i], { head: true, center: true })) }),
      ...rows.map((r) => {
        let col = 0;
        return new TableRow({ cantSplit: true, children: r.map((c) => {
          const span = typeof c === 'string' ? 1 : c.span; const width = w.slice(col, col + span).reduce((a, b) => a + b, 0); col += span;
          return typeof c === 'string' ? cell(c, width) : cell(c.text, width, { span, shade: c.shade ?? SOFT });
        }) });
      })],
  });
}
const kv = (rows: [string, string][]) => {
  const w = [2200, 2700, 2200, 2700];
  const out: TableRow[] = [];
  for (let i = 0; i < rows.length; i += 2) {
    const a = rows[i]; const b = rows[i + 1];
    out.push(new TableRow({ children: [cell(a[0], w[0], { head: true }), cell(a[1], w[1]), cell(b?.[0] ?? '', w[2], { head: !!b }), cell(b?.[1] ?? '', w[3])] }));
  }
  return new Table({ visuallyRightToLeft: true, width: { size: total(w), type: WidthType.DXA }, columnWidths: w, rows: out });
};

function itemRows(items: ReportItem[], internal: boolean, w: number[]) {
  const rows: (string | { text: string; span: number; shade?: string })[][] = [];
  items.forEach((i, n) => {
    rows.push([fa(n + 1), fa(i.code), i.title + (i.legalRef ? `\n(${fa(i.legalRef)})` : ''), i.statusLabel.replace(/^\S+\s/, ''), fa(i.doneDate), i.docsLabel ?? '—', i.mismatch === 'NONE' ? '—' : i.mismatchLabel]);
    if (internal) {
      const extra = [i.assignee ? `مسئول: ${i.assignee}` : '', i.qcLabel ? `تأیید: ${i.qcLabel.replace(/^\S+\s/, '')}` : '', i.riskLabel ? `سطح ریسک: ${i.riskLabel}` : '', i.notes ? `نظر رسیدگی‌کننده: ${i.notes}` : ''].filter(Boolean);
      if (extra.length) rows.push([{ text: extra.join('   |   '), span: w.length }]);
    }
  });
  return rows;
}

const fr = (text: string) => new TextRun({ text, font: FONT, size: 16, color: '666666', rightToLeft: true });

export async function buildReportDocx(d: ReportData): Promise<Buffer> {
  const internal = d.variant === 'INTERNAL';
  const title = internal ? 'گزارش رسیدگی (نسخه‌ی داخلی)' : 'گزارش رسیدگی';
  const kids: (Paragraph | Table)[] = [];
  kids.push(p(d.firm, { bold: true, size: 26, color: NAVY, center: true, after: 40 }));
  kids.push(p(title, { bold: true, size: 36, center: true, after: 60 }));
  kids.push(p(fa(d.projectTitle), { size: 24, center: true, after: 200 }));
  if (internal) kids.push(p('این نسخه فقط برای استفاده‌ی داخلی موسسه است و شامل نظر رسیدگی‌کنندگان و خلاصه‌ی جلسات می‌شود؛ آن را به مشتری تحویل ندهید.', { size: 18, color: '9C2A00', shade: WARN, after: 160 }));
  kids.push(kv([
    ['صاحب‌کار', d.customerName], ['شناسه‌ی ملی', fa(d.customerNationalId)], ['نوع پرونده', d.dossierType], ['عنوان پرونده', d.dossierTitle],
    ['سال مالی', fa(d.year)], ['تاریخ شروع', fa(d.startDate)], ['تیم رسیدگی', d.team ?? '—'], ['تاریخ تهیه‌ی گزارش', fa(d.today)],
  ]));

  // ۱. خلاصه
  const s = d.summary;
  kids.push(h1('۱. خلاصه‌ی مدیریتی'));
  kids.push(kv([
    ['تعداد موارد قابل رسیدگی', fa(s.total)], ['انجام‌شده', `${fa(s.done)} (${pct(s.physicalPct)})`],
    ['پیشرفت وزنی', pct(s.weightedPct)], ['انجام‌شده و تأییدشده', pct(s.approvedPct)],
    ['موارد مغایرت‌دار', fa(d.findings.length)], ['مبلغ مرتبط با مغایرت‌ها (ریال)', num(d.findingsAmountRial)],
  ]));
  if (s.counts.length) {
    kids.push(h2('وضعیت موارد'));
    kids.push(table(['وضعیت', 'تعداد'], s.counts.map((c) => [c.label, fa(c.count)]), [6000, 3800]));
  }
  if (s.groups.length) {
    kids.push(h2('پیشرفت به تفکیک گروه'));
    kids.push(table(['گروه', 'کل', 'انجام‌شده', 'پیشرفت'], s.groups.map((g) => [g.group, fa(g.total), fa(g.done), pct(g.pct)]), [4400, 1600, 1800, 2000]));
  }
  if (internal && (s.waitingSupervisor || s.waitingManager)) kids.push(p(`در انتظار تأیید: ${fa(s.waitingSupervisor)} مورد نزد سرپرست، ${fa(s.waitingManager)} مورد نزد مدیر.`, { before: 100 }));

  // ۲. نتایج
  kids.push(h1('۲. نتایج رسیدگی (چک‌لیست)'));
  const w = [650, 750, 3500, 1400, 1200, 1000, 1300];
  if (!d.sections.length) kids.push(p('چک‌لیستی برای این پروژه منتشر نشده است.'));
  for (const sec of d.sections) {
    kids.push(h2(sec.title));
    kids.push(table(['ردیف', 'کد', 'شرح', 'وضعیت', 'تاریخ انجام', 'مستندات', 'مغایرت'], itemRows(sec.items, internal, w), w));
  }

  // ۳. مغایرت‌ها
  kids.push(h1('۳. مغایرت‌ها و اقدام اصلاحی'));
  if (!d.findings.length) kids.push(p('مغایرتی ثبت نشده است.'));
  else {
    const fw = [800, 3000, 1100, 1500, 2300, 1100];
    kids.push(table(['کد', 'شرح', 'شدت', 'مبلغ (ریال)', 'اقدام اصلاحی', 'وضعیت'], d.findings.map((f) => [fa(f.code), f.title, f.mismatchLabel, num(f.amountRial), f.correctiveAction ?? 'ثبت نشده', f.statusLabel.replace(/^\S+\s/, '')]), fw));
    kids.push(p(`مجموع مبلغ مرتبط: ${num(d.findingsAmountRial)} ریال`, { bold: true, before: 100 }));
  }

  // ۴. صورت‌های مالی
  kids.push(h1('۴. تراز و صورت‌های مالی'));
  if (!d.statements.length) kids.push(p('صورت مالی یا ترازی برای این پروژه بارگذاری نشده است.'));
  else {
    const sw = [1500, 1100, 1300, 700, 1500, 1500, 900, 1300];
    kids.push(table(['نوع', 'پایان دوره', 'نرم‌افزار', 'ردیف', 'جمع بدهکار', 'جمع بستانکار', 'تراز', 'ایرادها (باز/بسته‌شده)'],
      d.statements.map((x) => [x.kindLabel + (x.periodLabel ? `\n${fa(x.periodLabel)}` : ''), fa(x.periodEnd), x.software ?? '—', fa(x.rowCount), num(x.totalDebit), num(x.totalCredit),
        x.balanced === null ? '—' : x.balanced ? 'متوازن' : 'نامتوازن', `${fa(x.openRemarks)} / ${fa(x.resolvedRemarks)}`]), sw));
    if (internal) for (const x of d.statements) if (x.remarks.length) {
      kids.push(h2(`ایرادهای ثبت‌شده — ${x.kindLabel} ${fa(x.periodEnd)}`));
      kids.push(table(['وضعیت', 'ایراد', 'ثبت‌کننده', 'تاریخ'], x.remarks.map((r) => [r.open ? 'باز' : 'رفع‌شده', r.text, r.author, fa(r.date)]), [1100, 5400, 1900, 1400]));
    }
  }

  // ۵. جلسات و ریسک (داخلی)
  let sec = 5;
  if (internal) {
    kids.push(h1(`${fa(sec++)}. خلاصه‌ی جلسات پرونده`));
    if (!d.meetings.length) kids.push(p('جلسه‌ای ثبت نشده است.'));
    for (const m of d.meetings) {
      kids.push(h2(`${fa(m.date)} — ${m.title}`));
      if (m.attendees) kids.push(p(`حاضران: ${m.attendees}`, { size: 19, color: '555555', after: 60 }));
      kids.push(...body(m.summary));
      if (m.decisions) kids.push(p(`تصمیم‌ها: ${m.decisions}`, { bold: true, shade: SOFT }));
      kids.push(p(`ثبت‌کننده: ${m.author}`, { size: 17, color: '777777' }));
    }
    if (d.topRisks.length) {
      kids.push(h1(`${fa(sec++)}. مهم‌ترین ریسک‌ها`));
      kids.push(table(['شرح', 'سطح', 'امتیاز'], d.topRisks.map((r) => [r.title, r.level, fa(r.score)]), [6200, 1800, 1800]));
    }
  }

  // نتیجه‌گیری و امضا
  kids.push(h1(`${fa(sec)}. نتیجه‌گیری`));
  if (d.conclusion.isDraft) kids.push(p('توجه: این متن پیش‌نویس خودکار از روی یافته‌های ثبت‌شده است. پیش از تحویل، آن را بازبینی و در سامانه (صفحه‌ی پروژه، بخش «گزارش رسیدگی») ذخیره کنید.', { size: 18, color: '9C2A00', shade: WARN }));
  kids.push(...body(d.conclusion.text));
  kids.push(p('', { after: 300 }));
  const sig = internal ? ['تهیه‌کننده', 'سرپرست', 'مدیر موسسه'] : ['تهیه‌کننده', 'مدیر موسسه'];
  const sw2 = Math.floor(9800 / sig.length);
  kids.push(new Table({ visuallyRightToLeft: true, width: { size: sw2 * sig.length, type: WidthType.DXA }, columnWidths: sig.map(() => sw2),
    rows: [new TableRow({ children: sig.map((t) => cell(`${t}\n\n\n${t === 'تهیه‌کننده' ? d.preparedBy : ''}\nنام، تاریخ و امضا`, sw2, { center: true })) })] }));

  const doc = new Document({
    creator: d.firm, title: `${title} — ${d.projectTitle}`,
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1100, left: 1000, right: 1000 } } },
      headers: { default: new Header({ children: [new Paragraph({ bidirectional: true, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'B8C2CF', space: 2 } }, children: [run(`${d.firm} — ${title} — ${d.customerName}`, { size: 16, color: '666666' })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: true, children: [fr('صفحه '), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '666666', rightToLeft: true }), fr(' از '), new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: '666666', rightToLeft: true })] })] }) },
      children: kids,
    }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
