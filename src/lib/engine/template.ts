import type { EItem, ESection, TplSet } from './types';

export type Visibility = 'FIRM' | 'PRIVATE';

export function nextVersion(existing: number[]): number {
  return existing.length ? Math.max(...existing) + 1 : 1;
}

/**
 * Save a checklist (or selected sections/items) as a new versioned firm template.
 * Only planning data is saved — never execution state, assignees or approvals.
 */
export function templateFromChecklist(
  sections: ESection[], items: EItem[],
  opts: { name: string; key: string; visibility: Visibility; existingVersions: number[]; sectionIds?: string[]; itemIds?: string[] },
): { set: TplSet & { version: number; visibility: Visibility }; itemCount: number } {
  const name = opts.name.trim();
  if (!name) throw new Error('نام قالب لازم است');
  const chosenSections = sections.filter((s) => !opts.sectionIds || opts.sectionIds.includes(s.id)).sort((a, b) => a.sortOrder - b.sortOrder);
  let itemCount = 0;
  const modules = chosenSections.map((s, mi) => {
    const mItems = items
      .filter((i) => i.sectionId === s.id && (!opts.itemIds || opts.itemIds.includes(i.id)))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i, n) => {
        itemCount++;
        return {
          id: `${s.id}:${i.id}`, title: i.title, subtitle: i.subtitle, role: i.role, priority: i.priority, plannedDay: i.plannedDay,
          weightGroup: i.weightGroup, controlLevel: i.controlLevel, legalRef: i.legalRef, sectionTitle: null as string | null,
          sectionKind: 'question', kind: 'row', code: i.code, extra: Object.fromEntries(Object.entries(i.extra).filter(([k]) => !k.startsWith('wp:') && k !== 'reg')), sortOrder: n,
        };
      });
    return { code: `S${String(mi + 1).padStart(2, '0')}`, title: s.title, items: mItems };
  }).filter((m) => m.items.length > 0);
  if (modules.length === 0) throw new Error('هیچ آیتمی برای ذخیره انتخاب نشده است');
  return {
    set: { key: opts.key, name, params: {}, modules, version: nextVersion(opts.existingVersions), visibility: opts.visibility },
    itemCount,
  };
}

/** A firm template is visible to its owner always; FIRM-visibility templates to every user of the firm. */
export function templateVisibleTo(t: { tenantId: string | null; visibility: string; ownerId: string | null }, user: { tenantId: string | null; userId: string }): boolean {
  if (t.tenantId === null) return true; // global library
  if (t.tenantId !== user.tenantId) return false;
  return t.visibility === 'FIRM' || t.ownerId === user.userId;
}
