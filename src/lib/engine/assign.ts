import type { EItem } from './types';
import { EngineError } from './edit';

export interface Member { userId: string; fullName: string; jobRole: string | null }

export interface BulkFilter { role?: string; sectionId?: string; onlyUnassigned?: boolean; itemIds?: string[] }

export function selectItems(items: EItem[], f: BulkFilter): EItem[] {
  return items.filter((i) =>
    (f.role === undefined || i.role === f.role) &&
    (f.sectionId === undefined || i.sectionId === f.sectionId) &&
    (!f.onlyUnassigned || i.assigneeId === null) &&
    (f.itemIds === undefined || f.itemIds.includes(i.id)));
}

/** Assign one team member to every item matching the filter (individually = itemIds of length 1). */
export function assign(items: EItem[], filter: BulkFilter, assigneeId: string | null, teamMemberIds: string[]): { items: EItem[]; changed: number } {
  if (assigneeId !== null && !teamMemberIds.includes(assigneeId)) throw new EngineError('این کاربر عضو تیم پروژه نیست');
  const ids = new Set(selectItems(items, filter).map((i) => i.id));
  let changed = 0;
  const out = items.map((i) => {
    if (!ids.has(i.id) || i.assigneeId === assigneeId) return i;
    changed++;
    return { ...i, assigneeId };
  });
  return { items: out, changed };
}

/** Suggest an assignee per distinct item role: the team member whose job role equals it (first match). */
export function suggestByRole(items: EItem[], members: Member[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const role of new Set(items.map((i) => i.role).filter((r): r is string => !!r))) {
    out[role] = members.find((m) => m.jobRole === role)?.userId ?? null;
  }
  return out;
}

/** Only published, assigned items appear in the staff inbox; drafts stay hidden (spec 3g). */
export function inboxFor(items: EItem[], userId: string): EItem[] {
  return items.filter((i) => i.published && i.assigneeId === userId);
}

export interface PublishResult { items: EItem[]; published: number; unassigned: number }

/** Publish all drafts (or the given ids). Unassigned items are published but reported: nobody sees them yet. */
export function publish(items: EItem[], ids?: string[]): PublishResult {
  let published = 0, unassigned = 0;
  const out = items.map((i) => {
    if (ids && !ids.includes(i.id)) return i;
    if (i.published) return i;
    published++;
    if (!i.assigneeId) unassigned++;
    return { ...i, published: true };
  });
  return { items: out, published, unassigned };
}

export function unpublish(items: EItem[], ids?: string[]): EItem[] {
  return items.map((i) => (!ids || ids.includes(i.id) ? { ...i, published: false } : i));
}
