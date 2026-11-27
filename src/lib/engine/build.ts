import { randomUUID } from 'node:crypto';
import type { EItem, ESection, IdFn, TplSet } from './types';
import type { RiskMethod } from '../rules/risk';

export type DossierType = 'ACCOUNTING' | 'AUDIT' | 'INSURANCE' | 'TAX' | 'OTHER';

/** Default template suggestion by dossier type (OTHER has no default). */
export function suggestSetKey(type: DossierType): string | null {
  return ({ ACCOUNTING: 'ACCOUNTING', AUDIT: 'INTERNAL_AUDIT', INSURANCE: 'SOCIAL_SECURITY', TAX: 'TAX_AUDIT', OTHER: null } as const)[type];
}

export interface ModulePick {
  setKey: string;
  moduleCode: string;
  /** undefined = every item except reference-kind sections (unless includeReference) */
  itemIds?: string[];
  includeReference?: boolean;
}

export interface Draft { sections: ESection[]; items: EItem[] }

const newItemBase = (): Omit<EItem, 'id' | 'sectionId' | 'sortOrder' | 'code' | 'title' | 'subtitle' | 'role' | 'priority' | 'weightGroup' | 'controlLevel' | 'legalRef' | 'sourceTemplateItemId' | 'extra' | 'plannedDay' | 'riskMethod'> => ({
  plannedDateOverride: null, assigneeId: null, published: false, status: 'NOT_DONE', progress: 0, doneDate: null, docs: null,
  amountRial: null, mismatch: 'NONE', correctiveAction: null, notes: null, supervisorApproval: 'PENDING', managerApproval: 'PENDING',
  riskP: null, riskI: null, riskL: null,
});

const methodOf = (set: TplSet): RiskMethod | null => (set.params.riskMethod === 'SS125' || set.params.riskMethod === 'TAX100' ? set.params.riskMethod : null);

/**
 * Snapshot copy of picked template modules/items. The result shares nothing with the templates:
 * later template edits never change an existing checklist (spec 3b). Items start as unpublished drafts.
 */
export function buildSnapshot(sets: TplSet[], picks: ModulePick[], makeId: IdFn = randomUUID, startOrder = 0): Draft {
  const sections: ESection[] = [];
  const items: EItem[] = [];
  const seen = new Set<string>();
  for (const pick of picks) {
    const set = sets.find((s) => s.key === pick.setKey);
    const mod = set?.modules.find((m) => m.code === pick.moduleCode);
    if (!set || !mod) throw new Error(`Template module not found: ${pick.setKey}/${pick.moduleCode}`);
    const key = `${pick.setKey}/${pick.moduleCode}`;
    let section = sections.find((s) => s.sourceCode === key);
    if (!section) {
      section = { id: makeId(), title: `${mod.code} — ${mod.title}`, kind: 'question', sourceCode: key, sortOrder: startOrder + sections.length };
      sections.push(section);
    }
    const chosen = mod.items
      .filter((it) => (pick.itemIds ? pick.itemIds.includes(it.id) : pick.includeReference || it.sectionKind !== 'reference'))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    for (const it of chosen) {
      if (seen.has(it.id)) continue; // never copy the same template item twice
      seen.add(it.id);
      const extra: Record<string, string | number> = { ...it.extra };
      if (it.sectionTitle) extra._section = it.sectionTitle;
      // firm-written guidance travels with the snapshot: checklist-level (_cins), section-level (_sins/_satt); item-level (_ins/_att) is already in extra
      if (set.instructions) extra._cins = set.instructions;
      if (mod.instructions) extra._sins = mod.instructions;
      if (mod.attachments?.length) extra._satt = JSON.stringify(mod.attachments);
      items.push({
        ...newItemBase(),
        id: makeId(), sectionId: section.id,
        sortOrder: items.filter((x) => x.sectionId === section!.id).length,
        code: it.code, title: it.title, subtitle: it.subtitle, role: it.role, priority: it.priority,
        weightGroup: it.weightGroup, controlLevel: it.controlLevel, legalRef: it.legalRef,
        sourceTemplateItemId: it.id, extra, plannedDay: it.plannedDay, riskMethod: methodOf(set),
      });
    }
  }
  return { sections, items };
}

export interface CloneOptions { keepAssignees?: boolean }

/**
 * Clone the previous year's checklist: same structure and planning data, execution state reset,
 * everything unpublished. «خارج از قرارداد» carries over (the contract scope is normally unchanged).
 * Planned-date overrides are dropped because dates are relative to the new project start.
 */
export function cloneChecklist(prev: Draft, opts: CloneOptions = {}, makeId: IdFn = randomUUID): Draft {
  const idMap = new Map<string, string>();
  const sections = prev.sections.map((s) => { const id = makeId(); idMap.set(s.id, id); return { ...s, id }; });
  const items = prev.items.map((it) => ({
    ...it,
    id: makeId(),
    sectionId: idMap.get(it.sectionId)!,
    extra: { ...it.extra },
    plannedDateOverride: null,
    assigneeId: opts.keepAssignees ? it.assigneeId : null,
    published: false,
    status: it.status === 'OUT_OF_CONTRACT' ? ('OUT_OF_CONTRACT' as const) : ('NOT_DONE' as const),
    progress: 0, doneDate: null, docs: null, amountRial: null, mismatch: 'NONE' as const,
    correctiveAction: null, notes: null, supervisorApproval: 'PENDING' as const, managerApproval: 'PENDING' as const,
  }));
  return { sections, items };
}

/** Empty checklist (build from scratch): one custom section. */
export function emptyChecklist(makeId: IdFn = randomUUID): Draft {
  return { sections: [{ id: makeId(), title: 'عمومی', kind: 'custom', sourceCode: null, sortOrder: 0 }], items: [] };
}
