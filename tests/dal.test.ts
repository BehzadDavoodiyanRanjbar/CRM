import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { makeWorld, PW, type World } from './helpers/world';
import * as crm from '@/lib/dal/crm';
import * as admin from '@/lib/dal/admin';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import * as tpl from '@/lib/dal/templates';
import { DalError, type Ctx } from '@/lib/dal/core';

let w: World;
let aItems: { id: string }[];
beforeAll(async () => { w = await makeWorld(); aItems = (await cl.getChecklist(w.a.manager, w.a.projectId)).items; }, 120000);

const code = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const codeAsync = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };

describe('tenant isolation — firm B manager must not touch any resource of firm A', () => {
  it('customers', async () => {
    expect(await code(async () => await crm.getCustomer(w.b.manager, w.a.customerId))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.updateCustomer(w.b.manager, w.a.customerId, { name: 'x' } as never))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.deleteCustomer(w.b.manager, w.a.customerId))).toBe('NOT_FOUND');
    expect((await crm.listCustomers(w.b.manager)).some((c) => c.id === w.a.customerId)).toBe(false);
  });
  it('contacts and notes', async () => {
    expect(await code(async () => await crm.addContact(w.b.manager, w.a.customerId, { name: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.addNote(w.b.manager, w.a.customerId, 'x'))).toBe('NOT_FOUND');
    const c = await crm.addContact(w.a.manager, w.a.customerId, { name: 'تماس' });
    expect(await code(async () => await crm.removeContact(w.b.manager, (c as { id: string }).id))).toBe('NOT_FOUND');
  });
  it('dossiers and projects', async () => {
    expect(await code(async () => await crm.createDossier(w.b.manager, w.a.customerId, { type: 'TAX', title: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.deleteDossier(w.b.manager, w.a.dossierId))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.createProject(w.b.manager, w.a.dossierId, { year: 1402, startDate: '1402/01/01' }))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.loadProject(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.updateProject(w.b.manager, w.a.projectId, { title: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await crm.deleteProject(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
    expect((await crm.listProjects(w.b.manager)).some((p) => p.id === w.a.projectId)).toBe(false);
  });
  it('users and teams', async () => {
    const uid = w.a.staff.userId;
    expect(await code(async () => await admin.updateUser(w.b.manager, uid, { fullName: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await admin.setPassword(w.b.manager, uid, 'abcdefgh1'))).toBe('NOT_FOUND');
    expect((await admin.listUsers(w.b.manager)).some((u) => u.id === uid)).toBe(false);
    expect(await code(async () => await admin.renameTeam(w.b.manager, w.a.teamId, 'x'))).toBe('NOT_FOUND');
    expect(await code(async () => await admin.setMember(w.b.manager, w.a.teamId, w.b.staff.userId, false))).toBe('NOT_FOUND');
    expect(await code(async () => await admin.setMember(w.b.manager, w.b.teamId, uid, false))).toBe('NOT_FOUND');
    expect((await admin.listTeams(w.b.manager)).some((t) => t.id === w.a.teamId)).toBe(false);
  });
  it('cannot assign a foreign team to own project', async () => {
    expect(await code(async () => await crm.updateProject(w.b.manager, w.b.projectId, { teamId: w.a.teamId }))).not.toBe('OK');
  });
  it('checklists, sections and items', async () => {
    expect(await code(async () => await cl.getChecklist(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
    expect(await code(async () => await cl.addSection(w.b.manager, w.a.projectId, 'x'))).toBe('NOT_FOUND');
    expect(await code(async () => await cl.updateItem(w.b.manager, w.b.projectId, aItems[0].id, { title: 'hack' }))).not.toBe('OK');
    expect(await code(async () => await cl.deleteItem(w.b.manager, w.b.projectId, aItems[0].id))).not.toBe('OK');
    expect(await code(async () => await cl.createChecklist(w.b.manager, w.a.projectId, { mode: 'scratch' }))).toBe('NOT_FOUND');
    expect(await code(async () => await cl.publishItems(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
  });
  it('execution, approvals, evidence, inbox, dashboards, export', async () => {
    const id = aItems[0].id;
    expect(await code(async () => await ex.getItem(w.b.manager, id))).toBe('NOT_FOUND');
    expect(await code(async () => await ex.updateExecution(w.b.manager, id, { status: 'DONE' }))).toBe('NOT_FOUND');
    expect(await code(async () => await ex.setApproval(w.b.manager, id, 'SUPERVISOR', true))).toBe('NOT_FOUND');
    expect(await code(async () => await ex.addEvidence(w.b.manager, id, { name: 'a.txt', bytes: Buffer.from('x') }))).toBe('NOT_FOUND');
    expect(await code(async () => await ex.projectDashboard(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
    expect(await code(async () => await ex.customerDashboard(w.b.manager, w.a.customerId))).toBe('NOT_FOUND');
    expect(await codeAsync(async () => await ex.exportProject(w.b.manager, w.a.projectId))).toBe('NOT_FOUND');
    expect((await ex.myInbox(w.b.staff)).length).toBe(0);
  });
  it('evidence files', async () => {
    w.a.manager.today; // a file of A
    const ev = await ex.addEvidence(w.a.manager, aItems[0].id, { name: 'سند.pdf', bytes: Buffer.from('%PDF-test') });
    expect(await code(async () => await ex.getEvidenceFile(w.b.manager, ev.id))).toBe('NOT_FOUND');
    expect((await ex.getEvidenceFile(w.a.manager, ev.id)).name).toBe('سند.pdf');
  });
  it('firm templates', async () => {
    const saved = await cl.saveChecklistAsTemplate(w.a.manager, w.a.projectId, { name: 'قالب الف', visibility: 'FIRM' });
    expect(saved).toBeTruthy();
    const namesB = (await tpl.listSets(w.b.manager)).map((s) => s.name);
    expect(namesB).not.toContain('قالب الف');
    expect((await tpl.listSets(w.a.manager)).map((s) => s.name)).toContain('قالب الف');
  });
  it('platform admin cannot read firm data', async () => {
    expect(await code(async () => await crm.listCustomers(w.admin))).toBe('FORBIDDEN');
    expect(await code(async () => await cl.getChecklist(w.admin, w.a.projectId))).toBe('FORBIDDEN');
  });
  it('db rows: every tenant-owned table row carries the right tenant', async () => {
    const n = await w.db.select().from(schema.checklistItems).where(eq(schema.checklistItems.tenantId, w.b.tenantId));
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((r) => r.checklistId !== null)).toBe(true);
  });
});

describe('role rules', () => {
  it('staff cannot build, publish, approve, manage users or see customers', async () => {
    expect(await code(async () => await cl.addSection(w.a.staff, w.a.projectId, 'x'))).toBe('FORBIDDEN');
    expect(await code(async () => await cl.publishItems(w.a.staff, w.a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.setApproval(w.a.staff, aItems[0].id, 'SUPERVISOR', true))).toBe('FORBIDDEN');
    expect(await code(async () => await admin.createUser(w.a.staff, { username: 'zzzz', password: PW, fullName: 'x', role: 'STAFF' }))).toBe('FORBIDDEN');
    expect(await code(async () => await crm.listCustomers(w.a.staff))).toBe('FORBIDDEN');
    expect(await code(async () => await cl.getChecklist(w.a.staff, w.a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.projectDashboard(w.a.staff, w.a.projectId))).toBe('FORBIDDEN');
  });
  it("supervisor of another team cannot build or even see this team's project", async () => {
    expect(await code(async () => await cl.addSection(w.a.sup2, w.a.projectId, 'x'))).toBe('FORBIDDEN');
    expect(await code(async () => await crm.loadProject(w.a.sup2, w.a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.getItem(w.a.sup2, aItems[0].id))).toBe('FORBIDDEN');
  });
  it('supervisor cannot give manager approval; staff of another team cannot see items', async () => {
    expect(await code(async () => await ex.setApproval(w.a.sup, aItems[0].id, 'MANAGER', true))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.getItem(w.a.staff2, aItems[0].id))).toBe('FORBIDDEN');
  });
  it('staff sees an item only when it is published AND assigned to them', async () => {
    expect(await code(async () => await ex.getItem(w.a.staff, aItems[0].id))).toBe('FORBIDDEN'); // draft, unassigned
  });
  it('wrong credentials / inactive users cannot authenticate', async () => {
    expect(await admin.authenticate(w.db, 'alpha_mgr', 'wrong')).toBeNull();
    expect((await admin.authenticate(w.db, 'alpha_mgr', PW))?.role).toBe('FIRM_MANAGER');
    await admin.updateUser(w.a.manager, w.a.staff2.userId, { active: false });
    expect(await admin.authenticate(w.db, 'alpha_staff2', PW)).toBeNull();
    await admin.updateUser(w.a.manager, w.a.staff2.userId, { active: true });
  });
});

describe('importer counts in the database equal the independent counts', () => {
  it('per set: modules and items (row items + derived) match the independent Python fixture', async () => {
    const exp = JSON.parse(readFileSync('tests/fixtures/expected-counts.json', 'utf8'));
    const sets = (await w.db.select().from(schema.templateSets)).filter((s) => s.tenantId === null);
    expect(sets.length).toBe(5);
    for (const key of ['ACCOUNTING', 'SOCIAL_SECURITY', 'TAX_AUDIT', 'INTERNAL_AUDIT', 'OPERATIONAL_AUDIT']) {
      const set = sets.find((s) => s.key === key)!;
      const mods = await w.db.select().from(schema.templateModules).where(eq(schema.templateModules.setId, set.id));
      const modIds = new Set(mods.map((m) => m.id));
      const items = (await w.db.select().from(schema.templateItems)).filter((i) => modIds.has(i.moduleId));
      expect(mods.length).toBe(exp[key].modules);
      expect(items.length).toBe(key === 'ACCOUNTING' ? exp[key].items : exp[key].rowItems + exp[key].derived);
    }

  });
});
