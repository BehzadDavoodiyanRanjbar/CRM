import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { canBuildChecklist, canViewProject } from '../permissions';
import { buildSnapshot, cloneChecklist, emptyChecklist, type Draft, type ModulePick } from '../engine/build';
import * as E from '../engine/edit';
import * as A from '../engine/assign';
import type { BulkFilter } from '../engine/assign';
import type { EItem, ESection } from '../engine/types';
import { type Ctx, DalError, forbidden, invalid, memberships, need, notFound, one, tenantOf } from './core';
import { asDalError, persistChecklist, rowToItem, rowToSection } from './items';
import { loadProject } from './crm';
import { loadTplSets, saveFirmTemplate } from './templates';
import type { PlanningPatch } from '../engine/validation';

const { checklists, checklistSections, checklistItems, projects, teamMembers } = schema;

export interface LoadedChecklist {
  checklistId: string | null;
  status: string;
  sections: ESection[];
  items: EItem[];
}

async function readChecklist(db: Db, tenantId: string, projectId: string): Promise<LoadedChecklist> {
  const cl = (await db.select().from(checklists).where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, tenantId))))[0];
  if (!cl) return { checklistId: null, status: 'NONE', sections: [], items: [] };
  const sections = (await db.select().from(checklistSections).where(and(eq(checklistSections.checklistId, cl.id), eq(checklistSections.tenantId, tenantId)))).map(rowToSection).sort((a, b) => a.sortOrder - b.sortOrder);
  const items = (await db.select().from(checklistItems).where(and(eq(checklistItems.checklistId, cl.id), eq(checklistItems.tenantId, tenantId)))).map(rowToItem);
  return { checklistId: cl.id, status: cl.status, sections, items };
}

/** The builder view: only the manager or the project's team members with a supervisor role (not staff). */
export async function getChecklist(ctx: Ctx, projectId: string) {
  if (ctx.role === 'STAFF') throw forbidden();
  const info = await loadProject(ctx, projectId);
  need(ctx, 'dashboard.view');
  return { ...info, ...(await readChecklist(ctx.db, tenantOf(ctx), projectId)), canEdit: canBuildChecklist(ctx, info.project, await memberships(ctx)) };
}

async function guardBuild(ctx: Ctx, projectId: string) {
  need(ctx, 'checklist.build');
  const t = tenantOf(ctx);
  const project = one(await ctx.db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.tenantId, t))), 'پروژه پیدا نشد');
  if (!canBuildChecklist(ctx, project, await memberships(ctx))) throw forbidden('فقط سرپرست تیم این پروژه یا مدیر موسسه می‌تواند چک‌لیست را بسازد');
  return { project, t };
}

async function insertDraft(db: Db, t: string, checklistId: string, d: Draft) {
  await persistChecklist(db, t, checklistId, { sections: [], items: [] }, d);
}

export type CreateInput =
  | { mode: 'templates'; picks: ModulePick[] }
  | { mode: 'clone'; fromProjectId?: string; keepAssignees?: boolean }
  | { mode: 'scratch' };

/** Create the project's checklist: from template modules/items, by cloning last year's, or from scratch. */
export async function createChecklist(ctx: Ctx, projectId: string, input: CreateInput) {
  const { project, t } = await guardBuild(ctx, projectId);
  try {
    return await ctx.db.transaction(async (tx) => {
          const db = tx as unknown as Db;
          if ((await db.select().from(checklists).where(eq(checklists.projectId, projectId))).length) throw new DalError('CONFLICT', 'برای این پروژه قبلاً چک‌لیست ساخته شده است');
          let draft: Draft;
          if (input.mode === 'templates') {
            if (!input.picks?.length) throw invalid('حداقل یک ماژول یا آیتم انتخاب کنید');
            const setIds = [...new Set(input.picks.map((p) => p.setKey))];
            draft = buildSnapshot(await loadTplSets(ctx, setIds), input.picks);
            if (!draft.items.length) throw invalid('انتخاب شما هیچ آیتمی ندارد');
          } else if (input.mode === 'clone') {
            const siblings = (await db.select().from(projects).where(and(eq(projects.dossierId, project.dossierId), eq(projects.tenantId, t)))).filter((p) => p.id !== project.id);
            let src: (typeof siblings)[number] | undefined;
            if (input.fromProjectId) src = siblings.find((p) => p.id === input.fromProjectId);
            else for (const p of siblings.filter((p) => p.year < project.year).sort((a, b) => b.year - a.year)) { if ((await readChecklist(db, t, p.id)).checklistId) { src = p; break; } }
            if (!src) throw notFound('چک‌لیست سال قبل برای کپی پیدا نشد');
            const prev = await readChecklist(db, t, src.id);
            if (!prev.checklistId) throw notFound('پروژه‌ی انتخاب‌شده چک‌لیست ندارد');
            draft = cloneChecklist({ sections: prev.sections, items: prev.items }, { keepAssignees: input.keepAssignees });
            if (input.keepAssignees) { // فقط کسانی که هنوز عضو تیمِ پروژه‌ی جدیدند مسئول می‌مانند
              const ids = new Set(project.teamId ? (await db.select({ u: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, project.teamId), eq(teamMembers.tenantId, t)))).map((x) => x.u) : []);
              draft = { ...draft, items: draft.items.map((it) => (it.assigneeId && !ids.has(it.assigneeId) ? { ...it, assigneeId: null } : it)) };
            }
          } else {
            draft = emptyChecklist();
          }
          const cl = (await db.insert(checklists).output().values({ tenantId: t, projectId, createdById: ctx.userId, status: 'DRAFT' }))[0];
          await insertDraft(db, t, cl.id, draft);
          return { checklistId: cl.id, sections: draft.sections.length, items: draft.items.length };
        });
  } catch (e) { return asDalError(e); }
}

/** Generic edit: load → permission → pure engine function → persist only the differences. */
async function edit<R = void>(ctx: Ctx, projectId: string, fn: (d: Draft, env: { memberIds: string[] }) => Draft | { draft: Draft; result: R } | Promise<Draft | { draft: Draft; result: R }>): Promise<R | undefined> {
  const { project, t } = await guardBuild(ctx, projectId);
  try {
    return await ctx.db.transaction(async (tx) => {
          const db = tx as unknown as Db;
          const cur = await readChecklist(db, t, projectId);
          if (!cur.checklistId) throw notFound('برای این پروژه هنوز چک‌لیست ساخته نشده است');
          const memberIds = project.teamId
            ? (await db.select({ u: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, project.teamId), eq(teamMembers.tenantId, t)))).map((x) => x.u)
            : [];
          const out = await fn({ sections: cur.sections, items: cur.items }, { memberIds });
          const draft = 'draft' in out ? out.draft : out;
          await persistChecklist(db, t, cur.checklistId, { sections: cur.sections, items: cur.items }, draft);
          const anyPublished = draft.items.some((i) => i.published);
          await db.update(checklists).set({ status: anyPublished ? 'PUBLISHED' : 'DRAFT', publishedAt: anyPublished ? new Date() : null }).where(and(eq(checklists.id, cur.checklistId), eq(checklists.tenantId, t)));
          return 'result' in out ? out.result : undefined;
        });
  } catch (e) { return asDalError(e); }
}

export const addSection = async (ctx: Ctx, projectId: string, title: string) => await edit(ctx, projectId, (d) => ({ ...d, sections: E.addSection(d.sections, title) }));
export const renameSection = async (ctx: Ctx, projectId: string, id: string, title: string) => await edit(ctx, projectId, (d) => ({ ...d, sections: E.renameSection(d.sections, id, title) }));
export const deleteSection = async (ctx: Ctx, projectId: string, id: string) => await edit(ctx, projectId, (d) => E.deleteSection(d.sections, d.items, id));
export const reorderSections = async (ctx: Ctx, projectId: string, ids: string[]) => await edit(ctx, projectId, (d) => ({ ...d, sections: E.reorderSections(d.sections, ids) }));
export const addItem = async (ctx: Ctx, projectId: string, sectionId: string, fields: PlanningPatch & { title: string }) =>
  await edit(ctx, projectId, (d) => {
        if (!d.sections.some((s) => s.id === sectionId)) throw notFound('بخش پیدا نشد');
        return { ...d, items: E.addItem(d.items, sectionId, fields) };
      });
export const updateItem = async (ctx: Ctx, projectId: string, itemId: string, patch: unknown) => await edit(ctx, projectId, (d) => ({ ...d, items: E.updateItem(d.items, itemId, patch) }));
export const deleteItem = async (ctx: Ctx, projectId: string, itemId: string) => await edit(ctx, projectId, (d) => ({ ...d, items: E.deleteItem(d.items, itemId) }));
export const reorderItems = async (ctx: Ctx, projectId: string, sectionId: string, ids: string[]) => await edit(ctx, projectId, (d) => ({ ...d, items: E.reorderItems(d.items, sectionId, ids) }));
export const moveItem = async (ctx: Ctx, projectId: string, itemId: string, toSectionId: string) =>
  await edit(ctx, projectId, (d) => {
        if (!d.sections.some((s) => s.id === toSectionId)) throw notFound('بخش پیدا نشد');
        return { ...d, items: E.moveItem(d.items, itemId, toSectionId) };
      });
export const setOutOfContract = async (ctx: Ctx, projectId: string, itemId: string, value: boolean) => await edit(ctx, projectId, (d) => ({ ...d, items: E.setOutOfContract(d.items, itemId, value) }));

/** Assign one member (or nobody) to the items matching the filter; the assignee must belong to the project's team. */
export async function assignItems(ctx: Ctx, projectId: string, filter: BulkFilter, assigneeId: string | null) {
  return await edit<{ changed: number }>(ctx, projectId, (d, env) => {
      if (!env.memberIds.length) throw invalid('ابتدا تیم پروژه را تعیین کنید');
      const r = A.assign(d.items, filter, assigneeId, env.memberIds);
      return { draft: { ...d, items: r.items }, result: { changed: r.changed } };
    });
}

export async function publishItems(ctx: Ctx, projectId: string, ids?: string[]) {
  need(ctx, 'checklist.publish');
  return await edit<{ published: number; unassigned: number }>(ctx, projectId, (d) => {
      const r = A.publish(d.items, ids);
      return { draft: { ...d, items: r.items }, result: { published: r.published, unassigned: r.unassigned } };
    });
}

export const unpublishItems = async (ctx: Ctx, projectId: string, ids?: string[]) => {
  need(ctx, 'checklist.publish');
  return await edit(ctx, projectId, (d) => ({ ...d, items: A.unpublish(d.items, ids) }));
};

/** Add more template modules/items to an existing checklist (new sections are appended). */
export async function addFromTemplates(ctx: Ctx, projectId: string, picks: ModulePick[]) {
  return await edit<{ added: number }>(ctx, projectId, async (d) => {
      if (!picks?.length) throw invalid('حداقل یک ماژول یا آیتم انتخاب کنید');
      const snap = buildSnapshot(await loadTplSets(ctx, [...new Set(picks.map((p) => p.setKey))]), picks, undefined, d.sections.length);
      const have = new Set(d.sections.map((s) => s.sourceCode));
      // merge into an existing section with the same source module instead of duplicating it
      const sections = [...d.sections]; const items = [...d.items];
      for (const s of snap.sections) {
        const exist = s.sourceCode && have.has(s.sourceCode) ? sections.find((x) => x.sourceCode === s.sourceCode)! : null;
        const target = exist ?? (sections.push({ ...s, sortOrder: sections.length }), sections[sections.length - 1]);
        for (const it of snap.items.filter((i) => i.sectionId === s.id)) {
          if (it.sourceTemplateItemId && items.some((x) => x.sourceTemplateItemId === it.sourceTemplateItemId)) continue;
          items.push({ ...it, sectionId: target.id, sortOrder: items.filter((x) => x.sectionId === target.id).length });
        }
      }
      return { draft: { sections, items }, result: { added: items.length - d.items.length } };
    });
}

export async function saveChecklistAsTemplate(ctx: Ctx, projectId: string, input: { name: string; visibility: 'FIRM' | 'PRIVATE'; sectionIds?: string[]; itemIds?: string[] }) {
  const info = await getChecklist(ctx, projectId);
  if (!info.checklistId) throw notFound('برای این پروژه هنوز چک‌لیست ساخته نشده است');
  try { return await saveFirmTemplate(ctx, projectId, input, { sections: info.sections, items: info.items }); } catch (e) { return asDalError(e); }
}

export { canViewProject };
