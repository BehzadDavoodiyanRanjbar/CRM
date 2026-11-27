import { and, asc, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { dashboard } from '../engine/evaluate';
import { rowToSection } from './items';
import { type Ctx, forbidden, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';
import { evaluatedForProject } from './execution';
import { loadProject } from './crm';
import { getWeights } from './weights';
import { FIN_KIND_LABELS } from './fin-statements';
import { DOCS_LABELS, MISMATCH_LABELS, QC_LABELS, STATUS_LABELS } from '../rules/constants';
import { RISK_LEVEL_LABELS } from '../rules/risk';
import { DOSSIER_LABELS, type DossierType } from '../labels';
import { isoToJalali, normalizeJalali } from '../jalali';
import { draftConclusion } from '../report/conclusion';
import type { ReportData, ReportItem, ReportVariant } from '../report/types';

const { checklists, checklistSections, finStatements, finRemarks, projectMeetings, projectReports, tenants, users } = schema;

async function names(ctx: Ctx) {
  return new Map((await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, tenantOf(ctx)))).map((u) => [u.id, u.n]));
}

// ---------- خلاصه‌ی جلسات ----------
export async function listMeetings(ctx: Ctx, projectId: string) {
  need(ctx, 'report.project'); await loadProject(ctx, projectId);
  const rows = await ctx.db.select().from(projectMeetings).where(and(eq(projectMeetings.tenantId, tenantOf(ctx)), eq(projectMeetings.projectId, projectId)));
  const nm = await names(ctx);
  return rows.sort((a, b) => b.meetingDate.localeCompare(a.meetingDate) || b.createdAt.getTime() - a.createdAt.getTime())
    .map((m) => ({ id: m.id, date: m.meetingDate, title: m.title, attendees: m.attendees, summary: m.summary, decisions: m.decisions, authorId: m.authorId, author: nm.get(m.authorId) ?? '—' }));
}

export async function addMeeting(ctx: Ctx, projectId: string, input: { date: unknown; title: unknown; attendees?: unknown; summary: unknown; decisions?: unknown }) {
  need(ctx, 'meeting.write'); await loadProject(ctx, projectId);
  const date = normalizeJalali(String(input.date ?? '')); if (!date) throw invalid('تاریخ جلسه را درست (شمسی) بنویسید');
  const row = { tenantId: tenantOf(ctx), projectId, meetingDate: date, title: str(input.title, 'عنوان جلسه', 200)!, attendees: str(input.attendees, 'حاضران', 500, false),
    summary: str(input.summary, 'خلاصه‌ی جلسه', 8000)!, decisions: str(input.decisions, 'تصمیم‌ها', 4000, false), authorId: ctx.userId };
  return { id: (await ctx.db.insert(projectMeetings).output().values(row))[0].id };
}

export async function deleteMeeting(ctx: Ctx, id: string) {
  need(ctx, 'meeting.write'); const t = tenantOf(ctx);
  const m = one(await ctx.db.select().from(projectMeetings).where(and(eq(projectMeetings.id, id), eq(projectMeetings.tenantId, t))), 'جلسه پیدا نشد');
  await loadProject(ctx, m.projectId);
  if (ctx.role !== 'FIRM_MANAGER' && m.authorId !== ctx.userId) throw forbidden('فقط مدیر یا ثبت‌کننده می‌تواند جلسه را حذف کند');
  await ctx.db.delete(projectMeetings).where(and(eq(projectMeetings.id, id), eq(projectMeetings.tenantId, t)));
}

// ---------- نتیجه‌گیری ----------
export async function saveConclusion(ctx: Ctx, projectId: string, text: unknown) {
  need(ctx, 'report.project'); await loadProject(ctx, projectId);
  const t = tenantOf(ctx); const v = str(text, 'نتیجه‌گیری', 12000, false);
  const cur = (await ctx.db.select().from(projectReports).where(and(eq(projectReports.projectId, projectId), eq(projectReports.tenantId, t))))[0];
  if (cur) await ctx.db.update(projectReports).set({ conclusion: v, updatedById: ctx.userId, updatedAt: new Date() }).where(and(eq(projectReports.id, cur.id), eq(projectReports.tenantId, t)));
  else await ctx.db.insert(projectReports).values({ tenantId: t, projectId, conclusion: v, updatedById: ctx.userId });
}

// ---------- داده‌ی گزارش ----------
/** همه‌ی داده‌ی گزارش یک پروژه. نسخه‌ی مشتری هرگز نظر رسیدگی‌کنندگان، وضعیت تأییدها، مسئول آیتم، جلسات، ریسک و متن ایرادهای صورت مالی را نمی‌گیرد. */
export async function projectReportData(ctx: Ctx, projectId: string, variant: ReportVariant): Promise<ReportData> {
  need(ctx, 'report.project');
  const internal = variant === 'INTERNAL';
  const { project, customer, dossier, team } = await loadProject(ctx, projectId);
  const t = tenantOf(ctx); const today = todayOf(ctx);
  const all = await evaluatedForProject(ctx, projectId, project);
  const live = all.filter((i) => i.published);
  const dash = dashboard(all, await getWeights(ctx));
  const nm = await names(ctx);
  const cl = (await ctx.db.select().from(checklists).where(and(eq(checklists.projectId, projectId), eq(checklists.tenantId, t))))[0];
  const secs = cl ? (await ctx.db.select().from(checklistSections).where(and(eq(checklistSections.checklistId, cl.id), eq(checklistSections.tenantId, t)))).map(rowToSection).sort((a, b) => a.sortOrder - b.sortOrder) : [];
  const inReport = live.filter((i) => i.finalStatus !== 'OUT_OF_CONTRACT');
  const toItem = (i: (typeof live)[number]): ReportItem => ({
    code: i.code ?? '', title: i.title, statusLabel: i.finalStatus ? STATUS_LABELS[i.finalStatus] : '—', plannedDate: i.plannedDate, doneDate: i.doneDate,
    docsLabel: i.docs ? DOCS_LABELS[i.docs] : null, mismatch: i.mismatch, mismatchLabel: MISMATCH_LABELS[i.mismatch], amountRial: i.amountRial,
    correctiveAction: i.correctiveAction, legalRef: i.legalRef,
    assignee: internal ? (i.assigneeId ? nm.get(i.assigneeId) ?? null : null) : null, qcLabel: internal && i.qc ? QC_LABELS[i.qc] : null,
    notes: internal ? i.notes : null, riskLabel: internal && i.riskLevel ? RISK_LEVEL_LABELS[i.riskLevel] : null,
  });
  const sections = secs.map((s) => ({ title: s.title, items: inReport.filter((i) => i.sectionId === s.id).sort((a, b) => a.sortOrder - b.sortOrder).map(toItem) })).filter((s) => s.items.length);
  const findings = inReport.filter((i) => i.mismatch !== 'NONE').map(toItem);
  const findingsAmountRial = findings.reduce((a, f) => a + (f.amountRial ?? 0), 0);

  const sts = await ctx.db.select().from(finStatements).where(and(eq(finStatements.tenantId, t), eq(finStatements.projectId, projectId)));
  sts.sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.createdAt.getTime() - a.createdAt.getTime());
  const rem = sts.length ? await ctx.db.select().from(finRemarks).where(and(eq(finRemarks.tenantId, t), inArray(finRemarks.statementId, sts.map((s) => s.id)))).orderBy(asc(finRemarks.createdAt)) : [];
  const statements = sts.map((s) => {
    const r = rem.filter((x) => x.statementId === s.id);
    return { kindLabel: FIN_KIND_LABELS[s.kind as keyof typeof FIN_KIND_LABELS] ?? s.kind, periodEnd: s.periodEnd, periodLabel: s.periodLabel, software: s.software, rowCount: s.rowCount,
      totalDebit: s.totalDebit, totalCredit: s.totalCredit, balanced: s.totalDebit === null || s.totalCredit === null ? null : s.totalDebit === s.totalCredit, byClient: s.uploadedByClient,
      openRemarks: r.filter((x) => x.status === 'OPEN').length, resolvedRemarks: r.filter((x) => x.status !== 'OPEN').length,
      remarks: internal ? r.map((x) => ({ text: x.text, open: x.status === 'OPEN', author: nm.get(x.authorId) ?? '—', date: isoToJalali(x.createdAt.toISOString()) })) : [] };
  });

  const meetings = internal ? (await listMeetings(ctx, projectId)).sort((a, b) => a.date.localeCompare(b.date)).map((m) => ({ date: m.date, title: m.title, attendees: m.attendees, summary: m.summary, decisions: m.decisions, author: m.author })) : [];
  const firm = (await ctx.db.select({ n: tenants.name }).from(tenants).where(eq(tenants.id, t)))[0]?.n ?? '';
  const counts = Object.entries(dash.counts).filter(([k, v]) => v && k !== 'OUT_OF_CONTRACT').map(([k, v]) => ({ label: STATUS_LABELS[k as keyof typeof STATUS_LABELS].replace(/^\S+\s/, ''), count: v as number }));
  const summary = {
    total: dash.total, done: dash.done, physicalPct: dash.physical, weightedPct: dash.weighted, approvedPct: dash.approvedProgress, counts,
    draftItems: dash.draft, outOfContract: dash.outOfContract, waitingSupervisor: dash.waitingSupervisor, waitingManager: dash.waitingManager,
    groups: dash.groups.filter((g) => g.total > 0).map((g) => ({ group: g.group, total: g.total, done: g.done, pct: g.progress })),
  };
  const base = { projectTitle: project.title, year: project.year, summary, findings, findingsAmountRial, statements };
  const saved = (await ctx.db.select().from(projectReports).where(and(eq(projectReports.projectId, projectId), eq(projectReports.tenantId, t))))[0];
  const conclusion = saved?.conclusion?.trim() ? { text: saved.conclusion, isDraft: false } : { text: draftConclusion(base), isDraft: true };
  return {
    variant, firm, customerName: customer.name, customerNationalId: customer.nationalId, dossierTitle: dossier.title, dossierType: DOSSIER_LABELS[dossier.type as DossierType] ?? dossier.type,
    projectTitle: project.title, year: project.year, startDate: project.startDate, team: team?.name ?? null, today, preparedBy: nm.get(ctx.userId) ?? '',
    summary, sections, findings, findingsAmountRial, statements, meetings,
    topRisks: internal ? dash.risk.top.slice(0, 8).map((r) => ({ title: r.title, level: RISK_LEVEL_LABELS[r.level], score: r.score })) : [],
    conclusion,
  };
}

/** متن نتیجه‌گیری برای فرم: ذخیره‌شده، یا پیش‌نویس تازه از یافته‌ها. */
export async function conclusionForForm(ctx: Ctx, projectId: string, fresh: boolean) {
  const d = await projectReportData(ctx, projectId, 'INTERNAL');
  const saved = !d.conclusion.isDraft;
  if (fresh) return { text: draftConclusion(d), saved: false, fresh: true };
  return { text: d.conclusion.text, saved, fresh: false };
}
void notFound;
