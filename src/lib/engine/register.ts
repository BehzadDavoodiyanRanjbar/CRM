import { EngineError } from './edit';
import { normalizeJalali } from '../jalali';
import { toEnDigits } from '../text';
import { evaluate, type Val } from './formula';

/**
 * «کاربرگ ثبتی» (register worksheet): a table the auditor fills row by row (risk register, findings, corrective actions…).
 * The column definitions are copied from the reference file into the item at import time (`extra._reg`);
 * the rows live in `extra.reg` (JSON array). Everything is validated against the item's own definitions.
 */
export type RegColType = 'text' | 'select' | 'date' | 'n15' | 'pct' | 'dec' | 'calc';
/** `calc` columns are computed by the app from the row's other columns (`f` = formula over [column] references, `fmt` = how to show the result). */
export interface RegCol { k: string; l: string; t: RegColType; o?: string[]; f?: string; fmt?: 'num' | 'pct' | 'text' }
export type RegKind = 'risk' | 'finding' | 'action' | 'control' | 'plan' | 'other';
export interface RegDef {
  kind: RegKind;
  cols: RegCol[];
  /** auto numbering of the first column, e.g. «F-» → F-001 */
  codePrefix?: string; codeLabel?: string;
  /** risk register: score = probability × effect and the level from firm-configurable bands */
  score?: { label: string; levelLabel: string; pKey: string; iKey: string; low: number; medium: number };
}
export type RegRow = Record<string, string>;
export const MAX_REG_ROWS = 200;
export const REG_CELL_MAX = 2000;

export function regDefOf(extra: Record<string, string | number>): RegDef | null {
  try { const v = JSON.parse(String(extra._reg ?? 'null')); return v && Array.isArray(v.cols) && v.cols.length ? (v as RegDef) : null; } catch { return null; }
}
export function regRowsOf(extra: Record<string, string | number>): RegRow[] {
  try { const v = JSON.parse(String(extra.reg ?? '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function riskLevelOf(score: number, low: number, medium: number): string {
  return score <= low ? 'کم' : score <= medium ? 'متوسط' : 'بحرانی';
}

/** Rows ready to show/export: adds the automatic code, score and level. */
export function computedRows(def: RegDef, rows: RegRow[]) {
  return rows.map((r, n) => {
    const out: Record<string, string> = { ...r };
    const code = def.codePrefix ? `${def.codePrefix}${String(n + 1).padStart(3, '0')}` : '';
    let score = '', level = '';
    if (def.score) {
      const p = Number(toEnDigits(r[def.score.pKey] ?? '')), i = Number(toEnDigits(r[def.score.iKey] ?? ''));
      if (p >= 1 && i >= 1) { score = String(p * i); level = riskLevelOf(p * i, def.score.low, def.score.medium); }
    }
    const calc: Record<string, string> = {};
    const get = (ref: string): Val => {
      const c = def.cols.find((x) => x.k === ref); const raw = c?.t === 'calc' ? calc[ref] : out[ref];
      if (raw === undefined || raw === '') return '';
      if (c && (c.t === 'dec' || c.t === 'n15' || c.t === 'pct' || c.t === 'calc') && !Number.isNaN(Number(raw))) return Number(raw);
      return String(raw);
    };
    for (const c of def.cols) if (c.t === 'calc' && c.f) { const v = evaluate(c.f, get); calc[c.k] = v === '' || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v); }
    return { values: out, code, score, level, calc };
  });
}

/** Display text of a computed value. */
export function calcText(c: RegCol, v: string | undefined): string {
  if (v === undefined || v === '') return '';
  const n = Number(v);
  if (Number.isNaN(n)) return v;
  if (c.fmt === 'pct') return `${Math.round(n * 1000) / 10}٪`;
  return String(Math.round(n * 100) / 100);
}

/** Validates and normalizes rows typed by a user. Completely empty rows are dropped. */
export function validateRegRows(def: RegDef, raw: unknown): RegRow[] {
  if (!Array.isArray(raw)) throw new EngineError('داده‌ی جدول نامعتبر است');
  const rows: RegRow[] = [];
  for (const r of raw) {
    if (typeof r !== 'object' || r === null) throw new EngineError('داده‌ی جدول نامعتبر است');
    const out: RegRow = {};
    for (const [k, v0] of Object.entries(r as Record<string, unknown>)) {
      const c = def.cols.find((x) => x.k === k);
      if (!c) throw new EngineError('ستون نامعتبر است');
      let v = String(v0 ?? '').trim();
      if (!v) continue;
      if (v.length > REG_CELL_MAX) throw new EngineError(`متن «${c.l}» بیش از حد طولانی است`);
      if (c.t === 'select' && !(c.o ?? []).includes(v)) throw new EngineError(`مقدار «${c.l}» نامعتبر است`);
      if (c.t === 'date') { const d = normalizeJalali(v); if (!d) throw new EngineError(`تاریخ «${c.l}» نامعتبر است (نمونه: 1403/02/05)`); v = d; }
      if (c.t === 'n15') { const n = Number(toEnDigits(v)); if (!Number.isInteger(n) || n < 1 || n > 5) throw new EngineError(`«${c.l}» باید عددی از ۱ تا ۵ باشد`); v = String(n); }
      if (c.t === 'calc') throw new EngineError(`«${c.l}» محاسبه‌ی خودکار است`);
      if (c.t === 'dec') { const n = Number(toEnDigits(v).replace(/[,،٬]/g, '').replace('٫', '.')); if (!Number.isFinite(n)) throw new EngineError(`«${c.l}» باید عدد باشد`); v = String(n); }
      if (c.t === 'pct') { const n = Number(toEnDigits(v)); if (!Number.isFinite(n) || n < 0 || n > 100) throw new EngineError(`«${c.l}» باید بین ۰ و ۱۰۰ باشد`); v = String(n); }
      out[k] = v;
    }
    if (Object.keys(out).length) rows.push(out);
  }
  if (rows.length > MAX_REG_ROWS) throw new EngineError(`حداکثر ${MAX_REG_ROWS} ردیف مجاز است`);
  return rows;
}

export interface RegisterSummary {
  criticalRisks: number; criticalFindings: number; openFindings: number; overdueActions: number; actionsDonePct: number | null;
  actions: number; findings: number; risks: number;
  byDomain: { domain: string; criticalRisks: number; criticalFindings: number; openFindings: number }[];
}

const labelCol = (def: RegDef, re: RegExp) => def.cols.find((c) => re.test(c.l.replace(/‌/g, '')))?.k;

/** Management summary over every register item of a project (the equivalent of the workbook's «گزارش مدیریتی»). */
export function registerSummary(extras: Record<string, string | number>[]): RegisterSummary {
  const s: RegisterSummary = { criticalRisks: 0, criticalFindings: 0, openFindings: 0, overdueActions: 0, actionsDonePct: null, actions: 0, findings: 0, risks: 0, byDomain: [] };
  const dom = new Map<string, { criticalRisks: number; criticalFindings: number; openFindings: number }>();
  const bump = (d: string, f: 'criticalRisks' | 'criticalFindings' | 'openFindings') => {
    if (!d) return; const x = dom.get(d) ?? { criticalRisks: 0, criticalFindings: 0, openFindings: 0 }; x[f]++; dom.set(d, x);
  };
  let done = 0;
  for (const extra of extras) {
    const def = regDefOf(extra); if (!def) continue;
    const rows = computedRows(def, regRowsOf(extra));
    const domainK = labelCol(def, /^حوزه$/), levelK = labelCol(def, /^سطح ریسک$/), statusK = labelCol(def, /^وضعیت$/);
    for (const r of rows) {
      const domain = domainK ? r.values[domainK] ?? '' : '';
      if (def.kind === 'risk') { s.risks++; if (r.level === 'بحرانی') { s.criticalRisks++; bump(domain, 'criticalRisks'); } }
      if (def.kind === 'finding') {
        s.findings++;
        const st = statusK ? r.values[statusK] ?? '' : '';
        if ((levelK ? r.values[levelK] : '') === 'بحرانی') { s.criticalFindings++; bump(domain, 'criticalFindings'); }
        if (st === 'باز' || st === 'در حال اصلاح' || st === 'معوق') { s.openFindings++; bump(domain, 'openFindings'); }
      }
      if (def.kind === 'action') {
        s.actions++;
        const st = statusK ? r.values[statusK] ?? '' : '';
        if (st === 'معوق') s.overdueActions++;
        if (st === 'تکمیل') done++;
      }
    }
  }
  s.actionsDonePct = s.actions ? Math.round((done / s.actions) * 100) : null;
  s.byDomain = [...dom.entries()].map(([domain, v]) => ({ domain, ...v })).sort((a, b) => (b.criticalRisks + b.criticalFindings + b.openFindings) - (a.criticalRisks + a.criticalFindings + a.openFindings));
  return s;
}
