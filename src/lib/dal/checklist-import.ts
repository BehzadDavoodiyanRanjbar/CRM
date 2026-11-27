/** ساخت چک‌لیست اختصاصی از فایل اکسل — همه‌چیز در یک تراکنش: یا کامل ساخته می‌شود یا هیچ. فقط 'template.manage'. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { parseChecklistXlsx } from '../import/custom-xlsx';
import { type Ctx, invalid, need, str, tenantOf } from './core';

const { templateSets, templateModules, templateItems } = schema;
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function importChecklistFromExcel(ctx: Ctx, input: { name: string; category?: string | null; instructions?: string | null; bytes: Buffer }) {
  need(ctx, 'template.manage'); const t = tenantOf(ctx);
  const name = str(input.name, 'نام چک‌لیست', 200)!; const category = str(input.category, 'دسته‌بندی', 80, false) ?? 'بدون دسته'; const instructions = str(input.instructions, 'دستورالعمل', 5000, false);
  let parsed; try { parsed = await parseChecklistXlsx(input.bytes); } catch (e) { throw invalid(e instanceof Error ? e.message : 'فایل خوانده نشد'); }
  const dup = await ctx.db.select({ n: templateSets.name }).from(templateSets).where(eq(templateSets.tenantId, t));
  if (dup.some((d) => d.n === name)) throw invalid('چک‌لیستی با این نام در موسسه وجود دارد؛ نام دیگری بدهید');
  const setId = randomUUID(); let items = 0;
  await ctx.db.transaction(async (tx) => {
    await tx.insert(templateSets).values({ id: setId, tenantId: t, key: `custom:${randomUUID()}`, name, suggestedFor: null, version: 1, visibility: 'FIRM', ownerId: ctx.userId, paramsJson: JSON.stringify({ custom: true, category, instructions: instructions ?? '', importedFromExcel: true }), sourceFile: null });
    const mods: (typeof templateModules.$inferInsert)[] = []; const its: (typeof templateItems.$inferInsert)[] = [];
    parsed.modules.forEach((m, mi) => {
      const code = `S${String(mi + 1).padStart(2, '0')}`; const id = randomUUID();
      mods.push({ id, tenantId: t, setId, code, title: m.title, procedure: null, sources: '[]', sortOrder: mi });
      m.items.forEach((it, i) => {
        const extra: Record<string, string | number> = {}; if (it.instruction) extra._ins = it.instruction; if (it.columns.length) extra._wp = JSON.stringify(it.columns);
        its.push({ id: randomUUID(), tenantId: t, moduleId: id, sectionTitle: null, sectionKind: 'question', kind: 'row', code: it.code ?? `${code}-${String(i + 1).padStart(2, '0')}`, title: it.title, subtitle: it.subtitle, role: it.role, priority: it.priority, legalRef: it.legalRef, controlLevel: 1, extraJson: JSON.stringify(extra), sortOrder: i });
      });
    });
    for (const c of chunk(mods, 100)) await tx.insert(templateModules).values(c);
    for (const c of chunk(its, 100)) await tx.insert(templateItems).values(c);
    items = its.length;
  });
  return { setId, modules: parsed.modules.length, items, warnings: parsed.warnings };
}
