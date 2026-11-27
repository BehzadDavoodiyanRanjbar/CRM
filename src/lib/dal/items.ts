import { and, eq, inArray } from 'drizzle-orm';
import { ZodError } from 'zod';
import { schema } from '@/db';
import type { Db } from '@/db';
import type { EItem, ESection } from '../engine/types';
import { EngineError } from '../engine/edit';
import { DalError } from './core';

const { checklistItems, checklistSections, finRemarks } = schema;
export type ItemRow = typeof checklistItems.$inferSelect;
export type SectionRow = typeof checklistSections.$inferSelect;

export const rowToItem = (r: ItemRow): EItem => ({
  id: r.id, sectionId: r.sectionId, sortOrder: r.sortOrder, code: r.code, title: r.title, subtitle: r.subtitle, role: r.role, priority: r.priority,
  weightGroup: r.weightGroup, controlLevel: r.controlLevel, legalRef: r.legalRef, sourceTemplateItemId: r.sourceTemplateItemId,
  extra: safeJson(r.extraJson), plannedDay: r.plannedDay, plannedDateOverride: r.plannedDateOverride, assigneeId: r.assigneeId, published: r.published,
  status: r.status as EItem['status'], progress: r.progress, doneDate: r.doneDate, docs: r.docs as EItem['docs'], amountRial: r.amountRial,
  mismatch: r.mismatch as EItem['mismatch'], correctiveAction: r.correctiveAction, notes: r.notes,
  supervisorApproval: r.supervisorApproval as EItem['supervisorApproval'], managerApproval: r.managerApproval as EItem['managerApproval'],
  riskP: r.riskP, riskI: r.riskI, riskL: r.riskL, riskMethod: r.riskMethod as EItem['riskMethod'],
});

export const rowToSection = (r: SectionRow): ESection => ({ id: r.id, title: r.title, kind: r.kind, sourceCode: r.sourceCode, sortOrder: r.sortOrder });

function safeJson(s: string): Record<string, string | number> { try { return JSON.parse(s); } catch { return {}; } }

/** Columns written from an engine item. tenantId/checklistId are always supplied by the data layer, never by the engine. */
export const itemValues = (i: EItem) => ({
  sectionId: i.sectionId, sortOrder: i.sortOrder, code: i.code, title: i.title, subtitle: i.subtitle, role: i.role, priority: i.priority,
  weightGroup: i.weightGroup, controlLevel: i.controlLevel, legalRef: i.legalRef, sourceTemplateItemId: i.sourceTemplateItemId,
  extraJson: JSON.stringify(i.extra), plannedDay: i.plannedDay, plannedDateOverride: i.plannedDateOverride, assigneeId: i.assigneeId, published: i.published,
  status: i.status, progress: i.progress, doneDate: i.doneDate, docs: i.docs, amountRial: i.amountRial, mismatch: i.mismatch,
  correctiveAction: i.correctiveAction, notes: i.notes, supervisorApproval: i.supervisorApproval, managerApproval: i.managerApproval,
  riskP: i.riskP, riskI: i.riskI, riskL: i.riskL, riskMethod: i.riskMethod,
});

export const sectionValues = (s: ESection) => ({ title: s.title, kind: s.kind, sourceCode: s.sourceCode, sortOrder: s.sortOrder });

/** Writes only what changed between `before` and `after` (insert / update / delete), all scoped by tenant. */
export async function persistChecklist(
  db: Db, tenantId: string, checklistId: string,
  before: { sections: ESection[]; items: EItem[] }, after: { sections: ESection[]; items: EItem[] },
) {
  const bs = new Map(before.sections.map((s) => [s.id, s])), as = new Map(after.sections.map((s) => [s.id, s]));
  const bi = new Map(before.items.map((i) => [i.id, i])), ai = new Map(after.items.map((i) => [i.id, i]));

  const goneSections = [...bs.keys()].filter((id) => !as.has(id));
  const goneItems = [...bi.keys()].filter((id) => !ai.has(id) && !goneSections.includes(bi.get(id)!.sectionId));
  // SQL Server حذف زنجیره‌ای چندمسیره ندارد: ابتدا وابسته‌ها (ارجاع ایراد مالی)، بعد آیتم‌ها، بعد بخش‌ها.
  const allGone = [...bi.keys()].filter((id) => !ai.has(id));
  for (let i = 0; i < allGone.length; i += 500) await db.update(finRemarks).set({ itemId: null }).where(and(eq(finRemarks.tenantId, tenantId), inArray(finRemarks.itemId, allGone.slice(i, i + 500))));
  for (let i = 0; i < goneSections.length; i += 500) await db.delete(checklistItems).where(and(eq(checklistItems.tenantId, tenantId), eq(checklistItems.checklistId, checklistId), inArray(checklistItems.sectionId, goneSections.slice(i, i + 500))));
  for (let i = 0; i < goneItems.length; i += 500) await db.delete(checklistItems).where(and(eq(checklistItems.tenantId, tenantId), eq(checklistItems.checklistId, checklistId), inArray(checklistItems.id, goneItems.slice(i, i + 500))));
  for (let i = 0; i < goneSections.length; i += 500) await db.delete(checklistSections).where(and(eq(checklistSections.tenantId, tenantId), eq(checklistSections.checklistId, checklistId), inArray(checklistSections.id, goneSections.slice(i, i + 500))));

  for (const s of after.sections) {
    const old = bs.get(s.id);
    if (!old) await db.insert(checklistSections).values({ id: s.id, tenantId, checklistId, ...sectionValues(s) });
    else if (JSON.stringify(sectionValues(old)) !== JSON.stringify(sectionValues(s)))
      await db.update(checklistSections).set(sectionValues(s)).where(and(eq(checklistSections.id, s.id), eq(checklistSections.tenantId, tenantId)));
  }
  for (const i of after.items) {
    const old = bi.get(i.id);
    if (!old) await db.insert(checklistItems).values({ id: i.id, tenantId, checklistId, ...itemValues(i) });
    else if (JSON.stringify(itemValues(old)) !== JSON.stringify(itemValues(i)))
      await db.update(checklistItems).set({ ...itemValues(i), updatedAt: new Date() }).where(and(eq(checklistItems.id, i.id), eq(checklistItems.tenantId, tenantId), eq(checklistItems.checklistId, checklistId)));
  }
}

/** Engine / validation errors → DalError(INVALID) with a Persian message. */
export function asDalError(e: unknown): never {
  if (e instanceof DalError) throw e;
  if (e instanceof EngineError) throw new DalError('INVALID', e.message);
  if (e instanceof ZodError) throw new DalError('INVALID', e.issues[0]?.message ?? 'ورودی نامعتبر است');
  throw e;
}
