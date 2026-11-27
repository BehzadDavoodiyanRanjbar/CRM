import { describe, it, expect, beforeAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { makeWorld, type World } from './helpers/world';
import * as ct from '@/lib/dal/custom-templates';
import { listSets, loadTplSets } from '@/lib/dal/templates';
import { createChecklist } from '@/lib/dal/checklists';
import { getChecklist } from '@/lib/dal/checklists';
import { DalError } from '@/lib/dal/core';

let w: World;
beforeAll(async () => { w = await makeWorld(); });

describe('firm-written checklists', () => {
  it('parseColumns keeps keys stable and reads select options', async () => {
    const a = ct.parseColumns('پاسخ\nنتیجه | قبول، رد');
    expect(a).toEqual([{ k: 'c1', l: 'پاسخ' }, { k: 'c2', l: 'نتیجه', o: ['قبول', 'رد'] }]);
    const b = ct.parseColumns('نتیجه | قبول، رد\nجدید', a);
    expect(b.map((c) => [c.k, c.l])).toEqual([['c2', 'نتیجه'], ['c3', 'جدید']]);
  });

  it('manager builds a checklist with sections, instructions and columns; it flows into a project snapshot', async () => {
    const m = w.a.manager;
    const { setId } = await ct.createCustomSet(m, { name: 'کنترل داخلی من', category: 'کنترل کیفیت', instructions: 'کلی: دقت کنید' });
    const { moduleId } = await ct.addCustomModule(m, setId, { title: 'بخش یک', instructions: 'دستور بخش' });
    await ct.addCustomItem(m, moduleId, { title: 'آیتم اول', instruction: 'دستور آیتم', columns: 'پاسخ\nنتیجه | قبول، رد' });
    expect(await ct.listCategories(m)).toEqual(['کنترل کیفیت']);
    expect((await listSets(m)).find((s) => s.id === setId)?.itemCount).toBe(1);
    // visible to the firm's supervisor, invisible to firm B
    expect((await listSets(w.a.sup)).some((s) => s.id === setId)).toBe(true);
    expect((await listSets(w.b.manager)).some((s) => s.id === setId)).toBe(false);
    const tpl = (await loadTplSets(m, [setId]))[0];
    expect(tpl.instructions).toBe('کلی: دقت کنید'); expect(tpl.modules[0].instructions).toBe('دستور بخش');
    // snapshot into a fresh project of the same firm
    const { createDossier, createProject } = await import('@/lib/dal/crm');
    const d = await createDossier(m, w.a.customerId, { type: 'TAX', title: 'پرونده دوم' });
    const p = await createProject(m, d.id, { year: 1404, startDate: '1404/01/01', teamId: w.a.teamId });
    await createChecklist(m, p.id, { mode: 'templates', picks: [{ setKey: setId, moduleCode: 'S01' }] });
    const cl = await getChecklist(m, p.id);
    const it = cl.items[0];
    expect(it.title).toBe('آیتم اول');
    expect(it.extra._ins).toBe('دستور آیتم'); expect(it.extra._sins).toBe('دستور بخش'); expect(it.extra._cins).toBe('کلی: دقت کنید');
    expect(JSON.parse(String(it.extra._wp))).toHaveLength(2);
  });

  it('only the manager writes; other firms and imported sets are untouchable', async () => {
    const m = w.a.manager;
    const { setId } = await ct.createCustomSet(m, { name: 'قفل', category: 'x' });
    await expect((async () => await ct.createCustomSet(w.a.sup, { name: 'ز' }))()).rejects.toThrow(DalError);
    await expect((async () => await ct.updateCustomSet(w.b.manager, setId, { name: 'هک' }))()).rejects.toThrow(DalError);
    await expect((async () => await ct.updateCustomSet(m, w.a.taxSetId, { name: 'هک' }))()).rejects.toThrow(DalError);
    await expect((async () => await ct.createCustomSet(m, { name: 'قفل' }))()).rejects.toThrow(/وجود دارد/);
  });

  it('guide files are stored per firm and removable; supervisor request notifies the manager', async () => {
    const m = w.a.manager;
    const { setId } = await ct.createCustomSet(m, { name: 'پیوست', category: 'x' });
    const { moduleId } = await ct.addCustomModule(m, setId, { title: 'ب' });
    const { itemId } = await ct.addCustomItem(m, moduleId, { title: 'آ' });
    await ct.addGuideFile(m, { kind: 'item', id: itemId }, { name: 'راهنما.pdf', bytes: Buffer.from('pdf') });
    await ct.addGuideFile(m, { kind: 'module', id: moduleId }, { name: 'bakhsh.docx', bytes: Buffer.from('doc') });
    const item = await ct.getCustomItem(m, itemId); expect(item.attachments).toHaveLength(1);
    expect(await ct.guideFilesOf(m, setId)).toHaveLength(2);
    await ct.removeGuideFile(m, { kind: 'item', id: itemId }, item.attachments[0].f);
    expect((await ct.getCustomItem(m, itemId)).attachments).toHaveLength(0);
    await expect((async () => await ct.addGuideFile(w.b.manager, { kind: 'item', id: itemId }, { name: 'a.pdf', bytes: Buffer.from('x') }))()).rejects.toThrow(DalError);
    expect((await ct.requestCustomChecklist(w.a.sup, { title: 'چک‌لیست ماده ۱۶۹' })).sent).toBe(1);
    expect((await w.db.select().from(schema.notifications).where(eq(schema.notifications.kind, 'TEMPLATE_REQUEST'))).length).toBeGreaterThan(0);
    await expect((async () => await ct.requestCustomChecklist(w.a.staff, { title: 'x' }))()).rejects.toThrow(DalError);
  });
});
