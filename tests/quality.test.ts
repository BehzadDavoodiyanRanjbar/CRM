import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import * as q from '@/lib/dal/quality';
import { myNotifications } from '@/lib/dal/notifications';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
let w: World;
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); }, 180000);

describe('independence declarations', () => {
  it('everyone declares for themselves; platform/client cannot', async () => {
    const { a } = w;
    await q.declareIndependence(a.staff, { year: 1403, hasConflict: false });
    const me = await q.myIndependence(a.staff, 1403);
    expect(me.annual).toMatchObject({ hasConflict: false }); expect(me.projects.map((p) => p.id)).toContain(a.projectId); expect(me.projects[0].decl).toBeNull();
    expect((await q.myIndependence(a.staff2, 1403)).annual).toBeNull(); // not shared between people
    expect((await q.myIndependence(a.staff2, 1403)).projects).toEqual([]); // other team's project not listed
  });
  it('project declaration needs access to the project; re-declaring replaces', async () => {
    const { a, b } = w;
    expect(await err(() => q.declareIndependence(a.staff2, { projectId: a.projectId, hasConflict: false }))).toBe('FORBIDDEN');
    expect(await err(() => q.declareIndependence(b.staff, { projectId: a.projectId, hasConflict: false }))).not.toBe('OK');
    await q.declareIndependence(a.staff, { projectId: a.projectId, hasConflict: false });
    await q.declareIndependence(a.staff, { projectId: a.projectId, hasConflict: true, note: 'سهام در شرکت مشتری' });
    const me = await q.myIndependence(a.staff, 1403);
    expect(me.projects[0].decl).toMatchObject({ hasConflict: true, note: 'سهام در شرکت مشتری' });
  });
  it('a conflict needs a description and notifies the manager', async () => {
    const { a } = w;
    expect(await err(() => q.declareIndependence(a.sup, { year: 1403, hasConflict: true, note: '' }))).toBe('INVALID');
    expect(await err(() => q.declareIndependence(a.sup, { year: 12, hasConflict: false }))).toBe('INVALID');
    expect((await myNotifications(a.manager)).some((n) => n.kind === 'INDEPENDENCE_CONFLICT' && n.body.includes('سهام در شرکت مشتری'))).toBe(true);
  });
  it('overview is for the manager only and shows who is missing', async () => {
    const { a, b } = w;
    expect(await err(() => q.independenceOverview(a.sup, 1403))).toBe('FORBIDDEN'); expect(await err(() => q.independenceOverview(a.staff, 1403))).toBe('FORBIDDEN');
    const o = await q.independenceOverview(a.manager, 1403);
    const st = o.rows.find((r) => r.userId === a.staff.userId)!;
    expect(st.annual).toEqual({ hasConflict: false }); expect(st.requiredProjects).toBe(1); expect(st.declaredProjects).toBe(1);
    const sp = o.rows.find((r) => r.userId === a.sup.userId)!; expect(sp.annual).toBeNull(); expect(sp.missingProjects.map((m) => m.id)).toEqual([a.projectId]);
    expect(o.conflicts).toHaveLength(1); expect(o.conflicts[0].user).toContain('staff');
    const ob = await q.independenceOverview(b.manager, 1403); expect(ob.rows.some((r) => r.userId === a.staff.userId)).toBe(false); expect(ob.conflicts).toEqual([]);
  });
});

describe('firm QC checklist', () => {
  it('manager only; validates key and status; improve needs a note', async () => {
    const { a, b } = w;
    expect(await err(() => q.saveQcReview(a.sup, 1403, 'lead.policy', 'OK'))).toBe('FORBIDDEN');
    expect(await err(() => q.saveQcReview(a.manager, 1403, 'nope', 'OK'))).toBe('INVALID'); expect(await err(() => q.saveQcReview(a.manager, 1403, 'lead.policy', 'MAYBE'))).toBe('INVALID');
    expect(await err(() => q.saveQcReview(a.manager, 1403, 'lead.policy', 'IMPROVE', ''))).toBe('INVALID');
    await q.saveQcReview(a.manager, 1403, 'lead.policy', 'OK'); await q.saveQcReview(a.manager, 1403, 'lead.owner', 'IMPROVE', 'تعیین مسئول تا پایان ماه');
    await q.saveQcReview(a.manager, 1403, 'lead.policy', 'OK', 'ابلاغ شد'); // update, not duplicate
    const o = await q.qcOverview(a.manager, 1403);
    expect(o.ok).toBe(1); expect(o.improve).toBe(1); expect(o.pending).toBe(o.total - 2);
    expect(o.groups[0].items[0]).toMatchObject({ status: 'OK', note: 'ابلاغ شد' });
    const ob = await q.qcOverview(b.manager, 1403); expect(ob.ok).toBe(0); // other firm isolated
    expect(o.groups.flatMap((g) => g.items).find((i) => i.key === 'eth.annual')!.auto).toContain('اظهار سالانه');
  });
  it('years are independent', async () => {
    expect((await q.qcOverview(w.a.manager, 1404)).ok).toBe(0);
  });
});
