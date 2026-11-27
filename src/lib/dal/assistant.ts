import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { DOC_SUGGESTIONS } from '../assistant';
import type { DossierType } from '../labels';
import { type Ctx, invalid, need, tenantOf } from './core';
import { loadProject } from './crm';
import { createRequest } from './support';

const { docRequests } = schema;

/** مدارک پیشنهادی برای پروژه، بر پایه‌ی نوع پرونده؛ آنچه قبلاً (با همین عنوان) از مشتری خواسته شده علامت می‌خورد. */
export async function suggestDocRequests(ctx: Ctx, projectId: string) {
  need(ctx, 'ticket.manage');
  const { project, dossier, customer } = await loadProject(ctx, projectId);
  const existing = (await ctx.db.select().from(docRequests).where(and(eq(docRequests.tenantId, tenantOf(ctx)), eq(docRequests.customerId, customer.id), eq(docRequests.projectId, projectId)))).map((r) => r.title);
  const list = DOC_SUGGESTIONS[dossier.type as DossierType] ?? DOC_SUGGESTIONS.OTHER;
  return { projectId: project.id, dossierType: dossier.type as DossierType, items: list.map((s) => ({ ...s, requested: existing.includes(s.title) })) };
}

/** برای موارد انتخاب‌شده درخواست مدرک می‌سازد (مشتری اعلان می‌گیرد). موارد تکراری ساخته نمی‌شود. */
export async function createSuggestedRequests(ctx: Ctx, projectId: string, keys: string[], dueDate?: string | null) {
  need(ctx, 'ticket.manage');
  const s = await suggestDocRequests(ctx, projectId);
  const { customer } = await loadProject(ctx, projectId);
  const pick = s.items.filter((i) => keys.includes(i.key));
  if (!pick.length) throw invalid('حداقل یک مورد را انتخاب کنید');
  let made = 0, skipped = 0;
  for (const i of pick) {
    if (i.requested) { skipped++; continue; }
    await createRequest(ctx, customer.id, { title: i.title, description: i.description || null, dueDate: dueDate || null, projectId });
    made++;
  }
  return { made, skipped };
}
