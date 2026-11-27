import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { toFaDigits } from '../text';
import type { EvaluatedItem } from '../engine/evaluate';
import { DalError, type Ctx, need, tenantOf } from './core';
import { createProject, loadProject } from './crm';
import { createChecklist } from './checklists';
import { evaluatedForProject } from './execution';

const { projects, projectAllocations, users, checklists } = schema;

/**
 * انتقال پروژه به سال بعد: پروژه‌ی جدید در همان پرونده با همان تیم، چک‌لیست کپی‌شده (وضعیت‌ها صفر؛ پیش‌نویس تا
 * سرپرست منتشر کند)، بودجه‌ی ساعت و برنامه‌ریزی نیروها. حق‌الزحمه کپی نمی‌شود (قرارداد جدید).
 */
export async function rollForward(ctx: Ctx, projectId: string, input: { year?: number; startDate?: string; keepAssignees?: boolean } = {}) {
  need(ctx, 'project.write');
  const t = tenantOf(ctx);
  const { project } = await loadProject(ctx, projectId);
  const has = (await ctx.db.select().from(checklists).where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t)))).length > 0;
  if (!has) throw new DalError('INVALID', 'این پروژه هنوز چک‌لیست ندارد؛ چیزی برای انتقال نیست');
  const year = input.year ?? project.year + 1;
  if (!Number.isInteger(year) || year <= project.year) throw new DalError('INVALID', 'سال مقصد باید بعد از سال این پروژه باشد');
  const startDate = input.startDate?.trim() || `${year}/01/01`;
  const yOld = String(project.year), yNew = String(year);
  const title = [yOld, toFaDigits(yOld)].some((s) => project.title.includes(s))
    ? project.title.replace(yOld, yNew).replace(toFaDigits(yOld), toFaDigits(yNew)) : undefined;
  const created = await createProject(ctx, project.dossierId, { year, startDate, title, teamId: project.teamId });
  try {
    const r = await createChecklist(ctx, created.id, { mode: 'clone', fromProjectId: projectId, keepAssignees: input.keepAssignees });
    await ctx.db.update(projects).set({ budgetMinutes: project.budgetMinutes }).where(and(eq(projects.id, created.id), eq(projects.tenantId, t)));
    const active = new Set((await ctx.db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, t), eq(users.active, true)))).map((u) => u.id));
    for (const a of await ctx.db.select().from(projectAllocations).where(and(eq(projectAllocations.projectId, projectId), eq(projectAllocations.tenantId, t))))
      if (active.has(a.userId)) await ctx.db.insert(projectAllocations).values({ tenantId: t, projectId: created.id, userId: a.userId, plannedMinutes: a.plannedMinutes });
    return { projectId: created.id, year, items: (r as { items: number }).items };
  } catch (e) {
    await ctx.db.delete(projects).where(and(eq(projects.id, created.id), eq(projects.tenantId, t))); // پروژه‌ی نیمه‌کاره نماند
    throw e;
  }
}

export type Change = 'REPEATED' | 'NEW' | 'RESOLVED' | 'SAME';
const problem = (x: EvaluatedItem | undefined) => !!x && x.status !== 'OUT_OF_CONTRACT' && (x.mismatch !== 'NONE' || x.status === 'HAS_MISMATCH');
const keyOf = (x: EvaluatedItem) => x.sourceTemplateItemId ?? (x.code ? `${x.code}|${x.title}` : x.title);

/** مقایسه‌ی نتایج پروژه با سال قبلِ همان پرونده: مغایرت‌های تکراری، تازه و رفع‌شده. */
export async function compareWithPrevious(ctx: Ctx, projectId: string) {
  need(ctx, 'dashboard.view');
  const t = tenantOf(ctx);
  const { project } = await loadProject(ctx, projectId);
  const prevP = (await ctx.db.select().from(projects).where(and(eq(projects.dossierId, project.dossierId), eq(projects.tenantId, t))))
    .filter((p) => p.year < project.year).sort((a, b) => b.year - a.year)[0];
  if (!prevP) return null;
  const prevItems = await evaluatedForProject(ctx, prevP.id, prevP);
  if (!prevItems.length) return null;
  const curItems = await evaluatedForProject(ctx, projectId, project);
  const prev = new Map<string, EvaluatedItem>(); for (const x of prevItems) if (!prev.has(keyOf(x))) prev.set(keyOf(x), x);
  const rows = curItems.filter((c) => prev.has(keyOf(c))).map((c) => {
    const p = prev.get(keyOf(c))!;
    const change: Change = problem(p) && problem(c) ? 'REPEATED' : !problem(p) && problem(c) ? 'NEW' : problem(p) && c.status === 'DONE' ? 'RESOLVED' : 'SAME';
    return { key: keyOf(c), code: c.code, title: c.title, change,
      prev: { status: p.finalStatus, mismatch: p.mismatch, amountRial: p.amountRial }, cur: { status: c.finalStatus, mismatch: c.mismatch, amountRial: c.amountRial } };
  });
  const n = (k: Change) => rows.filter((r) => r.change === k).length;
  const doneOf = (xs: EvaluatedItem[]) => xs.filter((x) => x.status === 'DONE').length;
  return { prevProjectId: prevP.id, prevYear: prevP.year, year: project.year, matched: rows.length,
    repeated: n('REPEATED'), fresh: n('NEW'), resolved: n('RESOLVED'),
    doneNow: doneOf(curItems), doneBefore: doneOf(prevItems), totalNow: curItems.length, totalBefore: prevItems.length,
    rows: rows.filter((r) => r.change !== 'SAME') };
}
