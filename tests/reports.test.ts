process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-reports';

import { beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { makeWorld, TODAY, type World } from './helpers/world';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import { buildReport, REPORTS, reportFilterOptions } from '@/lib/dal/reports';
import { DalError } from '@/lib/dal/core';

let w: World;
const code = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };

beforeAll(async () => {
  w = await makeWorld();
  const { a } = w;
  await cl.assignItems(a.manager, a.projectId, {} as never, a.staff.userId);
  await cl.publishItems(a.manager, a.projectId);
  const items = (await ex.projectDashboard(a.manager, a.projectId)).items;
  await ex.updateExecution(a.staff, items[0].id, { status: 'DONE', docs: 'COMPLETE' });
  await ex.updateExecution(a.staff, items[1].id, { mismatch: 'MAJOR', amountRial: 5_000_000, correctiveAction: 'اصلاح سند' });
  await ex.updateExecution(a.manager, items[2].id, { status: 'DONE', docs: 'COMPLETE' });
});
afterAllCleanup();
function afterAllCleanup() { process.on('exit', () => { try { rmSync('.tmp-uploads-reports', { recursive: true, force: true }); } catch { /* ignore */ } }); }

describe('reports', () => {
  it('every catalogue report builds for the manager and has consistent columns', async () => {
    expect(REPORTS.length).toBe(9);
    for (const r of REPORTS) {
      const t = await buildReport(w.a.manager, r.key);
      expect(t.title).toBe(r.title);
      expect(t.today).toBe(TODAY);
      for (const row of t.rows) for (const k of Object.keys(row)) expect(t.columns.some((c) => c.key === k), `${r.key}.${k}`).toBe(true);
    }
  });
  it('project report totals equal the project dashboard; mismatch report lists the flagged item with its amount', async () => {
    const d = (await ex.projectDashboard(w.a.manager, w.a.projectId)).dashboard;
    const p = await buildReport(w.a.manager, 'projects');
    expect(p.rows.length).toBe(1);
    expect(p.rows[0]).toMatchObject({ total: d.total, done: d.done, overdue: d.overdue });
    expect(p.totals).toMatchObject({ total: d.total, done: d.done });
    const m = await buildReport(w.a.manager, 'mismatch');
    expect(m.rows.some((r) => r.amount === 5_000_000 && r.action === 'اصلاح سند')).toBe(true);
    expect(m.totals!.amount).toBe(5_000_000);
  });
  it('staff report counts the assignee; approvals report lists only items waiting for approval', async () => {
    const s = await buildReport(w.a.manager, 'staff');
    const row = s.rows.find((r) => String(r.name).includes('staff alpha'))!;
    expect(row.done).toBe(2);
    const ap = await buildReport(w.a.manager, 'approvals');
    expect(ap.rows.every((r) => String(r.waiting).includes('در انتظار'))).toBe(true);
  });
  it('filters: a year or customer with no projects gives empty rows', async () => {
    expect((await buildReport(w.a.manager, 'projects', { year: 1390 })).rows.length).toBe(0);
    expect((await buildReport(w.a.manager, 'projects', { customerId: 'nope' })).rows.length).toBe(0);
    expect((await buildReport(w.a.manager, 'projects', { year: 1403 })).rows.length).toBe(1);
  });
  it('access: staff are refused; a supervisor of another team sees no project of this team; firm B never sees firm A', async () => {
    expect(await code(async () => await buildReport(w.a.staff, 'projects'))).toBe('FORBIDDEN');
    expect(await code(async () => await reportFilterOptions(w.a.staff))).toBe('FORBIDDEN');
    expect((await buildReport(w.a.sup, 'projects')).rows.length).toBe(1);
    expect((await buildReport(w.a.sup2, 'projects')).rows.length).toBe(0);
    expect((await buildReport(w.a.sup2, 'customers')).rows.length).toBe(0);
    const b = await buildReport(w.b.manager, 'projects');
    expect(b.rows.every((r) => r.customer === 'شرکت نمونه beta')).toBe(true);
    expect(await code(async () => await buildReport(w.a.manager, 'nope'))).toBe('NOT_FOUND');
    expect(await code(async () => await buildReport(w.admin, 'projects'))).toBe('FORBIDDEN');
  });
});
