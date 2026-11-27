import ExcelJS from 'exceljs';
import type { EvaluatedItem, ProjectDashboard } from './evaluate';
import type { ESection } from './types';
import { DOCS_LABELS, MISMATCH_LABELS, QC_LABELS, STATUS_LABELS } from '../rules/constants';
import { wpDefsOf } from './execute';
import { calcText, computedRows, regDefOf, regRowsOf, registerSummary } from './register';
import { FOUR_LEVEL_LABELS, RISK_LEVEL_LABELS } from '../rules/risk';

export interface ExportMeta {
  firm: string; customer: string; dossier: string; project: string; year: number; startDate: string; team: string | null; today: string;
  assignees: Record<string, string>; // userId → full name
}

const HEADERS = [
  'ردیف', 'بخش', 'کد', 'شرح فعالیت', 'زیر فعالیت', 'مسئول (نقش)', 'مجری', 'اولویت', 'روز برنامه', 'تاریخ برنامه‌ریزی (شمسی)', 'تاریخ انجام (شمسی)',
  'وضعیت', 'درصد پیشرفت', 'مستندات', 'مبلغ مرتبط (ریال)', 'مغایرت', 'اقدام اصلاحی', 'گروه وزنی', 'سطح کنترل', 'تأیید سرپرست', 'تأیید مدیر',
  'نتیجه کنترل کیفیت', 'روز تأخیر', 'مرجع قانونی', 'توضیحات', 'امتیاز ریسک', 'سطح ریسک', 'منتشر شده', 'کاربرگ (پاسخ، مدرک، نمونه، نتیجه…)',
] as const;

/** Excel export of a project checklist: values only (no formulas), RTL sheet, Jalali dates, final status computed by the app. */
export async function buildChecklistWorkbook(meta: ExportMeta, sections: ESection[], items: EvaluatedItem[], dash: ProjectDashboard): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.firm;
  const ws = wb.addWorksheet('چک‌لیست', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 4, xSplit: 0 }] });

  ws.addRow([`چک‌لیست پروژه ${meta.project} — ${meta.customer} — ${meta.dossier} — سال ${meta.year}`]);
  ws.addRow([`موسسه: ${meta.firm}`, `تیم: ${meta.team ?? '—'}`, `تاریخ شروع: ${meta.startDate}`, `تاریخ گزارش: ${meta.today}`]);
  ws.addRow(['مراجع قانونی باید با آخرین مقررات تطبیق داده شود']);
  const head = ws.addRow([...HEADERS]);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
  head.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  const secTitle = new Map(sections.map((s) => [s.id, s.title]));
  const order = new Map(sections.map((s) => [s.id, s.sortOrder]));
  const sorted = [...items].sort((a, b) => (order.get(a.sectionId) ?? 0) - (order.get(b.sectionId) ?? 0) || a.sortOrder - b.sortOrder);
  sorted.forEach((i, n) => {
    ws.addRow([
      n + 1, secTitle.get(i.sectionId) ?? '', i.code ?? '', i.title, i.subtitle ?? '', i.role ?? '', i.assigneeId ? meta.assignees[i.assigneeId] ?? '' : '',
      i.priority ?? '', i.plannedDay ?? '', i.plannedDate ?? '', i.doneDate ?? '',
      i.finalStatus ? STATUS_LABELS[i.finalStatus] : '', i.progress, i.docs ? DOCS_LABELS[i.docs] : '', i.amountRial ?? '',
      MISMATCH_LABELS[i.mismatch], i.correctiveAction ?? '', i.weightGroup ?? '', i.controlLevel,
      i.controlLevel >= 2 ? (i.supervisorApproval === 'APPROVED' ? '☑ تأیید' : '☐ در انتظار') : '—',
      i.controlLevel >= 3 ? (i.managerApproval === 'APPROVED' ? '☑ تأیید' : '☐ در انتظار') : '—',
      i.qc ? QC_LABELS[i.qc] : '', i.lateDays ?? '', i.legalRef ?? '', i.notes ?? '',
      i.riskScore ?? '', i.riskLevel ? `${RISK_LEVEL_LABELS[i.riskLevel]} (${FOUR_LEVEL_LABELS[i.riskLevel]})` : '', i.published ? 'بله' : 'پیش‌نویس',
      wpDefsOf(i.extra).map((d) => (i.extra[`wp:${d.k}`] ? `${d.l}: ${i.extra[`wp:${d.k}`]}` : '')).filter(Boolean).join(' | '),
    ]);
  });
  [6, 22, 10, 44, 34, 18, 18, 9, 9, 16, 16, 16, 9, 10, 16, 12, 28, 18, 8, 14, 14, 18, 8, 34, 28, 8, 16, 10, 60].forEach((w, c) => { ws.getColumn(c + 1).width = w; });
  ws.getColumn(4).alignment = { wrapText: true, vertical: 'top' };
  ws.getRow(1).font = { bold: true, size: 13 };

  const sm = wb.addWorksheet('خلاصه', { views: [{ rightToLeft: true }] });
  const pct = (x: number) => Math.round(x * 1000) / 10;
  sm.addRows([
    ['شاخص', 'مقدار'],
    ['کل فعالیت‌ها (بدون خارج از قرارداد)', dash.total],
    ['انجام‌شده', dash.done],
    ['پیشرفت فیزیکی (٪)', pct(dash.physical)],
    ['پیشرفت وزنی (٪)', pct(dash.weighted)],
    ['پیشرفت تأییدشده (٪)', pct(dash.approvedProgress)],
    ['عقب‌افتاده', dash.overdue],
    ['بحرانی', dash.critical],
    ['نیازمند مدرک', dash.needsDocs],
    ['در انتظار سرپرست', dash.waitingSupervisor],
    ['در انتظار مدیر', dash.waitingManager],
    ['پیش‌نویس (منتشرنشده)', dash.draft],
    [],
    ['گروه وزنی', 'کل', 'انجام‌شده', 'پیشرفت (٪)', 'وزن'],
    ...dash.groups.map((g) => [g.group, g.total, g.done, pct(g.progress), g.weight]),
  ]);
  sm.getRow(1).font = { bold: true }; sm.getRow(14).font = { bold: true };
  sm.getColumn(1).width = 38;
  // register worksheets (risk register, findings, actions…) — one sheet per register item with rows
  const used = new Set<string>(['چک‌لیست', 'خلاصه']);
  for (const it of sorted) {
    const def = regDefOf(it.extra); if (!def) continue;
    const rows = computedRows(def, regRowsOf(it.extra)); if (!rows.length) continue;
    let name = it.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'جدول';
    while (used.has(name)) name = `${name.slice(0, 26)}${used.size}`;
    used.add(name);
    const rs = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    const head = ['#', ...(def.codePrefix ? [def.codeLabel ?? 'کد'] : []), ...def.cols.map((c) => c.l), ...(def.score ? [def.score.label, def.score.levelLabel] : [])];
    const hr = rs.addRow(head); hr.font = { bold: true, color: { argb: 'FFFFFFFF' } }; hr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
    rows.forEach((r, n) => rs.addRow([n + 1, ...(def.codePrefix ? [r.code] : []), ...def.cols.map((c) => (c.t === 'calc' ? calcText(c, r.calc[c.k]) : r.values[c.k] ?? '')), ...(def.score ? [r.score ? Number(r.score) : '', r.level] : [])]));
    head.forEach((_, c) => { rs.getColumn(c + 1).width = c === 0 ? 5 : 22; rs.getColumn(c + 1).alignment = { wrapText: true, vertical: 'top' }; });
  }
  const rg = registerSummary(sorted.map((i) => i.extra));
  if (rg.risks + rg.findings + rg.actions > 0) {
    sm.addRows([[], ['گزارش مدیریتی کاربرگ‌های ثبتی', 'مقدار'], ['ریسک بحرانی', rg.criticalRisks], ['یافته بحرانی', rg.criticalFindings], ['یافته باز', rg.openFindings], ['اقدام معوق', rg.overdueActions], ['اقدامات تکمیل‌شده (٪)', rg.actionsDonePct ?? '']]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
