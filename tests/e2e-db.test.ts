import { beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import { DalError } from '@/lib/dal/core';

let w: World;
beforeAll(async () => { w = await makeWorld(); }, 120000);
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };

describe('end-to-end on the database: firm → customer → tax dossier → project 1403 → team → build → assign → execute → approve → dashboard', () => {
  it('runs the whole flow', async () => {
    const { a } = w;
    const built = await cl.getChecklist(a.sup, a.projectId);               // supervisor of the project's team may build
    expect(built.canEdit).toBe(true);
    expect(built.items.length).toBeGreaterThan(2);
    expect(built.items.every((i) => !i.published)).toBe(true);

    expect((await ex.myInbox(a.staff)).length).toBe(0);                      // nothing published yet
    await cl.updateItem(a.sup, a.projectId, built.items[0].id, { controlLevel: 3 }); // supervisor tunes the control level
    await cl.assignItems(a.sup, a.projectId, {}, a.staff.userId);
    expect(await err(async () => await cl.assignItems(a.sup, a.projectId, {}, a.staff2.userId))).toBe('INVALID'); // not in team
    const pub = (await cl.publishItems(a.sup, a.projectId))!;
    expect(pub.published).toBe(built.items.length);

    const inbox = await ex.myInbox(a.staff);
    expect(inbox.length).toBe(built.items.length);
    const lvl3 = inbox.find((i) => i.id === built.items[0].id)!;
    expect(lvl3.controlLevel).toBe(3);

    await ex.updateExecution(a.staff, lvl3.id, { status: 'DONE' });
    expect((await ex.getItem(a.staff, lvl3.id)).item.qc).toBe('WAITING_SUPERVISOR');
    await ex.setApproval(a.sup, lvl3.id, 'SUPERVISOR', true);
    expect((await ex.getItem(a.sup, lvl3.id)).item.qc).toBe('WAITING_MANAGER');
    expect(await err(async () => await ex.setApproval(a.sup, lvl3.id, 'MANAGER', true))).toBe('FORBIDDEN');
    await ex.setApproval(a.manager, lvl3.id, 'MANAGER', true);
    expect((await ex.getItem(a.manager, lvl3.id)).item.qc).toBe('APPROVED');

    // editing an approved item resets approvals
    await ex.updateExecution(a.staff, lvl3.id, { docs: 'INCOMPLETE' });
    const after = (await ex.getItem(a.staff, lvl3.id)).item;
    expect(after.supervisorApproval).toBe('PENDING');
    expect(after.finalStatus).toBe('NEEDS_DOCS');

    const d = (await ex.projectDashboard(a.manager, a.projectId)).dashboard;
    expect(d.draft).toBe(0);
    expect(d.total).toBeGreaterThan(0);
    // project start 1403/01/01 and "today" 1403/02/12: all open items with planned day <= 42 are overdue
    expect(d.overdue + d.needsDocs + (d.counts?.DONE ?? 0)).toBeGreaterThan(0);
    expect((await ex.teamDashboard(a.manager, a.teamId)).projects.length).toBe(1);
    expect((await ex.customerDashboard(a.manager, a.customerId)).projects.length).toBe(1);

    const buf = await ex.exportProject(a.manager, a.projectId);
    expect(buf.length).toBeGreaterThan(5000);
    expect(buf.subarray(0, 2).toString()).toBe('PK');               // a real xlsx (zip)
  });
});
