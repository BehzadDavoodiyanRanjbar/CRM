import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import type { ParsedSet } from '../import/types';
import { searchKey } from '../text';
import { canBuildChecklist } from '../permissions';
import { templateFromChecklist, templateVisibleTo, type Visibility } from '../engine/template';
import { suggestSetKey, type DossierType } from '../engine/build';
import type { Attachment, EItem, ESection, TplSet } from '../engine/types';
import { type Ctx, pmap, invalid, memberships, need, notFound, one, str, tenantOf } from './core';

const { templateSets, templateModules, templateItems } = schema;

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const parse = <T,>(s: string, fallback: T): T => { try { return JSON.parse(s) as T; } catch { return fallback; } };

// ---------- importer writer (no ctx: run by `npm run import:templates` and tests) ----------
export interface ImportReport { key: string; name: string; modules: number; rowItems: number; derivedItems: number; warnings: string[] }

/**
 * Idempotent: for each parsed set the previous GLOBAL rows with the same key are replaced inside one transaction.
 * Existing project checklists are snapshots and are never touched.
 */
export async function writeGlobalSets(db: Db, sets: ParsedSet[]): Promise<ImportReport[]> {
  return await db.transaction(async (tx) => {
      const reports: ImportReport[] = [];
      for (const s of sets) {
        await tx.delete(templateSets).where(and(isNull(templateSets.tenantId), eq(templateSets.key, s.key)));
        const set = (await tx.insert(templateSets).output().values({
                tenantId: null, key: s.key, name: s.name, suggestedFor: s.suggestedFor, version: 1, visibility: 'GLOBAL',
                paramsJson: JSON.stringify(s.params), sourceFile: s.sourceFile,
              }))[0];
        let rows = 0, derived = 0;
        for (const m of s.modules) {
          const mod = (await tx.insert(templateModules).output().values({
                    tenantId: null, setId: set.id, code: m.code, title: m.title, purpose: m.purpose, sources: m.sources, procedure: m.procedure,
                    legalBasis: m.legalBasis, riskNote: m.riskNote, crossRefs: m.crossRefs, columnsJson: JSON.stringify(m.columns), sortOrder: m.sortOrder,
                  }))[0];
          const vals = m.items.map((it) => ({
            tenantId: null, moduleId: mod.id, sectionTitle: it.sectionTitle, sectionKind: it.sectionKind, kind: it.kind, code: it.code, title: it.title,
            subtitle: it.subtitle, role: it.role, priority: it.priority, plannedDay: it.plannedDay, weightGroup: it.weightGroup, controlLevel: it.controlLevel,
            legalRef: it.legalRef, extraJson: JSON.stringify(it.extra), sortOrder: it.sortOrder,
          }));
          for (const c of chunk(vals, 150)) await tx.insert(templateItems).values(c);
          rows += m.stats.rowItems; derived += m.stats.derivedItems;
        }
        reports.push({ key: s.key, name: s.name, modules: s.modules.length, rowItems: rows, derivedItems: derived, warnings: s.warnings });
      }
      return reports;
    });
}

// ---------- reading (visibility: global library + the firm's FIRM templates + the caller's PRIVATE ones) ----------
async function visibleSets(ctx: Ctx) {
  need(ctx, 'template.read');
  const t = tenantOf(ctx);
  const rows = await ctx.db.select().from(templateSets).where(or(isNull(templateSets.tenantId), eq(templateSets.tenantId, t)));
  return rows.filter((r) => templateVisibleTo(r, { tenantId: t, userId: ctx.userId }));
}

export async function listSets(ctx: Ctx) {
  const sets = await visibleSets(ctx);
  const ids = sets.map((s) => s.id);
  const mods = ids.length ? (await ctx.db.select().from(templateModules).where(inArray(templateModules.setId, ids))) : [];
  const items = mods.length ? (await ctx.db.select({ id: templateItems.id, moduleId: templateItems.moduleId }).from(templateItems).where(inArray(templateItems.moduleId, mods.map((m) => m.id)))) : [];
  return sets.map((s) => {
    const ms = mods.filter((m) => m.setId === s.id);
    const mid = new Set(ms.map((m) => m.id));
    return { ...s, params: parse<Record<string, unknown>>(s.paramsJson, {}), moduleCount: ms.length, itemCount: items.filter((i) => mid.has(i.moduleId)).length };
  }).sort((a, b) => Number(a.tenantId !== null) - Number(b.tenantId !== null) || a.name.localeCompare(b.name, 'fa') || b.version - a.version);
}

export async function getSet(ctx: Ctx, setId: string) {
  const set = one((await visibleSets(ctx)).filter((s) => s.id === setId), 'قالب پیدا نشد');
  const mods = (await ctx.db.select().from(templateModules).where(eq(templateModules.setId, set.id))).sort((a, b) => a.sortOrder - b.sortOrder);
  const items = mods.length ? (await ctx.db.select({ id: templateItems.id, moduleId: templateItems.moduleId, kind: templateItems.kind, sectionKind: templateItems.sectionKind }).from(templateItems).where(inArray(templateItems.moduleId, mods.map((m) => m.id)))) : [];
  return {
    set: { ...set, params: parse<Record<string, unknown>>(set.paramsJson, {}) },
    modules: mods.map((m) => ({ ...m, columns: parse<{ key: string; label: string; section: string | null }[]>(m.columnsJson, []), itemCount: items.filter((i) => i.moduleId === m.id).length })),
  };
}

export async function getModule(ctx: Ctx, moduleId: string, q?: string) {
  const mod = (await ctx.db.select().from(templateModules).where(eq(templateModules.id, moduleId)))[0];
  if (!mod) throw notFound('ماژول پیدا نشد');
  const set = one((await visibleSets(ctx)).filter((s) => s.id === mod.setId), 'ماژول پیدا نشد');
  const key = q ? searchKey(q) : '';
  const items = (await ctx.db.select().from(templateItems).where(eq(templateItems.moduleId, mod.id)))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((i) => !key || searchKey([i.title, i.subtitle, i.legalRef, i.code].filter(Boolean).join(' ')).includes(key))
    .map((i) => ({ ...i, extra: parse<Record<string, string | number>>(i.extraJson, {}) }));
  return { set: { id: set.id, key: set.key, name: set.name, params: parse<Record<string, unknown>>(set.paramsJson, {}) }, module: { ...mod, columns: parse<{ key: string; label: string; section: string | null }[]>(mod.columnsJson, []) }, items };
}

/** Search item titles across every visible template (normalized Persian/Arabic letters and digits). */
export async function searchItems(ctx: Ctx, q: string, limit = 100) {
  const key = searchKey(q ?? '');
  if (key.length < 2) return [];
  const sets = await visibleSets(ctx);
  if (!sets.length) return [];
  const mods = await ctx.db.select().from(templateModules).where(inArray(templateModules.setId, sets.map((s) => s.id)));
  const modById = new Map(mods.map((m) => [m.id, m]));
  const setById = new Map(sets.map((s) => [s.id, s]));
  const out: { itemId: string; title: string; moduleId: string; moduleCode: string; moduleTitle: string; setName: string }[] = [];
  for (const c of chunk([...modById.keys()], 400)) {
    for (const it of (await ctx.db.select().from(templateItems).where(inArray(templateItems.moduleId, c)))) {
      if (!searchKey([it.title, it.subtitle, it.legalRef].filter(Boolean).join(' ')).includes(key)) continue;
      const m = modById.get(it.moduleId)!;
      out.push({ itemId: it.id, title: it.title, moduleId: m.id, moduleCode: m.code, moduleTitle: m.title, setName: setById.get(m.setId)!.name });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Template sets as pure data for the engine; the engine "setKey" is the set id. Only the requested sets are loaded. */
export async function loadTplSets(ctx: Ctx, setIds: string[]): Promise<TplSet[]> {
  const sets = (await visibleSets(ctx)).filter((s) => setIds.includes(s.id));
  if (sets.length !== new Set(setIds).size) throw notFound('قالب پیدا نشد');
  return pmap(sets, async (s) => {
    const mods = (await ctx.db.select().from(templateModules).where(eq(templateModules.setId, s.id))).sort((a, b) => a.sortOrder - b.sortOrder);
    const items = mods.length ? (await ctx.db.select().from(templateItems).where(inArray(templateItems.moduleId, mods.map((m) => m.id)))) : [];
    const params = parse<Record<string, unknown>>(s.paramsJson, {});
    const custom = params.custom === true; // only firm-written sets carry instructions (imported sets keep their old behaviour)
    return {
      key: s.id, name: s.name, params, instructions: custom ? String(params.instructions ?? '') || null : null,
      modules: mods.map((m) => ({
        code: m.code, title: m.title,
        instructions: custom ? m.procedure : null, attachments: custom ? parse<Attachment[]>(m.sources ?? '[]', []) : undefined,
        items: items.filter((i) => i.moduleId === m.id).map((i) => ({
          id: i.id, title: i.title, subtitle: i.subtitle, role: i.role, priority: i.priority, plannedDay: i.plannedDay, weightGroup: i.weightGroup,
          controlLevel: i.controlLevel, legalRef: i.legalRef, sectionTitle: i.sectionTitle, sectionKind: i.sectionKind, kind: i.kind, code: i.code,
          extra: parse<Record<string, string | number>>(i.extraJson, {}), sortOrder: i.sortOrder,
        })),
      })),
    };
  });
}

/** Default suggestion by dossier type: the matching global library set (latest version). */
export async function suggestedSet(ctx: Ctx, type: DossierType) {
  const key = suggestSetKey(type);
  if (!key) return null;
  return (await visibleSets(ctx)).filter((s) => s.tenantId === null && s.key === key).sort((a, b) => b.version - a.version)[0] ?? null;
}

// ---------- firm templates ----------
const slug = (name: string) => searchKey(name).replace(/\s+/g, '-');

/** Save a project's checklist (or selected sections/items) as a new versioned firm template. */
export async function saveFirmTemplate(
  ctx: Ctx, projectId: string,
  input: { name: string; visibility: Visibility; sectionIds?: string[]; itemIds?: string[] },
  checklist: { sections: ESection[]; items: EItem[] },
) {
  need(ctx, 'template.save');
  const t = tenantOf(ctx);
  if (input.visibility !== 'FIRM' && input.visibility !== 'PRIVATE') throw invalid('سطح دسترسی قالب نامعتبر است');
  const name = str(input.name, 'نام قالب', 200)!;
  const project = one(await ctx.db.select().from(schema.projects).where(and(eq(schema.projects.id, projectId), eq(schema.projects.tenantId, t))), 'پروژه پیدا نشد');
  if (!canBuildChecklist(ctx, project, await memberships(ctx))) throw invalid('فقط سرپرست تیم یا مدیر موسسه می‌تواند قالب بسازد');
  const key = `firm:${slug(name)}`;
  const existing = (await ctx.db.select({ v: templateSets.version }).from(templateSets).where(and(eq(templateSets.tenantId, t), eq(templateSets.key, key)))).map((x) => x.v);
  const built = templateFromChecklist(checklist.sections, checklist.items, { name, key, visibility: input.visibility, existingVersions: existing, sectionIds: input.sectionIds, itemIds: input.itemIds });
  return await ctx.db.transaction(async (tx) => {
      const set = (await tx.insert(templateSets).output().values({
            tenantId: t, key, name, suggestedFor: null, version: built.set.version, visibility: input.visibility, ownerId: ctx.userId, paramsJson: '{}', sourceFile: null,
          }))[0];
      for (const [mi, m] of built.set.modules.entries()) {
        const mod = (await tx.insert(templateModules).output().values({ tenantId: t, setId: set.id, code: m.code, title: m.title, sortOrder: mi }))[0];
        const vals = m.items.map((it) => ({
          tenantId: t, moduleId: mod.id, sectionTitle: it.sectionTitle, sectionKind: it.sectionKind, kind: it.kind, code: it.code, title: it.title, subtitle: it.subtitle,
          role: it.role, priority: it.priority, plannedDay: it.plannedDay, weightGroup: it.weightGroup, controlLevel: it.controlLevel, legalRef: it.legalRef,
          extraJson: JSON.stringify(it.extra), sortOrder: it.sortOrder,
        }));
        for (const c of chunk(vals, 150)) await tx.insert(templateItems).values(c);
      }
      return { setId: set.id, version: set.version, itemCount: built.itemCount };
    });
}
