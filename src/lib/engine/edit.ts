import { randomUUID } from 'node:crypto';
import type { EItem, ESection, IdFn } from './types';
import { planningPatch, type PlanningPatch } from './validation';

export class EngineError extends Error {}

const renumber = <T extends { sortOrder: number }>(arr: T[]): T[] => arr.map((x, i) => ({ ...x, sortOrder: i }));

export function addSection(sections: ESection[], title: string, makeId: IdFn = randomUUID): ESection[] {
  const t = title.trim();
  if (!t) throw new EngineError('عنوان بخش لازم است');
  return [...sections, { id: makeId(), title: t, kind: 'custom', sourceCode: null, sortOrder: sections.length }];
}

export function renameSection(sections: ESection[], id: string, title: string): ESection[] {
  const t = title.trim();
  if (!t) throw new EngineError('عنوان بخش لازم است');
  if (!sections.some((s) => s.id === id)) throw new EngineError('بخش پیدا نشد');
  return sections.map((s) => (s.id === id ? { ...s, title: t } : s));
}

/** Deleting a section deletes its items (the caller shows a confirmation first). */
export function deleteSection(sections: ESection[], items: EItem[], id: string) {
  if (!sections.some((s) => s.id === id)) throw new EngineError('بخش پیدا نشد');
  return { sections: renumber(sections.filter((s) => s.id !== id)), items: items.filter((i) => i.sectionId !== id) };
}

export function reorderSections(sections: ESection[], orderedIds: string[]): ESection[] {
  if (orderedIds.length !== sections.length || new Set(orderedIds).size !== sections.length || !sections.every((s) => orderedIds.includes(s.id)))
    throw new EngineError('ترتیب بخش‌ها نامعتبر است');
  return orderedIds.map((id, i) => ({ ...sections.find((s) => s.id === id)!, sortOrder: i }));
}

export function addItem(items: EItem[], sectionId: string, fields: PlanningPatch & { title: string }, makeId: IdFn = randomUUID): EItem[] {
  const f = planningPatch.parse(fields);
  if (!f.title) throw new EngineError('عنوان لازم است');
  const order = items.filter((i) => i.sectionId === sectionId).length;
  const item: EItem = {
    id: makeId(), sectionId, sortOrder: order, code: null, title: f.title, subtitle: f.subtitle ?? null, role: f.role ?? null,
    priority: f.priority ?? null, weightGroup: f.weightGroup ?? null, controlLevel: f.controlLevel ?? 1, legalRef: f.legalRef ?? null,
    sourceTemplateItemId: null, extra: {}, plannedDay: f.plannedDay ?? null, plannedDateOverride: f.plannedDateOverride ?? null,
    assigneeId: null, published: false, status: 'NOT_DONE', progress: 0, doneDate: null, docs: null, amountRial: null,
    mismatch: 'NONE', correctiveAction: null, notes: null, supervisorApproval: 'PENDING', managerApproval: 'PENDING',
    riskP: f.riskP ?? null, riskI: f.riskI ?? null, riskL: f.riskL ?? null, riskMethod: null,
  };
  return [...items, item];
}

/**
 * Supervisor edit of planning fields. Changing the control level after approvals exist keeps the approvals
 * (the QC result is recomputed from them), so lowering then raising the level cannot lose a signature.
 */
export function updateItem(items: EItem[], id: string, patch: unknown): EItem[] {
  const p = planningPatch.parse(patch);
  if (!items.some((i) => i.id === id)) throw new EngineError('آیتم پیدا نشد');
  return items.map((i) => (i.id === id ? { ...i, ...p } : i));
}

export function deleteItem(items: EItem[], id: string): EItem[] {
  if (!items.some((i) => i.id === id)) throw new EngineError('آیتم پیدا نشد');
  const target = items.find((i) => i.id === id)!;
  const rest = items.filter((i) => i.id !== id);
  const sameSection = rest.filter((i) => i.sectionId === target.sectionId).sort((a, b) => a.sortOrder - b.sortOrder);
  const order = new Map(sameSection.map((i, n) => [i.id, n]));
  return rest.map((i) => (order.has(i.id) ? { ...i, sortOrder: order.get(i.id)! } : i));
}

/** Reorder the items of one section; `orderedIds` must be exactly that section's items. */
export function reorderItems(items: EItem[], sectionId: string, orderedIds: string[]): EItem[] {
  const inSection = items.filter((i) => i.sectionId === sectionId);
  if (orderedIds.length !== inSection.length || new Set(orderedIds).size !== inSection.length || !inSection.every((i) => orderedIds.includes(i.id)))
    throw new EngineError('ترتیب آیتم‌ها نامعتبر است');
  const pos = new Map(orderedIds.map((id, n) => [id, n]));
  return items.map((i) => (pos.has(i.id) ? { ...i, sortOrder: pos.get(i.id)! } : i));
}

/** Move one item to another section (appended at the end). */
export function moveItem(items: EItem[], id: string, toSectionId: string): EItem[] {
  const it = items.find((i) => i.id === id);
  if (!it) throw new EngineError('آیتم پیدا نشد');
  if (it.sectionId === toSectionId) return items;
  const order = items.filter((i) => i.sectionId === toSectionId).length;
  const moved = items.map((i) => (i.id === id ? { ...i, sectionId: toSectionId, sortOrder: order } : i));
  const left = moved.filter((i) => i.sectionId === it.sectionId).sort((a, b) => a.sortOrder - b.sortOrder);
  const pos = new Map(left.map((i, n) => [i.id, n]));
  return moved.map((i) => (pos.has(i.id) ? { ...i, sortOrder: pos.get(i.id)! } : i));
}

/** «خارج از قرارداد» is a status (as in file 1). Unmarking returns the item to NOT_DONE. */
export function setOutOfContract(items: EItem[], id: string, value: boolean): EItem[] {
  if (!items.some((i) => i.id === id)) throw new EngineError('آیتم پیدا نشد');
  return items.map((i) => {
    if (i.id !== id) return i;
    if (value) return { ...i, status: 'OUT_OF_CONTRACT' as const };
    return i.status === 'OUT_OF_CONTRACT' ? { ...i, status: 'NOT_DONE' as const } : i;
  });
}
