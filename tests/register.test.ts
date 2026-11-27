import { describe, it, expect, beforeAll } from 'vitest';
import { parseAudit } from '@/lib/import/audit';
import type { ParsedSet } from '@/lib/import';
import { calcText, computedRows, regDefOf, registerSummary, validateRegRows, type RegDef } from '@/lib/engine/register';
import { applyExecutionUpdate } from '@/lib/engine/execute';
import { EngineError } from '@/lib/engine/edit';
import type { EItem } from '@/lib/engine/types';
import { buildChecklistWorkbook } from '@/lib/engine/export';
import { evaluateAll, dashboard } from '@/lib/engine/evaluate';
import ExcelJS from 'exceljs';

let set: ParsedSet;
beforeAll(async () => { set = await parseAudit('reference/چک_لیست_حسابرسی_داخلی.xlsx', 'INTERNAL_AUDIT', 'x', 'AUDIT'); });
const defOf = (code: string) => regDefOf(set.modules.find((m) => m.code === code)!.items[0].extra)!;

describe('register worksheets (import)', () => {
  it('five registers are recognized with the right kind; view-only sheets (follow-up, report) are not registers', async () => {
    expect(['WP-002', 'WP-003', 'WP-004', 'WP-023', 'WP-024'].map((c) => defOf(c).kind)).toEqual(['plan', 'risk', 'control', 'finding', 'action']);
    for (const c of ['WP-001', 'WP-025', 'WP-026', 'WP-027']) expect(regDefOf(set.modules.find((m) => m.code === c)!.items[0].extra)).toBeNull();
  });
  it('formula columns are not inputs: auto code prefixes and the risk score/level come from the app', async () => {
    expect(defOf('WP-003').codePrefix).toBe('R-'); expect(defOf('WP-023').codePrefix).toBe('F-'); expect(defOf('WP-024').codePrefix).toBe('A-'); expect(defOf('WP-004').codePrefix).toBe('C-');
    const risk = defOf('WP-003');
    expect(risk.cols.some((c) => c.l === 'امتیاز ریسک')).toBe(false);
    expect(risk.score).toMatchObject({ low: 7, medium: 14 }); // read from the file's settings sheet
    expect(risk.cols.find((c) => c.k === risk.score!.pKey)!.t).toBe('n15');
    expect(defOf('WP-023').cols.find((c) => c.l.startsWith('اثر'))!.t).toBe('text'); // «اثر (Effect)» in findings is text
    expect(defOf('WP-023').cols.find((c) => c.l === 'وضعیت')!.o).toEqual(['باز', 'در حال اصلاح', 'بسته', 'معوق']);
  });
});

describe('register rows', () => {
  const risk = () => defOf('WP-003');
  const col = (d: RegDef, label: string) => (d.cols.find((c) => c.l === label) ?? d.cols.find((c) => c.l.startsWith(label)))!.k;
  it('score = probability × effect and the level follows the bands (≤7 کم, ≤14 متوسط, else بحرانی)', async () => {
    const d = risk(); const P = d.score!.pKey, I = d.score!.iKey;
    const rows = computedRows(d, validateRegRows(d, [{ [P]: '2', [I]: '3' }, { [P]: '3', [I]: '4' }, { [P]: '۴', [I]: '4' }, { [P]: '5' }]));
    expect(rows.map((r) => [r.code, r.score, r.level])).toEqual([['R-001', '6', 'کم'], ['R-002', '12', 'متوسط'], ['R-003', '16', 'بحرانی'], ['R-004', '', '']]);
  });
  it('validation: unknown column, bad drop-down, bad date, out-of-range number; empty rows dropped; Persian digits accepted', async () => {
    const d = risk(); const P = d.score!.pKey;
    expect(() => validateRegRows(d, [{ zzz: 'x' }])).toThrow(EngineError);
    expect(() => validateRegRows(d, [{ [col(d, 'کفایت')]: 'نامعلوم' }])).toThrow(EngineError);
    expect(() => validateRegRows(d, [{ [col(d, 'تاریخ')]: '1403/13/40' }])).toThrow(EngineError);
    expect(() => validateRegRows(d, [{ [P]: '6' }])).toThrow(EngineError);
    expect(() => validateRegRows(d, Array.from({ length: 201 }, () => ({ [P]: '1' })))).toThrow(EngineError);
    expect(validateRegRows(d, [{}, { [P]: '' }, { [col(d, 'تاریخ')]: '۱۴۰۳/۰۵/۰۲' }])).toEqual([{ [col(d, 'تاریخ')]: '1403/05/02' }]);
  });
  const item = (code: string): EItem => ({
    id: 'i', sectionId: 's', sortOrder: 0, code: null, title: code, subtitle: null, role: null, priority: null, weightGroup: null, controlLevel: 1, legalRef: null,
    sourceTemplateItemId: null, extra: { ...set.modules.find((m) => m.code === code)!.items[0].extra }, plannedDay: 1, plannedDateOverride: null, assigneeId: 'u1', published: true,
    status: 'NOT_DONE', progress: 0, doneDate: null, docs: null, amountRial: null, mismatch: 'NONE', correctiveAction: null, notes: null,
    supervisorApproval: 'PENDING', managerApproval: 'PENDING', riskP: null, riskI: null, riskL: null, riskMethod: null,
  });
  const staff = { userId: 'u1', role: 'STAFF' as const };
  it('saved through the execution engine: stored in the item, approvals reset on change, rejected on items without a register', async () => {
    const it0 = item('WP-003'); const P = risk().score!.pKey;
    const a = applyExecutionUpdate(it0, { reg: [{ [P]: '3' }] }, staff, '1403/05/01');
    expect(JSON.parse(String(a.extra.reg))).toEqual([{ [P]: '3' }]);
    const cleared = applyExecutionUpdate(a, { reg: [] }, staff, '1403/05/01');
    expect('reg' in cleared.extra).toBe(false);
    const approved = { ...a, status: 'DONE' as const, progress: 100, doneDate: '1403/05/01', supervisorApproval: 'APPROVED' as const };
    expect(applyExecutionUpdate(approved, { reg: [{ [P]: '4' }] }, staff, '1403/05/01').supervisorApproval).toBe('PENDING');
    expect(applyExecutionUpdate(approved, { reg: [{ [P]: '3' }] }, staff, '1403/05/01').supervisorApproval).toBe('APPROVED');
    expect(() => applyExecutionUpdate({ ...item('WP-005'), extra: {} }, { reg: [{ x: '1' }] }, staff, '1403/05/01')).toThrow(EngineError);
  });
  it('management summary counts critical risks/findings, open findings, overdue and completed actions per domain', async () => {
    const r = item('WP-003'), f = item('WP-023'), ac = item('WP-024');
    const rd = defOf('WP-003'), fd = defOf('WP-023'), ad = defOf('WP-024');
    r.extra.reg = JSON.stringify([{ [rd.score!.pKey]: '5', [rd.score!.iKey]: '5', [col(rd, 'حوزه')]: 'مالیات' }, { [rd.score!.pKey]: '1', [rd.score!.iKey]: '1', [col(rd, 'حوزه')]: 'مالیات' }]);
    f.extra.reg = JSON.stringify([
      { [col(fd, 'سطح')]: 'بحرانی', [col(fd, 'وضعیت')]: 'باز', [col(fd, 'حوزه')]: 'مالیات' },
      { [col(fd, 'سطح')]: 'کم', [col(fd, 'وضعیت')]: 'بسته', [col(fd, 'حوزه')]: 'مالیات' },
      { [col(fd, 'سطح')]: 'متوسط', [col(fd, 'وضعیت')]: 'معوق', [col(fd, 'حوزه')]: 'هزینه‌ها' }]);
    ac.extra.reg = JSON.stringify([{ [col(ad, 'وضعیت')]: 'تکمیل' }, { [col(ad, 'وضعیت')]: 'معوق' }, { [col(ad, 'وضعیت')]: 'در حال انجام' }, { [col(ad, 'وضعیت')]: 'تکمیل' }]);
    const s = registerSummary([r.extra, f.extra, ac.extra, {}]);
    expect([s.risks, s.criticalRisks, s.findings, s.criticalFindings, s.openFindings, s.actions, s.overdueActions, s.actionsDonePct]).toEqual([2, 1, 3, 1, 2, 4, 1, 50]);
    expect(s.byDomain.find((d) => d.domain === 'مالیات')).toEqual({ domain: 'مالیات', criticalRisks: 1, criticalFindings: 1, openFindings: 1 });
  });
  it('Excel export gets one sheet per filled register and the summary lines', async () => {
    const r = item('WP-003'); const rd = risk();
    r.extra.reg = JSON.stringify([{ [rd.score!.pKey]: '4', [rd.score!.iKey]: '4', [col(rd, 'شرح')]: 'پرداخت بدون فاکتور' }]);
    const sections = [{ id: 's', title: 'WP-003', kind: 'question', sourceCode: null, sortOrder: 0 }];
    const items = evaluateAll([r], '1403/01/01', '1403/05/01');
    const dash = dashboard(items);
    const buf = await buildChecklistWorkbook({ firm: 'f', customer: 'c', dossier: 'd', project: 'p', year: 1403, startDate: '1403/01/01', team: null, today: '1403/05/01', assignees: {} }, sections, items, dash);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as never);
    const sheet = wb.worksheets.find((w) => w.name.includes('WP-003'))!;
    expect(sheet).toBeTruthy();
    const row = sheet.getRow(2).values as unknown[];
    expect(row).toContain('R-001'); expect(row).toContain(16); expect(row).toContain('بحرانی'); expect(row).toContain('پرداخت بدون فاکتور');
  });
});

describe('computed columns (Excel formulas translated at import)', () => {
  let op: ParsedSet;
  beforeAll(async () => { op = await parseAudit('reference/چک_لیست_حسابرسی_عملیاتی.xlsx', 'OPERATIONAL_AUDIT', 'x', 'AUDIT'); });
  const defOp = (code: string) => regDefOf(op.modules.find((m) => m.code === code)!.items[0].extra)!;
  const k = (d: RegDef, label: string) => (d.cols.find((c) => c.l === label) ?? { k: '' }).k;
  const calcOf = (d: RegDef, row: Record<string, string>, label: string) => computedRows(d, [row])[0].calc[k(d, label)];

  it('KPI: deviation, % deviation and status follow the favourable direction and the tolerance from the settings sheet', async () => {
    const d = defOp('OP-006'); const T = k(d, 'هدف'), A = k(d, 'مقدار واقعی'), dir = k(d, 'جهت مطلوب');
    const worse = { [T]: '3', [A]: '4.2', [dir]: 'پایین‌تر بهتر' };
    expect(Number(calcOf(d, worse, 'انحراف'))).toBeCloseTo(1.2, 9);
    expect(Number(calcOf(d, worse, 'درصد انحراف'))).toBeCloseTo(0.4, 6);
    expect(calcOf(d, worse, 'وضعیت')).toBe('خارج از هدف');
    expect(calcOf(d, { [T]: '3', [A]: '2', [dir]: 'پایین‌تر بهتر' }, 'وضعیت')).toBe('مطلوب');
    expect(calcOf(d, { [T]: '100', [A]: '95', [dir]: 'بالاتر بهتر' }, 'وضعیت')).toBe('قابل‌قبول'); // −5% is within the 10% tolerance
    expect(calcOf(d, { [T]: '100', [A]: '120', [dir]: 'بالاتر بهتر' }, 'وضعیت')).toBe('مطلوب');
    expect(calcOf(d, { [T]: '3' }, 'انحراف')).toBe(''); // incomplete rows stay empty
    expect(calcOf(d, { [T]: '0', [A]: '4' }, 'درصد انحراف')).toBe(''); // no division by zero
    expect(calcText(d.cols.find((c) => c.l === 'درصد انحراف')!, '0.4')).toBe('40٪');
  });
  it('waste cost: monthly = count × hours × rate (needs all three), yearly = ×12; payback and priority', async () => {
    const w = defOp('OP-009');
    const row = { [k(w, 'دفعات در ماه')]: '10', [k(w, 'زمان تلف‌شده هر بار (ساعت)')]: '2', [k(w, 'هزینه هر ساعت (ریال)')]: '500000' };
    expect(calcOf(w, row, 'هزینه ماهانه (ریال)')).toBe('10000000');
    expect(calcOf(w, row, 'هزینه سالانه (ریال)')).toBe('120000000');
    expect(calcOf(w, { [k(w, 'دفعات در ماه')]: '10' }, 'هزینه ماهانه (ریال)')).toBe('');
    const c = defOp('OP-029');
    const cb = { [k(c, 'هزینه اجرا (ریال)')]: '600', [k(c, 'صرفه‌جویی سالانه (ریال)')]: '1000' };
    expect(calcOf(c, cb, 'دوره بازگشت (سال)')).toBe('0.6'); expect(Number(calcOf(c, cb, 'دوره بازگشت (ماه)'))).toBeCloseTo(7.2, 9); expect(calcOf(c, cb, 'اولویت')).toBe('بالا');
    expect(calcOf(c, { [k(c, 'هزینه اجرا (ریال)')]: '5000', [k(c, 'صرفه‌جویی سالانه (ریال)')]: '1000' }, 'اولویت')).toBe('پایین');
  });
  it('input rules: numeric columns accept Persian digits and reject text; computed columns cannot be written', async () => {
    const d = defOp('OP-006'); const T = k(d, 'هدف');
    expect(validateRegRows(d, [{ [T]: '۳٫۵' }])).toEqual([{ [T]: '3.5' }]);
    expect(() => validateRegRows(d, [{ [T]: 'زیاد' }])).toThrow(EngineError);
    expect(() => validateRegRows(d, [{ [k(d, 'انحراف')]: '5' }])).toThrow(EngineError);
  });
  it('the evaluator is safe: only the whitelisted functions, no arbitrary code', async () => {
    const { evaluate, parseFormula } = await import('@/lib/engine/formula');
    expect(evaluate('IF(1<2,"a","b")', () => '')).toBe('a');
    expect(evaluate('1/0', () => '')).toBe('');
    expect(evaluate('IFERROR(1/0,7)', () => '')).toBe(7);
    expect(evaluate('"x"&"y"', () => '')).toBe('xy');
    expect(() => parseFormula('EVAL("1")')).toThrow();
    expect(() => parseFormula('process.exit()')).toThrow();
  });
});
