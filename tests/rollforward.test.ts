import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import * as tm from '@/lib/dal/time';
import { rollForward, compareWithPrevious } from '@/lib/dal/rollforward';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48);
let w: World; let items: string[] = []; let nextId = '';
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };

beforeAll(async () => {
  w = await makeWorld(); const { a } = w;
  const built = await cl.getChecklist(a.sup, a.projectId); items = built.items.slice(0, 4).map((i) => i.id);
  await cl.assignItems(a.sup, a.projectId, {}, a.staff.userId); await cl.publishItems(a.sup, a.projectId);
  await ex.updateExecution(a.staff, items[0], { status: 'DONE', mismatch: 'MAJOR', amountRial: 5_000_000, correctiveAction: 'اصلاح', notes: 'یادداشت' });
  await ex.updateExecution(a.staff, items[1], { status: 'DONE', mismatch: 'MINOR', amountRial: 1_000_000, correctiveAction: 'اصلاح' });
  await ex.updateExecution(a.staff, items[2], { status: 'DONE' });
  await tm.setBudget(a.manager, a.projectId, '30'); await tm.setAllocation(a.manager, a.projectId, a.staff.userId, '10');
}, 180000);

describe('roll forward', () => {
  it('only a project writer can roll; staff and supervisor cannot', async () => {
    expect(await err(() => rollForward(w.a.staff, w.a.projectId))).toBe('FORBIDDEN');
    expect(await err(() => rollForward(w.a.sup, w.a.projectId))).toBe('FORBIDDEN');
    expect(await err(() => rollForward(w.b.manager, w.a.projectId))).not.toBe('OK');
    expect(await err(() => rollForward(w.a.manager, w.a.projectId, { year: 1403 }))).toBe('INVALID');
  });
  it('creates next-year project with reset checklist, same team, budget and plan', async () => {
    const { a } = w;
    const r = await rollForward(a.manager, a.projectId, { keepAssignees: true }); nextId = r.projectId;
    expect(r.year).toBe(1404); expect(r.items).toBeGreaterThan(3);
    const prev = await cl.getChecklist(a.manager, a.projectId); const cur = await cl.getChecklist(a.manager, nextId);
    expect(cur.items.length).toBe(prev.items.length);
    expect(cur.items.every((i) => i.status === 'NOT_DONE' && i.mismatch === 'NONE' && i.amountRial === null && i.notes === null && !i.published)).toBe(true);
    expect(cur.items.some((i) => i.assigneeId === a.staff.userId)).toBe(true); // assignee kept (still in team)
    const v = await tm.projectTime(a.manager, nextId); expect(v.budgetMinutes).toBe(1800); expect(v.plannedMinutes).toBe(600); expect(v.actualMinutes).toBe(0);
    // original untouched
    expect((await cl.getChecklist(a.manager, a.projectId)).items.find((i) => i.id === items[0])!.status).toBe('DONE');
  });
  it('rolling again to the same year conflicts and leaves no half-made project', async () => {
    const { a } = w;
    expect(await err(() => rollForward(a.manager, a.projectId))).toBe('CONFLICT');
  });
  it('can drop assignees', async () => {
    const { a } = w;
    const r = await rollForward(a.manager, a.projectId, { year: 1405, keepAssignees: false });
    expect((await cl.getChecklist(a.manager, r.projectId)).items.every((i) => i.assigneeId === null)).toBe(true);
  });
});

describe('comparison with previous year', () => {
  it('flags repeated, new and resolved', async () => {
    const { a } = w;
    const cur = await cl.getChecklist(a.manager, nextId);
    const byOld = (oldId: string) => { const o = (items.indexOf(oldId)); return cur.items[o]; };
    await cl.assignItems(a.manager, nextId, {}, a.staff.userId); await cl.publishItems(a.manager, nextId);
    await ex.updateExecution(a.staff, byOld(items[0]).id, { status: 'DONE', mismatch: 'MAJOR', amountRial: 7_000_000, correctiveAction: 'x' }); // repeated
    await ex.updateExecution(a.staff, byOld(items[1]).id, { status: 'DONE' });                                                                 // resolved
    await ex.updateExecution(a.staff, byOld(items[2]).id, { status: 'DONE', mismatch: 'MINOR', amountRial: 10, correctiveAction: 'x' });     // new
    const r = (await compareWithPrevious(a.manager, nextId))!;
    expect(r.prevYear).toBe(1403); expect(r.repeated).toBe(1); expect(r.resolved).toBe(1); expect(r.fresh).toBe(1);
    expect(r.rows.find((x) => x.change === 'REPEATED')!.cur.amountRial).toBe(7_000_000);
    expect(r.rows.every((x) => x.change !== 'SAME')).toBe(true);
  });
  it('first-year project has nothing to compare; staff cannot see it', async () => {
    expect(await compareWithPrevious(w.a.manager, w.a.projectId)).toBeNull();
    expect(await err(() => compareWithPrevious(w.a.staff, nextId))).toBe('FORBIDDEN');
  });
});
