/**
 * خواندن چک‌لیست اختصاصی از فایل اکسل (.xlsx).
 *  - هر برگه (Sheet) = یک «بخش»؛ نام برگه عنوان بخش است. اگر ستونی با عنوان «بخش» باشد، ردیف‌ها بر اساس آن به چند بخش تقسیم می‌شوند.
 *  - ردیف سرتیتر در ۱۵ ردیف اول پیدا می‌شود (ستونی به نام «عنوان / آیتم / سؤال / شرح / مورد …»). ستون‌های اختیاری:
 *    کد، توضیح، دستورالعمل، نقش، اولویت، مرجع (مأخذ قانونی)، بخش، «ستون‌های ورودی» (مثلاً «پاسخ | بله، خیر؛ مستندات»).
 *  - بدون سرتیتر: ستون اول هر برگه آیتم‌ها هستند.
 * ماکروها اجرا نمی‌شوند (exceljs فقط محتوای فایل را می‌خواند).
 */
import ExcelJS from 'exceljs';
import { normalizeFa } from '../text';
import { constValue, textOf } from './xlsx-utils';
import { parseColumns, type ColDef } from '../dal/custom-templates';

export interface ChecklistItemIn { code: string | null; title: string; subtitle: string | null; instruction: string | null; role: string | null; priority: string | null; legalRef: string | null; columns: ColDef[] }
export interface ChecklistModuleIn { title: string; items: ChecklistItemIn[] }
export interface ParsedChecklist { modules: ChecklistModuleIn[]; warnings: string[] }
export const LIMITS = { bytes: 5 * 1024 * 1024, items: 3000, modules: 150 } as const;

const norm = (s: string) => normalizeFa(s).replace(/‌/g, '').replace(/[أإآ]/g, 'ا').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ؤ/g, 'و').replace(/\s+/g, ' ').trim().toLowerCase();
const ALIASES: Record<string, string[]> = {
  title: ['عنوان', 'عنوان آیتم', 'آیتم', 'شرح', 'شرح آیتم', 'سوال', 'مورد', 'موضوع', 'شرح کنترل', 'کنترل', 'title', 'item', 'question'],
  code: ['کد', 'کد آیتم', 'code'],
  subtitle: ['توضیح', 'توضیحات', 'زیرعنوان', 'شرح تکمیلی', 'subtitle', 'description'],
  instruction: ['دستورالعمل', 'راهنما', 'راهنمای انجام', 'روش انجام', 'instruction'],
  role: ['نقش', 'مسئول', 'مسیول', 'مسئول انجام', 'مجری', 'role'],
  priority: ['اولویت', 'اهمیت', 'priority'],
  legalRef: ['مرجع', 'مرجع قانونی', 'مستند قانونی', 'ماخذ', 'ماخذ قانونی', 'مبنا', 'legal'],
  section: ['بخش', 'فصل', 'گروه', 'دسته', 'سرفصل', 'section'],
  columns: ['ستون های ورودی', 'ستونهای ورودی', 'ستون ورودی', 'فیلدهای ورودی', 'ستون های ثبت', 'columns'],
};
const keyOf = (label: string): string | null => { const n = norm(label); for (const [k, list] of Object.entries(ALIASES)) if (list.some((a) => norm(a) === n)) return k; return null; };
const cellText = (c: ExcelJS.Cell): string => { const v = constValue(c); if (v !== null) return String(v).trim(); return (textOf(c) ?? '').trim(); };

export async function parseChecklistXlsx(bytes: Buffer): Promise<ParsedChecklist> {
  if (bytes.length > LIMITS.bytes) throw new Error('حجم فایل بیش از ۵ مگابایت است');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(bytes as unknown as ArrayBuffer); } catch { throw new Error('فایل اکسل خوانده نشد؛ فقط فرمت .xlsx پذیرفته می‌شود'); }
  const warnings: string[] = []; const modules: ChecklistModuleIn[] = []; let total = 0;
  for (const ws of wb.worksheets) {
    if (ws.state !== 'visible') continue;
    const maxCol = Math.min(ws.columnCount, 40); const maxRow = ws.rowCount;
    // سرتیتر
    let headerRow = 0; const cols: Record<string, number> = {};
    for (let r = 1; r <= Math.min(15, maxRow) && !headerRow; r++) {
      const found: Record<string, number> = {};
      for (let c = 1; c <= maxCol; c++) { const k = keyOf(cellText(ws.getCell(r, c))); if (k && !(k in found)) found[k] = c; }
      if ('title' in found) { headerRow = r; Object.assign(cols, found); }
    }
    let firstDataRow = headerRow + 1;
    if (!headerRow) {
      let c1 = 0; for (let c = 1; c <= maxCol && !c1; c++) for (let r = 1; r <= maxRow; r++) if (cellText(ws.getCell(r, c))) { c1 = c; break; }
      if (!c1) continue; cols.title = c1; firstDataRow = 1; warnings.push(`برگه «${ws.name}»: ردیف سرتیتر پیدا نشد؛ ستون ${c1} به‌عنوان آیتم‌ها خوانده شد`);
    }
    const sections = new Map<string, ChecklistItemIn[]>();
    for (let r = firstDataRow; r <= maxRow; r++) {
      const g = (k: string) => (cols[k] ? cellText(ws.getCell(r, cols[k])) : '');
      let title = g('title'); if (!title) continue;
      if (title.length > 500) { title = title.slice(0, 500); warnings.push(`برگه «${ws.name}» ردیف ${r}: عنوان بیش از ۵۰۰ کاراکتر بود و کوتاه شد`); }
      const sec = g('section') || ws.name; let columns: ColDef[] = [];
      const colText = g('columns');
      if (colText) { try { columns = parseColumns(colText.replace(/[;؛]/g, '\n')); } catch (e) { warnings.push(`برگه «${ws.name}» ردیف ${r}: ستون‌های ورودی نادیده گرفته شد (${e instanceof Error ? e.message : 'نامعتبر'})`); } }
      const cut = (s: string, n: number) => (s ? s.slice(0, n) : null);
      const item: ChecklistItemIn = { code: cut(g('code'), 40), title, subtitle: cut(g('subtitle'), 2000), instruction: cut(g('instruction'), 5000), role: cut(g('role'), 80), priority: cut(g('priority'), 40), legalRef: cut(g('legalRef'), 500), columns };
      (sections.get(sec.slice(0, 200)) ?? sections.set(sec.slice(0, 200), []).get(sec.slice(0, 200))!).push(item); total++;
      if (total > LIMITS.items) throw new Error(`تعداد آیتم‌ها بیش از ${LIMITS.items} است؛ فایل را به چند چک‌لیست تقسیم کنید`);
    }
    for (const [title, items] of sections) modules.push({ title, items });
    if (!sections.size) warnings.push(`برگه «${ws.name}»: آیتمی پیدا نشد و نادیده گرفته شد`);
  }
  if (!modules.length) throw new Error('هیچ آیتمی در فایل پیدا نشد. فایل نمونه را ببینید.');
  if (modules.length > LIMITS.modules) throw new Error(`تعداد بخش‌ها بیش از ${LIMITS.modules} است`);
  return { modules, warnings };
}
