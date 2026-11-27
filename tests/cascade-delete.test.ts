process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-casc';
import { describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { makeWorld } from './helpers/world';
import { schema } from '@/db';
import * as crm from '@/lib/dal/crm';
import * as fs from '@/lib/dal/fin-statements';
import { createContract } from '@/lib/dal/contracts';
import { createRequest } from '@/lib/dal/support';
process.on('exit', () => { try { rmSync('.tmp-uploads-casc', { recursive: true, force: true }); } catch { /* ignore */ } });

const TB = Buffer.from('کد حساب,عنوان حساب,بدهکار,بستانکار\n101,بانک,100,\n201,وام,,100\n', 'utf8');
async function seed() {
  const w = await makeWorld(); const { manager, customerId, projectId } = w.a;
  const st = await fs.uploadStatement(manager, projectId, { kind: 'TRIAL_BALANCE', periodEnd: '1403/12/29', software: 'x' }, { name: 'tb.csv', bytes: TB });
  const item = (await w.db.select().from(schema.checklistItems).where(eq(schema.checklistItems.tenantId, w.a.tenantId)))[0];
  await fs.addRemark(manager, st.id, { text: 'ایراد', itemId: item?.id });
  await createContract(manager, { customerId, projectId, title: 'قرارداد', startDate: '1403/01/01', status: 'ACTIVE', amount: '1000' });
  await createRequest(manager, customerId, { title: 'مدرک', projectId });
  return w;
}
const count = async (w: Awaited<ReturnType<typeof makeWorld>>, t: typeof schema.contracts) => (await w.db.select().from(t)).length;

describe('deleting parents works with no-action foreign keys (SQL Server rules)', () => {
  it('project delete detaches contracts/requests and removes statements', async () => {
    const w = await seed(); const { manager, projectId } = w.a;
    await crm.deleteProject(manager, projectId);
    expect((await w.db.select().from(schema.projects).where(eq(schema.projects.id, projectId))).length).toBe(0);
    expect((await w.db.select().from(schema.finStatements).where(eq(schema.finStatements.projectId, projectId))).length).toBe(0);
    expect(await count(w, schema.contracts)).toBeGreaterThan(0);
  });
  it('dossier delete works', async () => { const w = await seed(); await crm.deleteDossier(w.a.manager, w.a.dossierId); expect((await w.db.select().from(schema.finStatements)).length).toBe(0); });
  it('customer delete removes everything of that customer only', async () => {
    const w = await seed(); const other = (await w.db.select().from(schema.customers).where(eq(schema.customers.tenantId, w.b.tenantId))).length;
    await crm.deleteCustomer(w.a.manager, w.a.customerId);
    expect((await w.db.select().from(schema.contracts)).filter((c) => c.customerId === w.a.customerId).length).toBe(0);
    expect((await w.db.select().from(schema.customers).where(eq(schema.customers.tenantId, w.b.tenantId))).length).toBe(other);
  });
  it('statement delete with remarks works', async () => {
    const w = await seed(); const l = await fs.listStatements(w.a.manager, w.a.projectId);
    for (const s of l) await fs.deleteStatement(w.a.manager, s.id);
    expect((await w.db.select().from(schema.finRemarks)).length).toBe(0);
  });
});
