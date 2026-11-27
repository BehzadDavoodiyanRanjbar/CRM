import type ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { colLetter, constValue, fillArgb, findSheet, isFormula, isMergedSlave, isRowNumber, openWorkbook, str, textOf } from './xlsx-utils';
import type { RegCol, RegDef, RegKind } from '../engine/register';
import { FormulaError, parseFormula, refsOf } from '../engine/formula';
import type { ParsedColumn, ParsedItem, ParsedModule, ParsedSet, SectionKind } from './types';

const BANNER_FILL = 'FF2F5597';
const SKIP_SHEETS = new Set(['راهنما', 'داشبورد', 'فهرست', 'Params', 'Lists', 'چاپ کل پرونده', 'تنظیمات']);
/** Sheets that are navigation/settings, never audit work, even when the index lists them. */
const NON_WORK_TITLES = new Set(['راهنما', 'داشبورد', 'تنظیمات', 'فهرست']);
/** A table whose header has this column is a «کاربرگ» (workpaper): its fill-in columns become per-item inputs. */
const WORKPAPER_SIGNATURE = 'نتیجه آزمون';
const noZwnj = (s: string) => s.replace(/‌/g, '');

/** Banner text → section kind. This is our own metadata (never legal content). */
export function sectionKindOf(banner: string | null): SectionKind {
  if (!banner) return 'form';
  if (/پرسش|جدول رسیدگی/.test(banner)) return 'question';
  if (/خلاصه|توزیع|تعریف مقیاس|سطح.?بندی امتیاز|پارامتر|رجیستر|ردیف.?های اضافه|شاخص.?های پرونده|نتیجه کنترل کیفیت/.test(banner)) return 'reference';
  return 'form';
}

interface IndexEntry { code: string; title: string; purpose: string | null; legalBasis: string | null; riskNote: string | null; crossRefs: string | null }

/** Reads the «فهرست» sheet by header labels (works for both audit files). */
function readIndex(wb: ExcelJS.Workbook): IndexEntry[] {
  const ws = findSheet(wb, 'فهرست');
  if (!ws) return [];
  let hdr = 0;
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) if (str(constValue(ws.getCell(r, 1))) === 'ردیف') { hdr = r; break; }
  if (!hdr) return [];
  const col: Record<string, number> = {};
  for (let c = 1; c <= ws.columnCount; c++) {
    const label = textOf(ws.getCell(hdr, c));
    if (!label) continue;
    const l = noZwnj(label);
    if (l === 'کد') col.code = c;
    else if (l === 'عنوان' || l === 'عنوان کاربرگ') col.title = c;
    else if (l === 'هدف') col.purpose = c;
    else if (l === 'مبنای قانونی' || l === 'مواد قانونی کلیدی') col.legal = c;
    else if (l === 'ریسک' || l === 'ریسک پیشفرض') col.risk = c;
    else if (l.startsWith('ارجاع')) col.refs = c;
  }
  if (!col.code || !col.title) return [];
  const out: IndexEntry[] = [];
  for (let r = hdr + 1; r <= ws.rowCount; r++) {
    if (!isRowNumber(constValue(ws.getCell(r, 1)))) continue; // group banners have text in column A
    const code = str(constValue(ws.getCell(r, col.code)));
    const title = str(constValue(ws.getCell(r, col.title)));
    if (!code || !title) continue;
    out.push({
      code, title,
      purpose: col.purpose ? str(constValue(ws.getCell(r, col.purpose))) : null,
      legalBasis: col.legal ? str(constValue(ws.getCell(r, col.legal))) : null,
      riskNote: col.risk ? str(constValue(ws.getCell(r, col.risk))) : null,
      crossRefs: col.refs ? str(constValue(ws.getCell(r, col.refs))) : null,
    });
  }
  return out;
}

/** Header block labels (rows 1–12): label cell → next constant cell to its right. */
function readHeaderBlock(ws: ExcelJS.Worksheet) {
  const out: Record<string, string> = {};
  const wanted: Record<string, string> = {
    'هدف کاربرگ': 'purpose', 'منابع اطلاعاتی': 'sources', 'روش رسیدگی': 'procedure', 'مبنای قانونی': 'legalBasis',
    'ریسک': 'riskNote', 'مواد قانونی کلیدی': 'legalBasis', 'ارجاع به کاربرگهای مرتبط': 'crossRefs',
  };
  const stop = Math.min(12, ws.rowCount);
  for (let r = 1; r <= stop; r++) {
    const a = str(constValue(ws.getCell(r, 1)));
    if (a && /^هدف\s*:/.test(a)) out.purpose ??= a.replace(/^هدف\s*:\s*/, '');
    for (let c = 1; c <= 8; c++) {
      const label = str(constValue(ws.getCell(r, c)));
      if (!label) continue;
      const key = wanted[noZwnj(label)];
      if (!key) continue;
      const parts: string[] = [];
      for (let k = c + 1; k <= 12; k++) {
        const cell = ws.getCell(r, k);
        if (isMergedSlave(cell)) continue;
        const v = str(constValue(cell));
        if (v) parts.push(v);
      }
      if (parts.length && !(key in out)) out[key] = key === 'crossRefs' ? parts.join(' ، ') : parts[0];
    }
  }
  return out;
}

interface TableInfo { banner: string | null; headerRow: number }

function findTables(ws: ExcelJS.Worksheet): TableInfo[] {
  const res: TableInfo[] = [];
  for (let r = 1; r <= ws.rowCount; r++) {
    if (str(constValue(ws.getCell(r, 1))) !== 'ردیف') continue;
    let banner: string | null = null;
    for (let k = r - 1; k >= Math.max(1, r - 3); k--) {
      const cell = ws.getCell(k, 1);
      if (fillArgb(cell) === BANNER_FILL) { banner = str(constValue(cell)); break; }
    }
    res.push({ banner, headerRow: r });
  }
  return res;
}


/** Options of a drop-down: reads the data-validation list range (e.g. Lists!$F$2:$F$4) or an inline "a,b,c" list. */
function validationOptions(wb: ExcelJS.Workbook, cell: ExcelJS.Cell): string[] | undefined {
  const dv = cell.dataValidation;
  if (!dv || dv.type !== 'list' || !dv.formulae?.length) return undefined;
  const f = String(dv.formulae[0]);
  const m = /^(?:'?([^'!]+)'?!)?\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(f);
  if (m) {
    const ws = m[1] ? wb.worksheets.find((w) => w.name === m[1]) : cell.worksheet;
    if (!ws) return undefined;
    const col = m[2].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    const out: string[] = [];
    for (let r = Number(m[3]); r <= Number(m[5]); r++) { const v = str(constValue(ws.getCell(r, col))); if (v) out.push(v); }
    return out.length ? out : undefined;
  }
  const inline = f.replace(/^"|"$/g, '').split(/[,،]/).map((x) => x.trim()).filter(Boolean);
  return inline.length > 1 ? inline : undefined;
}


const colIndex = (letters: string) => letters.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

function regKindOf(title: string): RegKind {
  const t = noZwnj(title);
  if (/ارزیابی ریسک/.test(t)) return 'risk';
  if (/اقدامات/.test(t)) return 'action';
  if (/پیگیری|گزارش/.test(t)) return 'other';
  if (/یافته/.test(t)) return 'finding';
  if (/کنترل/.test(t)) return 'control';
  if (/برنامه/.test(t)) return 'plan';
  return 'other';
}

/**
 * Translate a cell formula of the first data row into the app's own formula syntax: references to the same row become [r_X],
 * references to a settings sheet become constants. Returns null when anything is unsupported (the column is then not computed).
 */
function translateFormula(wb: ExcelJS.Workbook, formula: string, probeRow: number): string | null {
  const parts = formula.split(/("(?:[^"]|"")*")/); // odd indexes are string literals
  let ok = true;
  const out = parts.map((seg, i) => {
    if (i % 2 === 1) return seg;
    let t = seg.replace(/'([^']+)'!\$?([A-Z]+)\$?(\d+)/g, (_m, sheet: string, col: string, row: string) => {
      if (!/تنظیمات/.test(noZwnj(sheet))) { ok = false; return ''; }
      const ws = wb.worksheets.find((w) => w.name === sheet); const v = ws ? constValue(ws.getCell(Number(row), colIndex(col))) : null;
      if (v === null) { ok = false; return ''; }
      return typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"`;
    });
    t = t.replace(/(?<![A-Za-z\[_.!])\$?([A-Z]{1,2})\$?(\d+)(?![\d(])/g, (_m, col: string, row: string) => {
      if (Number(row) !== probeRow) { ok = false; return ''; }
      return `[r_${col}]`;
    });
    return t;
  }).join('');
  if (!ok) return null;
  try { parseFormula(out); } catch (e) { if (e instanceof FormulaError) return null; throw e; }
  return out;
}

/**
 * A register worksheet (no pre-filled rows): fill-in columns become inputs; formula columns are NOT inputs
 * (automatic code «F-001», risk score/level are computed by the app). Tables made only of formulas (views) yield null.
 */
function readRegister(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, t: TableInfo, title: string, bands: { low: number; medium: number } | null): RegDef | null {
  let probe = t.headerRow + 1;
  while (probe <= ws.rowCount && String(constValue(ws.getCell(probe, 1)) ?? '').trim() === 'نمونه') probe++;
  const cols: RegCol[] = [];
  const def: RegDef = { kind: regKindOf(title), cols };
  for (let c = 2; c <= ws.columnCount; c++) {
    const head = ws.getCell(t.headerRow, c);
    if (isMergedSlave(head)) continue;
    const label = textOf(head);
    if (!label) continue;
    const cell = ws.getCell(probe, c);
    const key = `r_${colLetter(c)}`;
    const l = noZwnj(label);
    if (isFormula(cell.value)) {
      const f = String((cell.value as { formula?: string }).formula ?? '');
      const code = /"([A-Z]+-)"\s*&\s*TEXT\(COUNTA/.exec(f);
      if (code) { def.codePrefix = code[1]; def.codeLabel = label; }
      // other formulas: computed by the app when they can be translated (deviation, cost, ratio…); links and helper columns are dropped
      const tr = translateFormula(wb, f, probe);
      if (tr) cols.push({ k: key, l: label, t: 'calc', f: tr, ...(/درصد|نرخ/.test(l) ? { fmt: 'pct' as const } : {}) });
      continue;
    }
    const opts = validationOptions(wb, cell);
    const sample = probe > t.headerRow + 1 ? constValue(ws.getCell(probe - 1, c)) : null;
    const col: RegCol = { k: key, l: label, t: opts && opts.length > 1 ? 'select' : 'text' };
    if (col.t === 'select') col.o = opts;
    else if (/[(（][۱1]-[۵5][)）]/.test(l)) col.t = 'n15';
    else if (/تاریخ|مهلت/.test(l)) col.t = 'date';
    else if (/درصد/.test(l)) col.t = 'pct';
    else if (typeof sample === 'number') col.t = 'dec';
    cols.push(col);
  }
  // drop computed columns that depend on something that is not a column of this table, and tables with nothing to fill in
  for (let again = true; again;) {
    again = false;
    for (const c of [...cols]) if (c.t === 'calc' && refsOf(parseFormula(c.f!)).some((r) => !cols.some((x) => x.k === r))) { cols.splice(cols.indexOf(c), 1); again = true; }
  }
  if (!cols.some((c) => c.t !== 'calc')) return null;
  // risk register: probability × effect (columns whose header says so)
  const p = cols.find((c) => c.t === 'n15' && /احتمال/.test(noZwnj(c.l))), i = cols.find((c) => c.t === 'n15' && /^اثر/.test(noZwnj(c.l)));
  if (def.kind === 'risk' && p && i && bands) {
    def.score = { label: 'امتیاز ریسک', levelLabel: 'سطح ریسک', pKey: p.k, iKey: i.k, low: bands.low, medium: bands.medium };
    // the level is computed, so the input column of the same name (if any) is removed
    def.cols = cols.filter((c) => noZwnj(c.l) !== 'سطح ریسک' && noZwnj(c.l) !== 'امتیاز ریسک');
  }
  return def;
}

const LEGAL_LABEL = /(ماده|مواد|مرجع|مستند|مبنای).*(قانون)/;

function parseSheet(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, entry: IndexEntry | null, code: string, sortOrder: number, bands: { low: number; medium: number } | null): ParsedModule {
  const hb = readHeaderBlock(ws);
  const mod: ParsedModule = {
    code,
    title: entry?.title ?? ws.name.replace(code, '').trim() ?? code,
    purpose: entry?.purpose ?? hb.purpose ?? null,
    sources: hb.sources ?? null,
    procedure: hb.procedure ?? null,
    legalBasis: entry?.legalBasis ?? hb.legalBasis ?? null,
    riskNote: entry?.riskNote ?? hb.riskNote ?? null,
    crossRefs: entry?.crossRefs ?? hb.crossRefs ?? null,
    columns: [], items: [], sortOrder,
    stats: { tables: 0, samples: 0, blank: 0, rowItems: 0, derivedItems: 0 },
  };
  if (!mod.title) mod.title = code;

  const tables = findTables(ws);
  tables.forEach((t, ti) => {
    mod.stats.tables++;
    const kind = sectionKindOf(t.banner);
    // columns of this table (header cells; merged slaves skipped)
    const cols: ParsedColumn[] = [];
    for (let c = 2; c <= Math.max(ws.columnCount, 2); c++) {
      const cell = ws.getCell(t.headerRow, c);
      if (isMergedSlave(cell)) continue;
      const label = textOf(cell);
      if (label) cols.push({ key: `t${ti}_${colLetter(c)}`, label, section: t.banner });
    }
    mod.columns.push(...cols);
    const legalCol = cols.find((c) => LEGAL_LABEL.test(noZwnj(c.label)));
    const isWorkpaper = cols.some((c) => noZwnj(c.label) === noZwnj(WORKPAPER_SIGNATURE));
    // the first numbered row after the sample row tells which cells carry a drop-down
    let probeRow = t.headerRow + 1;
    while (probeRow <= ws.rowCount && String(constValue(ws.getCell(probeRow, 1)) ?? '').trim() === 'نمونه') probeRow++;
    // columns that already carry real values in the pre-filled rows (e.g. «محور 3E») are information, not inputs
    const filled = new Set<number>();
    if (isWorkpaper) {
      for (let r = probeRow; r <= ws.rowCount; r++) {
        const a = constValue(ws.getCell(r, 1)); if (a === null || !isRowNumber(a)) break;
        if (!str(constValue(ws.getCell(r, 2)))) continue;
        for (const c of cols) {
          const ci = colIndex(c.key.split('_')[1]); const v = str(constValue(ws.getCell(r, ci)));
          if (v && v !== '[نیازمند تکمیل]') filled.add(ci);
        }
      }
    }
    if (isWorkpaper) {
      for (const c of cols) {
        const colIdx = c.key.split('_')[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
        if (colIdx === 2 || filled.has(colIdx)) continue; // the question itself / information columns
        c.input = true;
        const opts = validationOptions(wb, ws.getCell(probeRow, colIdx));
        if (opts) c.options = opts;
      }
    }
    const wpDefs = cols.filter((c) => c.input).map((c) => ({ k: c.key, l: c.label, ...(c.options ? { o: c.options } : {}) }));

    for (let r = t.headerRow + 1; r <= ws.rowCount; r++) {
      const a = constValue(ws.getCell(r, 1));
      if (a === null) break;
      const sa = String(a).trim();
      if (sa === 'نمونه') { mod.stats.samples++; continue; } // sample rows are excluded
      if (!isRowNumber(a)) break; // end of table (e.g. «جمع» or a new block)
      const b = ws.getCell(r, 2);
      const title = isMergedSlave(b) ? null : str(constValue(b));
      if (!title) { mod.stats.blank++; continue; } // pre-numbered blank data-entry row
      const extra: Record<string, string | number> = { _row: Number(String(a).trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) };
      for (const c of cols) {
        const letter = c.key.split('_')[1];
        const colIdx = letter.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
        if (colIdx === 2) continue;
        const cell = ws.getCell(r, colIdx);
        if (isMergedSlave(cell)) continue;
        const v = constValue(cell);
        if (v !== null) extra[c.key] = v;
      }
      let legalRef = legalCol ? str(extra[legalCol.key] as string | number | undefined) : null;
      if (legalRef && /^\[نیازمند تکمیل\]$/.test(legalRef)) legalRef = null; // the author's «to be filled» marker is an input, not a legal reference
      if (wpDefs.length) {
        extra._wp = JSON.stringify(wpDefs);
        for (const d of wpDefs) delete extra[d.k]; // placeholders in input columns are not data
        const info = cols.filter((c) => !c.input && extra[c.key] !== undefined).map((c) => ({ l: c.label, v: String(extra[c.key]) }));
        if (info.length) extra._info = JSON.stringify(info);
      }
      const item: ParsedItem = {
        code: null, title, subtitle: null, role: null, priority: null, plannedDay: null, weightGroup: null,
        controlLevel: 1, legalRef, sectionTitle: t.banner, sectionKind: kind, kind: 'row', extra, sortOrder: mod.items.length,
      };
      mod.items.push(item);
      mod.stats.rowItems++;
    }
  });

  // Register-only module (no pre-filled rows): one derived module-level item so it can still be picked and assigned.
  if (mod.items.length === 0) {
    const reg = tables.length ? readRegister(wb, ws, tables[0], mod.title, bands) : null;
    mod.items.push({
      code: null, title: mod.title, subtitle: mod.procedure ?? mod.purpose, role: null, priority: null, plannedDay: null,
      weightGroup: null, controlLevel: 1, legalRef: mod.legalBasis, sectionTitle: null, sectionKind: 'form', kind: 'module',
      extra: reg ? { _reg: JSON.stringify(reg) } : {}, sortOrder: 0,
    });
    mod.stats.derivedItems = 1;
  }
  return mod;
}

/** Risk-score bands of the internal-audit settings sheet (WP-028): up to low = «کم», up to medium = «متوسط», above = «بحرانی». */
function readRegisterBands(wb: ExcelJS.Workbook): { low: number; medium: number } | null {
  const ws = wb.worksheets.find((w) => /تنظیمات/.test(noZwnj(w.name)));
  if (!ws) return null;
  let low: number | null = null, medium: number | null = null;
  for (let r = 1; r <= ws.rowCount; r++) {
    const label = str(constValue(ws.getCell(r, 2))); const v = constValue(ws.getCell(r, 3));
    if (!label || typeof v !== 'number') continue;
    if (/حداکثر امتیاز ریسک .کم./.test(noZwnj(label))) low = v;
    if (/حداکثر امتیاز ریسک .متوسط./.test(noZwnj(label))) medium = v;
  }
  return low !== null && medium !== null ? { low, medium } : null;
}

/** Risk parameters are read from the files themselves. */
function readParams(wb: ExcelJS.Workbook): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const p = findSheet(wb, 'Params');
  if (p) {
    const find = (re: RegExp) => {
      for (let r = 1; r <= p.rowCount; r++) {
        const label = str(constValue(p.getCell(r, 2)));
        if (label && re.test(noZwnj(label))) { const v = constValue(p.getCell(r, 3)); return typeof v === 'number' ? v : null; }
      }
      return null;
    };
    const low = find(/حداکثر امتیاز .کم./), medium = find(/حداکثر امتیاز .متوسط./), high = find(/حداکثر امتیاز .بالا./);
    if (low !== null && medium !== null && high !== null) {
      params.riskMethod = 'SS125';
      params.bands = { low, medium, high };
      params.bandsNote = 'روش‌شناسی داخلی دفتر — نه مقرره قانونی؛ قابل تغییر';
    }
  }
  const rk = findSheet(wb, 'RISK-033');
  if (rk) {
    const upper: Record<string, number> = {};
    const fourLevel: Record<string, string> = {};
    const actions: Record<string, string> = {};
    for (let r = 1; r <= rk.rowCount; r++) {
      const lvl = str(constValue(rk.getCell(r, 2)));
      const d = constValue(rk.getCell(r, 4));
      if (lvl && ['کم', 'متوسط', 'بالا', 'بحرانی'].includes(lvl) && typeof d === 'number') {
        upper[lvl] = d;
        fourLevel[lvl] = str(constValue(rk.getCell(r, 5))) ?? '';
        actions[lvl] = str(constValue(rk.getCell(r, 6))) ?? '';
      }
    }
    if (upper['کم'] !== undefined) {
      params.riskMethod = 'TAX100';
      params.bands = { low: upper['کم'], medium: upper['متوسط'], high: upper['بالا'] };
      params.fourLevel = fourLevel;
      params.actions = actions;
    }
  }
  const guide = findSheet(wb, 'راهنما');
  if (guide) {
    for (let r = 1; r <= guide.rowCount; r++) {
      const t = str(constValue(guide.getCell(r, 1)));
      if (t && /^وضعیت کاربرگ\/آیتم\s*:/.test(t)) params.itemStatuses = t.replace(/^[^:]*:\s*/, '').split('،').map((s) => s.trim()).filter(Boolean);
    }
  }
  return params;
}

export async function parseAudit(path: string, key: ParsedSet['key'], name: string, suggestedFor: ParsedSet['suggestedFor']): Promise<ParsedSet> {
  const wb = await openWorkbook(path);
  const warnings: string[] = [];
  const index = readIndex(wb);
  const modules: ParsedModule[] = [];

  const bands = readRegisterBands(wb);
  const sheetFor = (code: string) => wb.worksheets.find((w) => w.name === code || w.name.startsWith(code + ' '));
  if (index.length) {
    index.forEach((e, i) => {
      const ws = sheetFor(e.code);
      if (!ws) { warnings.push(`فهرست lists ${e.code} but no such sheet exists`); return; }
      modules.push(parseSheet(wb, ws, e, e.code, i, bands));
    });
  } else {
    // No index: every sheet with a «ردیف» table is a module (supports a differently-built future file).
    wb.worksheets.filter((w) => !SKIP_SHEETS.has(w.name)).forEach((ws, i) => {
      if (!findTables(ws).length) return;
      const code = ws.name.split(/\s+/)[0];
      modules.push(parseSheet(wb, ws, null, code, i, bands));
    });
    if (modules.length === 0) warnings.push('No module sheets were recognised in this file');
  }
  const work = modules.filter((m) => !NON_WORK_TITLES.has(m.title));
  return { key, name, suggestedFor, params: readParams(wb), sourceFile: path.split('/').pop() ?? null, modules: work, warnings };
}

/** Content signature used to detect a duplicated library (file 3 is a copy of file 2). */
export function setSignature(set: ParsedSet): string {
  const h = createHash('sha256');
  for (const m of set.modules) {
    h.update(`${m.code}|${m.title}\n`);
    for (const it of m.items) h.update(`${it.title}|${JSON.stringify(it.extra)}\n`);
  }
  return h.digest('hex');
}
