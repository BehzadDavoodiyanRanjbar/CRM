process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-fin';
import { beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { makeWorld, type World } from './helpers/world';
import * as fs from '@/lib/dal/fin-statements';
import { createClientUser } from '@/lib/dal/portal';
import { DalError, type Ctx } from '@/lib/dal/core';
import { parseFinancialFile, parseNumber, compareLines } from '@/lib/fin-import';
import { authenticate } from '@/lib/dal/admin';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); });
process.on('exit', () => { try { rmSync('.tmp-uploads-fin', { recursive: true, force: true }); } catch { /* ignore */ } });

const csv = (rows: string[][]) => Buffer.from('﻿' + rows.map((r) => r.join(',')).join('\n'), 'utf8');
const TB1 = csv([['کد حساب', 'عنوان حساب', 'بدهکار', 'بستانکار'], ['۱۰۱', 'موجودی نقد', '۱٬۰۰۰٬۰۰۰', ''], ['۲۰۱', 'حساب‌های پرداختنی', '', '۶۰۰٬۰۰۰'], ['۳۰۱', 'سرمایه', '', '۴۰۰٬۰۰۰'], ['', 'جمع', '۱٬۰۰۰٬۰۰۰', '۱٬۰۰۰٬۰۰۰']]);
const TB2 = csv([['کد حساب', 'عنوان حساب', 'بدهکار', 'بستانکار'], ['101', 'موجودی نقد', '1500000', ''], ['201', 'حساب‌های پرداختنی', '', '600000'], ['301', 'سرمایه', '', '400000'], ['401', 'درآمد', '', '500000']]);
const input = (periodEnd: string) => ({ kind: 'TRIAL_BALANCE', periodEnd, software: 'هلو' });

describe('financial file parsing', () => {
  it('parses numbers in Persian formats', async () => {
    expect(parseNumber('۱٬۲۳۴٬۵۶۷')).toBe(1234567); expect(parseNumber('(500)')).toBe(-500); expect(parseNumber('250-')).toBe(-250); expect(parseNumber('')).toBeNull(); expect(parseNumber('abc')).toBeNull(); expect(parseNumber(12.6)).toBe(13);
  });
  it('reads a CSV trial balance, skips the total row and keeps its totals', async () => {
    const p = await parseFinancialFile(TB1, 'tb.csv');
    expect(p.rows.map((r) => [r.code, r.amount])).toEqual([['101', 1_000_000], ['201', -600_000], ['301', -400_000]]);
    expect(p.totalDebit).toBe(1_000_000); expect(p.totalCredit).toBe(1_000_000);
  });
  it('reads xlsx with title rows, multiple column groups (uses closing balance) and an amount-only layout', async () => {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('تراز');
    ws.addRow(['شرکت نمونه']); ws.addRow([]);
    ws.addRow(['کد', 'نام حساب', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار']);
    ws.addRow(['1', 'بانک', 900, 100, 800, 0]); ws.addRow(['2', 'وام', 0, 300, 0, 300]);
    const p = await parseFinancialFile(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx');
    expect(p.rows.map((r) => r.amount)).toEqual([800, -300]);
    const wb2 = new ExcelJS.Workbook(); const w2 = wb2.addWorksheet('s'); w2.addRow(['شرح', 'مبلغ']); w2.addRow(['فروش', 5000]); w2.addRow(['هزینه', -2000]);
    const p2 = await parseFinancialFile(Buffer.from(await wb2.xlsx.writeBuffer()), 'is.xlsx');
    expect(p2.rows.map((r) => r.amount)).toEqual([5000, -2000]);
  });
  it('rejects unknown layouts and formats clearly', async () => {
    await expect(parseFinancialFile(csv([['a', 'b'], ['1', '2']]), 'x.csv')).rejects.toThrow('سرستون');
    await expect(parseFinancialFile(Buffer.from('x'), 'x.pdf')).rejects.toThrow('xlsx');
  });
  it('compares periods and flags new, removed and big changes', async () => {
    const r = compareLines([{ code: '1', name: 'a', amount: 150 }, { code: '2', name: 'b', amount: 100 }, { code: '4', name: 'd', amount: 5 }], [{ code: '1', name: 'a', amount: 100 }, { code: '2', name: 'b', amount: 100 }, { code: '3', name: 'c', amount: 7 }]);
    const f = Object.fromEntries(r.map((x) => [x.code, x.flag]));
    expect(f).toEqual({ 1: 'BIG', 2: null, 4: 'NEW', 3: 'REMOVED' });
  });
});

describe('statements: access, comparison, remarks', () => {
  let s1 = '', s2 = '';
  it('uploads for staff of the project team; other team and other firm are blocked', async () => {
    const { staff, staff2, manager, projectId } = w.a;
    const r1 = await fs.uploadStatement(staff, projectId, input('۱۴۰۲/۱۲/۲۹'), { name: 'tb.csv', bytes: TB1 }); s1 = r1.id; expect(r1.rows).toBe(3);
    s2 = (await fs.uploadStatement(manager, projectId, input('1403/12/29'), { name: 'tb2.csv', bytes: TB2 })).id;
    expect(await codeOf(async () => await fs.uploadStatement(staff2, projectId, input('1403/01/01'), { name: 'tb.csv', bytes: TB1 }))).toBe('FORBIDDEN');
    expect(await codeOf(async () => await fs.listStatements(staff2, projectId))).toBe('FORBIDDEN');
    expect(await codeOf(async () => await fs.getStatement(w.b.manager, s1))).toBe('NOT_FOUND');
    expect((await fs.listStatements(w.a.sup, projectId)).length).toBe(2);
    expect(await codeOf(async () => await fs.uploadStatement(manager, projectId, { kind: 'X', periodEnd: '1403/01/01' }, { name: 'tb.csv', bytes: TB1 }))).toMatch(/INVALID/);
    expect(await codeOf(async () => await fs.uploadStatement(manager, projectId, input('1403/01/01'), { name: 'bad.csv', bytes: Buffer.from('a,b\n1,2') }))).toBe('INVALID');
  });
  it('shows balance check and comparison', async () => {
    const d = await fs.getStatement(w.a.manager, s2, s1);
    expect(d.statement.balanced).toBe(true);
    expect(d.compare!.rows.find((x) => x.code === '101')!.flag).toBe('BIG');
    expect(d.compare!.rows.find((x) => x.code === '401')!.flag).toBe('NEW');
    expect((await fs.getStatement(w.a.manager, s1)).statement.balanced).toBe(true);
  });
  it('records remarks tied to a line and a checklist item; only supervisors resolve/delete', async () => {
    const { staff, sup, manager, projectId } = w.a;
    const line = (await fs.getStatement(manager, s2)).lines[0]; const item = (await fs.projectItemOptions(manager, projectId))[0];
    const id = await fs.addRemark(staff, s2, { lineId: line.id, itemId: item.id, text: 'مانده نقد با گردش بانک نمی‌خواند' });
    expect((await fs.listRemarks(manager, s2))[0]).toMatchObject({ text: expect.any(String), status: 'OPEN', itemId: item.id });
    expect(await codeOf(async () => await fs.setRemarkStatus(staff, id, 'RESOLVED'))).toBe('FORBIDDEN');
    await fs.setRemarkStatus(sup, id, 'RESOLVED'); expect((await fs.listRemarks(sup, s2))[0].status).toBe('RESOLVED');
    expect(await codeOf(async () => await fs.addRemark(manager, s2, { itemId: 'nope', text: 'x' }))).toBe('INVALID');
    expect(await codeOf(async () => await fs.deleteStatement(staff, s2))).toBe('FORBIDDEN');
    await fs.deleteStatement(sup, s2); expect((await fs.listStatements(sup, projectId)).length).toBe(1);
  });
  it('client uploads only to own projects and cannot use staff functions', async () => {
    const { manager, customerId, projectId } = w.a; const db = w.db;
    await createClientUser(manager, customerId, { username: 'fin_client', password: 'Passw0rd!x', fullName: 'مشتری' });
    const u = (await authenticate(db, 'fin_client', 'Passw0rd!x'))!; const c: Ctx = { db, userId: u.id, role: 'CLIENT', tenantId: manager.tenantId, customerId, today: manager.today };
    const r = await fs.clientUploadStatement(c, projectId, input('1403/06/31'), { name: 'tb.csv', bytes: TB1 });
    expect((await fs.clientListStatements(c, projectId)).length).toBe(2);
    expect((await fs.listStatements(manager, projectId)).find((x) => x.id === r.id)!.byClient).toBe(true);
    expect(await codeOf(async () => await fs.listStatements(c, projectId))).toBe('FORBIDDEN');
    expect(await codeOf(async () => await fs.getStatement(c, r.id))).toBe('FORBIDDEN');
    expect(await codeOf(async () => await fs.clientUploadStatement(c, w.b.projectId, input('1403/06/31'), { name: 'tb.csv', bytes: TB1 }))).toBe('NOT_FOUND');
  });
});

describe('upload links', () => {
  it('creates, accepts public uploads, and stops when revoked, expired or used up', async () => {
    const { sup, staff, manager, projectId } = w.a; const db = w.db;
    expect(await codeOf(async () => await fs.createUploadLink(staff, projectId, { days: 7 }))).toBe('FORBIDDEN');
    expect(await codeOf(async () => await fs.createUploadLink(sup, projectId, { days: 5 }))).toBe('INVALID');
    expect(await codeOf(async () => await fs.createUploadLink(w.b.manager, projectId, { days: 7 }))).toBe('NOT_FOUND');
    const token = await fs.createUploadLink(sup, projectId, { days: 7, note: 'برای مشتری' });
    expect((await fs.publicLinkInfo(db, token)).customer).toContain('شرکت نمونه');
    const before = (await fs.listStatements(manager, projectId)).length;
    const r = await fs.publicLinkUpload(db, token, input('1403/09/30'), { name: 'tb.csv', bytes: TB1 });
    expect(r.rows).toBe(3); expect((await fs.listStatements(manager, projectId)).length).toBe(before + 1);
    expect((await fs.listStatements(manager, projectId)).find((x) => x.id === r.id)!.byClient).toBe(true);
    expect((await fs.listUploadLinks(sup, projectId))[0]).toMatchObject({ used: 1, state: 'ACTIVE' });
    expect(await codeOf(async () => await fs.publicLinkUpload(db, token, input('1403/09/30'), { name: 'bad.csv', bytes: Buffer.from('a,b\n1,2') }))).toBe('INVALID');
    expect((await fs.listUploadLinks(sup, projectId))[0].used).toBe(1); // failed uploads are not counted
    expect(await codeOf(async () => await fs.publicLinkInfo(db, 'junk'))).toBe('NOT_FOUND');
    // expiry
    const { uploadLinks } = (await import('@/db')).schema; const { eq } = await import('drizzle-orm');
    await db.update(uploadLinks).set({ expiresAt: Date.now() - 1000 }).where(eq(uploadLinks.token, token));
    expect(await codeOf(async () => await fs.publicLinkInfo(db, token))).toBe('NOT_FOUND');
    // used up
    const t2 = await fs.createUploadLink(manager, projectId, { days: 3 });
    await db.update(uploadLinks).set({ usedCount: 10 }).where(eq(uploadLinks.token, t2));
    expect(await codeOf(async () => await fs.publicLinkUpload(db, t2, input('1403/09/30'), { name: 'tb.csv', bytes: TB1 }))).toBe('NOT_FOUND');
    // revoke: only the owning firm's supervisors/managers
    const t3 = await fs.createUploadLink(manager, projectId, { days: 3 }); const id3 = (await fs.listUploadLinks(manager, projectId)).find((l) => l.token === t3)!.id;
    expect(await codeOf(async () => await fs.revokeUploadLink(w.b.manager, id3))).toBe('NOT_FOUND');
    await fs.revokeUploadLink(sup, id3);
    expect(await codeOf(async () => await fs.publicLinkInfo(db, t3))).toBe('NOT_FOUND');
  });
});

describe('report header and summary', () => {
  it('gives firm, preparer, filter text and KPI cards', async () => {
    const { buildReport, reportHeader, reportSummary } = await import('@/lib/dal/reports');
    const h = await reportHeader(w.a.manager, { year: 1403 }); expect(h.firm).toContain('موسسه'); expect(h.preparedBy).toContain('مدیر'); expect(h.filterText).toBe('سال 1403');
    expect((await reportHeader(w.a.manager, {})).filterText).toContain('بدون فیلتر');
    const s = reportSummary(await buildReport(w.a.manager, 'projects')); expect(s.count).toBeGreaterThan(0); expect(s.cards.length).toBeGreaterThan(0);
    await expect(reportHeader(w.a.staff, {})).rejects.toThrow();
  });
});
