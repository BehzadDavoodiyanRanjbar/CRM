import { toFaDigits } from '../text';
import type { ReportData } from './types';

const fa = (n: number) => toFaDigits(n.toLocaleString('en-US'));
const pct = (x: number) => toFaDigits(Math.round(x * 100)) + '٪';

/**
 * پیش‌نویس نتیجه‌گیری فقط از واقعیت‌های ثبت‌شده ساخته می‌شود (شمارش‌ها و مبلغ‌ها).
 * هیچ «نظر حرفه‌ای» (مقبول/مشروط/مردود) خودکار داده نمی‌شود؛ آن قضاوت مسئول پرونده است.
 */
export function draftConclusion(d: Pick<ReportData, 'projectTitle' | 'year' | 'summary' | 'findings' | 'findingsAmountRial' | 'statements'>): string {
  const s = d.summary; const out: string[] = [];
  out.push(`بر اساس رسیدگی‌های انجام‌شده در چارچوب چک‌لیست پروژه «${toFaDigits(d.projectTitle)}» (سال ${toFaDigits(d.year)})، از مجموع ${fa(s.total)} مورد قابل رسیدگی، ${fa(s.done)} مورد (${pct(s.physicalPct)}) انجام شده و پیشرفت وزنی پروژه ${pct(s.weightedPct)} است.`);
  const major = d.findings.filter((f) => f.mismatch === 'MAJOR').length;
  if (d.findings.length) {
    const noAction = d.findings.filter((f) => !f.correctiveAction).length;
    out.push(`در جریان رسیدگی ${fa(d.findings.length)} مورد مغایرت شناسایی شده است${major ? ` که ${fa(major)} مورد آن مهم ارزیابی شده` : ''}${d.findingsAmountRial ? `؛ مجموع مبلغ مرتبط ثبت‌شده ${fa(d.findingsAmountRial)} ریال است` : ''}. ${noAction ? `برای ${fa(noAction)} مورد هنوز اقدام اصلاحی ثبت نشده است.` : 'برای همه‌ی موارد اقدام اصلاحی ثبت شده است.'}`);
  } else out.push('تا تاریخ تهیه‌ی این گزارش مغایرتی ثبت نشده است.');
  const rest = (s.counts.find((c) => c.label.includes('انجام نشده'))?.count ?? 0);
  const overdue = s.counts.find((c) => c.label.includes('عقب'))?.count ?? 0;
  const docs = s.counts.find((c) => c.label.includes('مدرک'))?.count ?? 0;
  const open: string[] = [];
  if (rest) open.push(`${fa(rest)} مورد انجام‌نشده`); if (overdue) open.push(`${fa(overdue)} مورد عقب‌افتاده`); if (docs) open.push(`${fa(docs)} مورد نیازمند مدرک`);
  if (open.length) out.push(`موارد باز: ${open.join('، ')}.`);
  const tb = d.statements.filter((x) => x.balanced === false);
  if (tb.length) out.push(`کنترل تراز: ${fa(tb.length)} صورت بارگذاری‌شده نامتوازن است و باید بررسی شود.`);
  else if (d.statements.length) out.push(`کنترل تراز: ${fa(d.statements.length)} صورت بارگذاری‌شده بررسی شد و ناترازی ثبت نشده است.`);
  out.push('جمع‌بندی نهایی و اظهارنظر حرفه‌ای، پس از بازبینی این پیش‌نویس توسط مسئول پرونده، در همین بخش درج می‌شود.');
  return out.join('\n');
}
