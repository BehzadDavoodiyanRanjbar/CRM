process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-assist';
import { beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { makeWorld, type World } from './helpers/world';
import * as fs from '@/lib/dal/fin-statements';
import * as as from '@/lib/dal/assistant';
import { checkStatement, DOC_SUGGESTIONS, worst } from '@/lib/assistant';
import { DOSSIER_TYPES } from '@/lib/labels';
import { DalError } from '@/lib/dal/core';
import { schema } from '@/db';
import { eq } from 'drizzle-orm';

let w: World;
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER'; } return 'OK'; };
const csv = (rows: string[][]) => Buffer.from('﻿' + rows.map((r) => r.join(',')).join('\n'), 'utf8');
beforeAll(async () => { w = await makeWorld(); }, 180000);
process.on('exit', () => { try { rmSync('.tmp-uploads-assist', { recursive: true, force: true }); } catch { /* ignore */ } });

const base = { kind: 'TRIAL_BALANCE', periodEnd: '1403/12/29', projectYear: 1403, rowCount: 3, totalDebit: 100, totalCredit: 100, lines: [
  { code: '101', name: 'نقد', debit: 100, credit: null }, { code: '201', name: 'پرداختنی', debit: null, credit: 100 }, { code: '301', name: 'سرمایه', debit: 0, credit: 0 }] };

describe('statement rules (pure)', () => {
  it('clean file has only the zero-row note', () => {
    const f = checkStatement(base); expect(f.map((x) => x.code)).toEqual(['ZERO']); expect(worst(f)).toBe('INFO');
  });
  it('flags unbalanced trial balance (not for other kinds), empty file, wrong year', () => {
    const u = checkStatement({ ...base, totalCredit: 90 }); expect(u[0]).toMatchObject({ level: 'ERROR', code: 'UNBALANCED' }); expect(u[0].message).toContain('۱۰');
    expect(checkStatement({ ...base, kind: 'BALANCE_SHEET', totalCredit: 90 }).some((x) => x.code === 'UNBALANCED')).toBe(false);
    expect(checkStatement({ ...base, rowCount: 0, lines: [] })).toEqual([expect.objectContaining({ code: 'EMPTY', level: 'ERROR' })]);
    expect(checkStatement({ ...base, projectYear: 1404 }).find((x) => x.code === 'PERIOD')!.level).toBe('WARN');
  });
  it('flags duplicate codes, same-code-different-name, negatives, missing codes, duplicate statement', () => {
    const lines = [...base.lines, { code: '101', name: 'نقد', debit: 5, credit: null }, { code: '201', name: 'حساب دیگر', debit: -1, credit: null }, { code: null, name: 'بی‌کد', debit: 1, credit: null }];
    const codes = checkStatement({ ...base, rowCount: lines.length, lines, otherSamePeriod: 1 }).map((x) => x.code);
    expect(codes).toEqual(expect.arrayContaining(['DUP_ROWS', 'DUP_CODE', 'NEGATIVE', 'MISSING_CODE', 'DUP_STATEMENT']));
  });
  it('suggestion lists exist for every dossier type with unique keys and titles', () => {
    for (const t of DOSSIER_TYPES) { const l = DOC_SUGGESTIONS[t]; expect(l.length).toBeGreaterThan(0); expect(new Set(l.map((x) => x.key)).size).toBe(l.length); expect(new Set(l.map((x) => x.title)).size).toBe(l.length); }
  });
});

describe('upload integration', () => {
  it('upload returns findings and shows warnings; stored statement can be re-checked', async () => {
    const { a } = w;
    const bad = csv([['کد حساب', 'عنوان حساب', 'بدهکار', 'بستانکار'], ['101', 'نقد', '1000', ''], ['201', 'پرداختنی', '', '600']]);
    const r = await fs.uploadStatement(a.manager, a.projectId, { kind: 'TRIAL_BALANCE', periodEnd: '1402/12/29' }, { name: 'tb.csv', bytes: bad });
    expect(r.findings.some((f) => f.code === 'UNBALANCED')).toBe(true); expect(r.warnings.some((m) => m.includes('متوازن نیست'))).toBe(true);
    expect(r.findings.some((f) => f.code === 'PERIOD')).toBe(true); // project is 1403, period is 1402
    const again = await fs.statementChecks(a.manager, r.id); expect(again.map((x) => x.code)).toEqual(expect.arrayContaining(['UNBALANCED', 'PERIOD']));
    expect(await err(() => fs.statementChecks(a.staff2, r.id))).toBe('FORBIDDEN'); expect(await err(() => fs.statementChecks(w.b.manager, r.id))).not.toBe('OK');
    const dup = await fs.uploadStatement(a.manager, a.projectId, { kind: 'TRIAL_BALANCE', periodEnd: '1402/12/29' }, { name: 'tb.csv', bytes: bad });
    expect(dup.findings.some((f) => f.code === 'DUP_STATEMENT')).toBe(true);
  });
});

describe('suggested document requests', () => {
  it('needs ticket.manage; creates requests once; marks requested ones', async () => {
    const { a, b } = w;
    expect(await err(() => as.suggestDocRequests(a.staff, a.projectId))).toBe('FORBIDDEN');
    expect(await err(() => as.suggestDocRequests(b.manager, a.projectId))).not.toBe('OK');
    const s = await as.suggestDocRequests(a.sup, a.projectId); expect(s.dossierType).toBe('TAX'); expect(s.items.every((i) => !i.requested)).toBe(true);
    const keys = s.items.slice(0, 2).map((i) => i.key);
    const r = await as.createSuggestedRequests(a.sup, a.projectId, keys, '1403/03/01'); expect(r).toEqual({ made: 2, skipped: 0 });
    const rows = await a.manager.db.select().from(schema.docRequests).where(eq(schema.docRequests.projectId, a.projectId)); expect(rows).toHaveLength(2); expect(rows[0].dueDate).toBe('1403/03/01');
    expect((await as.suggestDocRequests(a.sup, a.projectId)).items.filter((i) => i.requested)).toHaveLength(2);
    expect(await as.createSuggestedRequests(a.sup, a.projectId, keys)).toEqual({ made: 0, skipped: 2 }); // no duplicates
    expect(await err(() => as.createSuggestedRequests(a.sup, a.projectId, []))).toBe('INVALID');
    expect(await err(() => as.createSuggestedRequests(a.sup2, a.projectId, keys))).toBe('FORBIDDEN');
  });
});
