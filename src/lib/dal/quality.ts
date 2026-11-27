import { and, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { parseJalali } from '../jalali';
import { type Ctx, invalid, need, one, str, tenantOf, todayOf } from './core';
import { listProjects, loadProject } from './crm';
import { notify, queueFlush } from './notifications';

const { independenceDeclarations, qcReviews, users, projects, teamMembers, checklistItems, checklists } = schema;

export const currentYear = (ctx: Ctx) => parseJalali(todayOf(ctx))?.y ?? 1400;
const yearOf = (v: unknown, ctx: Ctx) => { const y = v === undefined || v === null || v === '' ? currentYear(ctx) : Number(v); if (!Number.isInteger(y) || y < 1300 || y > 1500) throw invalid('سال شمسی نامعتبر است'); return y; };

/**
 * فهرست نمونه‌ی کنترل کیفیت موسسه. این فهرست عمومی و برای شروع است؛ بندهای آن باید با استاندارد/دستورالعمل
 * رسمی کنترل کیفیتی که موسسه‌ی شما ملزم به رعایت آن است (مثلاً الزامات جامعه‌ی حسابداران رسمی یا سازمان حسابرسی) تطبیق داده شود.
 */
export const QC_GROUPS: { key: string; title: string; items: { key: string; label: string }[] }[] = [
  { key: 'lead', title: 'مسئولیت مدیریت برای کیفیت', items: [
    { key: 'lead.policy', label: 'سیاست‌ها و رویه‌های کنترل کیفیت مکتوب است و به همه‌ی کارکنان ابلاغ شده است' },
    { key: 'lead.owner', label: 'مسئول (یا مسئولان) نظام کنترل کیفیت موسسه مشخص و دارای اختیار کافی است' }] },
  { key: 'eth', title: 'الزامات اخلاقی و استقلال', items: [
    { key: 'eth.annual', label: 'از همه‌ی کارکنان اظهار استقلال سالانه گرفته شده است' },
    { key: 'eth.project', label: 'برای هر کار، اظهار استقلال پروژه‌ای از اعضای تیم گرفته شده است' },
    { key: 'eth.threats', label: 'تهدیدهای استقلال (مالی، آشنایی، خودبازبینی و …) شناسایی و اقدام مناسب ثبت شده است' },
    { key: 'eth.confid', label: 'تعهد رازداری اطلاعات مشتریان از کارکنان گرفته شده است' }] },
  { key: 'acc', title: 'پذیرش و ادامه‌ی همکاری با مشتری', items: [
    { key: 'acc.accept', label: 'پیش از پذیرش مشتری جدید، صلاحیت و ریسک او و توان موسسه ارزیابی می‌شود' },
    { key: 'acc.contract', label: 'برای هر کار قرارداد یا شرح خدمات مکتوب و امضاشده وجود دارد' },
    { key: 'acc.reassess', label: 'ادامه‌ی همکاری با مشتریان هر سال بازبینی می‌شود' }] },
  { key: 'hr', title: 'منابع انسانی', items: [
    { key: 'hr.hire', label: 'جذب و ارزیابی کارکنان بر پایه‌ی صلاحیت حرفه‌ای انجام می‌شود' },
    { key: 'hr.train', label: 'آموزش حرفه‌ای مستمر کارکنان برنامه‌ریزی و ثبت می‌شود' },
    { key: 'hr.assign', label: 'تخصیص افراد به کارها با توجه به تجربه و صلاحیت آن‌ها انجام می‌شود' }] },
  { key: 'eng', title: 'اجرای کار', items: [
    { key: 'eng.guide', label: 'راهنما و چک‌لیست استاندارد برای هر نوع کار به کار گرفته می‌شود' },
    { key: 'eng.super', label: 'کار اعضای تیم توسط سرپرست نظارت و بررسی می‌شود' },
    { key: 'eng.review', label: 'برای کارهای پرریسک، بررسی مستقل (کنترل کیفیت کار) انجام می‌شود' },
    { key: 'eng.consult', label: 'مشورت درباره‌ی موضوعات دشوار انجام و نتیجه‌ی آن مستند می‌شود' },
    { key: 'eng.file', label: 'پرونده‌ی کار در مهلت مقرر تکمیل و بایگانی می‌شود' }] },
  { key: 'mon', title: 'پایش', items: [
    { key: 'mon.annual', label: 'هر سال اثربخشی نظام کنترل کیفیت (از جمله بررسی نمونه‌ای پرونده‌ها) پایش می‌شود' },
    { key: 'mon.defects', label: 'نواقص شناسایی‌شده ثبت و تا رفع آن‌ها پیگیری می‌شود' }] },
];
const QC_KEYS = new Set(QC_GROUPS.flatMap((g) => g.items.map((i) => i.key)));

// ---------- اظهار استقلال ----------
/** اظهار استقلال خودِ کاربر؛ بدون projectId = اظهار سالانه‌ی موسسه، با projectId = اظهار همان کار. ثبت دوباره، اظهار قبلی را جایگزین می‌کند. */
export async function declareIndependence(ctx: Ctx, input: { year?: unknown; projectId?: string | null; hasConflict: boolean; note?: unknown }) {
  need(ctx, 'quality.declare');
  const t = tenantOf(ctx);
  let year = yearOf(input.year, ctx); let projectId: string | null = null; let label = 'اظهار سالانه';
  if (input.projectId) { const { project } = await loadProject(ctx, input.projectId); projectId = project.id; year = project.year; label = `پروژه «${project.title}»`; }
  const note = str(input.note, 'توضیح', 1000, false);
  if (input.hasConflict && (!note || note.length < 3)) throw invalid('اگر مورد تهدید استقلال یا تعارض منافع دارید، آن را شرح دهید');
  const rows = await ctx.db.select().from(independenceDeclarations).where(and(eq(independenceDeclarations.tenantId, t), eq(independenceDeclarations.userId, ctx.userId), eq(independenceDeclarations.year, year)));
  const prev = rows.find((r) => (r.projectId ?? null) === projectId);
  if (prev) await ctx.db.update(independenceDeclarations).set({ hasConflict: input.hasConflict, note: input.hasConflict ? note : null, declaredAt: new Date() }).where(eq(independenceDeclarations.id, prev.id));
  else await ctx.db.insert(independenceDeclarations).values({ tenantId: t, userId: ctx.userId, year, projectId, hasConflict: input.hasConflict, note: input.hasConflict ? note : null });
  if (input.hasConflict) {
    const me = (await ctx.db.select({ n: users.fullName }).from(users).where(eq(users.id, ctx.userId)))[0]?.n ?? '';
    const mgrs = (await ctx.db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, t), eq(users.role, 'FIRM_MANAGER'), eq(users.active, true)))).map((u) => u.id);
    await notify(ctx.db, t, mgrs, { kind: 'INDEPENDENCE_CONFLICT', subject: 'اعلام تهدید استقلال', body: `${me} در ${label} (سال ${year}) تهدید استقلال یا تعارض منافع اعلام کرد: ${note}`, link: '/quality' }, true);
    await queueFlush(ctx.db, t);
  }
}

/** وضعیت اظهارهای خودِ کاربر در یک سال: اظهار سالانه + همه‌ی پروژه‌های قابل‌دیدن آن سال. */
export async function myIndependence(ctx: Ctx, yearIn?: unknown) {
  need(ctx, 'quality.declare');
  const year = yearOf(yearIn, ctx); const t = tenantOf(ctx);
  const mine = await ctx.db.select().from(independenceDeclarations).where(and(eq(independenceDeclarations.tenantId, t), eq(independenceDeclarations.userId, ctx.userId), eq(independenceDeclarations.year, year)));
  const pick = (pid: string | null) => { const r = mine.find((x) => (x.projectId ?? null) === pid); return r ? { hasConflict: r.hasConflict, note: r.note, at: r.declaredAt } : null; };
  const projs = (await listProjects(ctx)).filter((p) => p.year === year);
  return { year, annual: pick(null), projects: projs.map((p) => ({ id: p.id, title: p.title, customer: p.customerName, decl: pick(p.id) })) };
}

/** نمای مدیر: چه کسی اظهار نداده و چه تهدیدهایی اعلام شده است. */
export async function independenceOverview(ctx: Ctx, yearIn?: unknown) {
  need(ctx, 'quality.manage');
  const year = yearOf(yearIn, ctx); const t = tenantOf(ctx);
  const us = (await ctx.db.select().from(users).where(and(eq(users.tenantId, t), eq(users.active, true)))).filter((u) => u.role === 'FIRM_MANAGER' || u.role === 'SUPERVISOR' || u.role === 'STAFF');
  const decls = await ctx.db.select().from(independenceDeclarations).where(and(eq(independenceDeclarations.tenantId, t), eq(independenceDeclarations.year, year)));
  const projs = await ctx.db.select().from(projects).where(and(eq(projects.tenantId, t), eq(projects.year, year)));
  const teamIds = [...new Set(projs.map((p) => p.teamId).filter((x): x is string => !!x))];
  const members = teamIds.length ? await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.tenantId, t), inArray(teamMembers.teamId, teamIds))) : [];
  const title = new Map(projs.map((p) => [p.id, p.title]));
  const rows = us.map((u) => {
    const mine = decls.filter((d) => d.userId === u.id);
    const required = projs.filter((p) => p.teamId && members.some((m) => m.teamId === p.teamId && m.userId === u.id));
    const done = required.filter((p) => mine.some((d) => d.projectId === p.id));
    const annual = mine.find((d) => d.projectId === null) ?? null;
    return { userId: u.id, name: u.fullName, annual: annual ? { hasConflict: annual.hasConflict } : null, requiredProjects: required.length, declaredProjects: done.length,
      missingProjects: required.filter((p) => !mine.some((d) => d.projectId === p.id)).map((p) => ({ id: p.id, title: p.title })) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  const conflicts = decls.filter((d) => d.hasConflict).map((d) => ({ user: us.find((u) => u.id === d.userId)?.fullName ?? '—', scope: d.projectId ? `پروژه «${title.get(d.projectId) ?? ''}»` : 'سالانه', note: d.note ?? '', at: d.declaredAt }));
  return { year, rows, conflicts, annualDone: rows.filter((r) => r.annual).length, usersTotal: rows.length,
    projectDone: rows.reduce((s, r) => s + r.declaredProjects, 0), projectRequired: rows.reduce((s, r) => s + r.requiredProjects, 0) };
}

// ---------- چک‌لیست کنترل کیفیت موسسه ----------
export async function saveQcReview(ctx: Ctx, yearIn: unknown, itemKey: string, status: string, note?: unknown) {
  need(ctx, 'quality.manage');
  const year = yearOf(yearIn, ctx); const t = tenantOf(ctx);
  if (!QC_KEYS.has(itemKey)) throw invalid('بند نامعتبر است');
  if (!['OK', 'IMPROVE', 'NA'].includes(status)) throw invalid('وضعیت نامعتبر است');
  const n = str(note, 'توضیح', 1000, false);
  if (status === 'IMPROVE' && !n) throw invalid('برای «نیازمند بهبود» اقدام یا توضیح را بنویسید');
  const prev = (await ctx.db.select().from(qcReviews).where(and(eq(qcReviews.tenantId, t), eq(qcReviews.year, year), eq(qcReviews.itemKey, itemKey))))[0];
  if (prev) await ctx.db.update(qcReviews).set({ status, note: n, byId: ctx.userId, updatedAt: new Date() }).where(eq(qcReviews.id, prev.id));
  else await ctx.db.insert(qcReviews).values({ tenantId: t, year, itemKey, status, note: n, byId: ctx.userId });
}

export async function qcOverview(ctx: Ctx, yearIn?: unknown) {
  need(ctx, 'quality.manage');
  const year = yearOf(yearIn, ctx); const t = tenantOf(ctx);
  const saved = new Map((await ctx.db.select().from(qcReviews).where(and(eq(qcReviews.tenantId, t), eq(qcReviews.year, year)))).map((r) => [r.itemKey, r] as const));
  const names = new Map((await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, t))).map((u) => [u.id, u.n]));
  const ind = await independenceOverview(ctx, year);
  // شواهدی که خود سامانه دارد (کمکی؛ ارزیابی نهایی با مدیر است)
  const items = await ctx.db.select({ s: checklistItems.status, a: checklistItems.supervisorApproval }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId)).innerJoin(projects, eq(projects.id, checklists.projectId))
    .where(and(eq(checklistItems.tenantId, t), eq(projects.year, year), eq(checklistItems.status, 'DONE')));
  const approved = items.filter((i) => i.a === 'APPROVED').length;
  const auto: Record<string, string> = {
    'eth.annual': `طبق سامانه: ${ind.annualDone} از ${ind.usersTotal} نفر اظهار سالانه داده‌اند`,
    'eth.project': `طبق سامانه: ${ind.projectDone} از ${ind.projectRequired} اظهار پروژه‌ای ثبت شده است`,
    'eng.super': items.length ? `طبق سامانه: ${approved} از ${items.length} آیتم انجام‌شده‌ی سال ${year} تأیید سرپرست دارد` : '',
  };
  const groups = QC_GROUPS.map((g) => ({ key: g.key, title: g.title, items: g.items.map((i) => { const r = saved.get(i.key);
    return { key: i.key, label: i.label, status: (r?.status ?? null) as 'OK' | 'IMPROVE' | 'NA' | null, note: r?.note ?? '', by: r ? names.get(r.byId) ?? '' : '', at: r?.updatedAt ?? null, auto: auto[i.key] || '' }; }) }));
  const all = groups.flatMap((g) => g.items); const ok = all.filter((i) => i.status === 'OK').length, na = all.filter((i) => i.status === 'NA').length;
  return { year, groups, total: all.length, ok, improve: all.filter((i) => i.status === 'IMPROVE').length, na, pending: all.filter((i) => !i.status).length, percentOk: all.length - na ? Math.round(ok / (all.length - na) * 100) : 0 };
}
void one;
