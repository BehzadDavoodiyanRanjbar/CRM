import ExcelJS from 'exceljs';

export type Cell = ExcelJS.Cell;

/** Open .xlsx or .xlsm. Macros are never executed (exceljs only reads the OOXML parts). */
export async function openWorkbook(path: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  return wb;
}

const noZwnj = (s: string) => s.replace(/‌/g, '');

export function findSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  const target = noZwnj(name);
  return wb.worksheets.find((w) => noZwnj(w.name) === target);
}

export function isFormula(v: ExcelJS.CellValue): boolean {
  return typeof v === 'object' && v !== null && ('formula' in v || 'sharedFormula' in v);
}

/** Constant text/number of a cell; null for empty cells and formulas. */
export function constValue(cell: Cell): string | number | null {
  const v = cell.value;
  if (v === null || v === undefined) return null;
  if (isFormula(v)) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const t = v.trim(); return t === '' ? null : t; }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) { const t = v.richText.map((r) => r.text).join('').trim(); return t === '' ? null : t; }
    if ('text' in v && typeof (v as { text: unknown }).text === 'string') return ((v as { text: string }).text).trim() || null;
  }
  return null;
}

/** Any text value, including a formula's cached result (used for header labels only). */
export function textOf(cell: Cell): string | null {
  const c = constValue(cell);
  if (c !== null) return String(c);
  const v = cell.value;
  if (v && typeof v === 'object' && 'result' in v && v.result !== undefined && v.result !== null) return String(v.result).trim() || null;
  return null;
}

export function fillArgb(cell: Cell): string | null {
  const f = cell.fill as ExcelJS.FillPattern | undefined;
  if (!f || f.type !== 'pattern') return null;
  return f.fgColor?.argb ?? null;
}

/** true for the non-master cells of a merged range (they mirror the master value). */
export function isMergedSlave(cell: Cell): boolean {
  return cell.isMerged && cell.master.address !== cell.address;
}

const NUM_RE = /^[0-9۰-۹]+$/;
/** column A of a data row: an integer (number or digit string). */
export function isRowNumber(v: string | number | null): boolean {
  if (v === null) return false;
  if (typeof v === 'number') return Number.isInteger(v);
  return NUM_RE.test(v.trim());
}

export function colLetter(n: number): string {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

export function str(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
