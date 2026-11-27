import { and, eq, gte, lte } from 'drizzle-orm';
import { schema } from '@/db';
import { addDaysJalali, compareJalali, jalaliWeekday, normalizeJalali, parseJalali } from '../jalali';
import { toEnDigits } from '../text';
import { type Ctx, canDo, forbidden, invalid, need, notFound, one, str, tenantOf, todayOf } from './core';
import { loadProject, listProjects } from './crm';
import { financeRows } from './finance';

const { timeEntries, projectAllocations, projects, users } = schema;

export const MAX_ENTRY_MINUTES = 16 * 60;
export const MAX_DAY_MINUTES = 24 * 60;

/** «۲:۳۰» (ساعت:دقیقه) یا «۲٫۵» / «2.5» (ساعت اعشاری) → دقیقه. */
export function parseDuration(v: unknown, label = 'مدت'): number {
  const raw = toEnDigits(String(v ?? '')).replace(/[٫,]/g, '.').replace(/٬/g, '').trim();
  if (raw === '') throw invalid(`${label} لازم است`);
  let min: number;
  const hm = raw.match(/^(\d{1,3}):([0-5]?\d)$/);
  if (hm) min = Number(hm[1]) * 60 + Number(hm[2]);
  else if (/^\d+(\.\d+)?$/.test(raw)) min = Math.round(Number(raw) * 60);
  else throw invalid(`${label} را به صورت ساعت (مثل ۲٫۵) یا ساعت:دقیقه (مثل ۲:۳۰) وارد کنید`);
  if (min <= 0) throw invalid(`${label} باید بیشتر از صفر باشد`);
  if (min > MAX_ENTRY_MINUTES) throw invalid(`${label} در یک ثبت نباید بیش از ۱۶ ساعت باشد`);
  return min;
}
/** شنبه‌ی همان هفته (هفته‌ی ایرانی از شنبه شروع می‌شود). */
export function weekStartOf(date: string): string {
  const j = parseJalali(date); if (!j) throw invalid('تاریخ معتبر نیست');
  return addDaysJalali(date, -jalaliWeekday(j))!;
}

async function userOf(ctx: Ctx, id: string) {
  return one(await ctx.db.select().from(users).where(and(eq(users.id, id), eq(users.tenantId, tenantOf(ctx)))), 'کاربر پیدا نشد');
}

/** ثبت ساعت کار خودِ کاربر روی پروژه‌ای که اجازه‌ی دیدنش را دارد. */
export async function logTime(ctx: Ctx, projectId: string, input: { date: unknown; duration: unknown; note?: unknown }) {
  need(ctx, 'time.log');
  await loadProject(ctx, projectId); // دسترسی به پروژه (تیم) را هم بررسی می‌کند
  const date = normalizeJalali(String(input.date ?? '')); if (!date) throw invalid('تاریخ (شمسی) معتبر نیست');
  if (compareJalali(date, todayOf(ctx)) > 0) throw invalid('برای تاریخ آینده نمی‌توان ساعت کار ثبت کرد');
  const minutes = parseDuration(input.duration);
  const t = tenantOf(ctx);
  const sameDay = (await ctx.db.select().from(timeEntries).where(and(eq(timeEntries.tenantId, t), eq(timeEntries.userId, ctx.userId), eq(timeEntries.workDate, date))));
  if (sameDay.reduce((s, x) => s + x.minutes, 0) + minutes > MAX_DAY_MINUTES) throw invalid('جمع ساعت ثبت‌شده در یک روز نمی‌تواند بیش از ۲۴ ساعت شود');
  const r = await ctx.db.insert(timeEntries).output().values({ tenantId: t, projectId, userId: ctx.userId, workDate: date, minutes, note: str(input.note, 'توضیح', 300, false) });
  return { id: r[0].id };
}

/** هر کاربر ردیف خودش را حذف می‌کند؛ مدیر زمان (time.manage) ردیف همه را. */
export async function deleteTimeEntry(ctx: Ctx, id: string) {
  const t = tenantOf(ctx);
  const e = one(await ctx.db.select().from(timeEntries).where(and(eq(timeEntries.id, id), eq(timeEntries.tenantId, t))), 'مورد پیدا نشد');
  if (e.userId !== ctx.userId) { if (!canDo(ctx, 'time.manage')) throw forbidden(); } else need(ctx, 'time.log');
  await ctx.db.delete(timeEntries).where(and(eq(timeEntries.id, id), eq(timeEntries.tenantId, t)));
}

/** ساعت‌های ثبت‌شده‌ی خود کاربر در بازه‌ی تاریخی (پیش‌فرض: هفته‌ی جاری). */
export async function myTime(ctx: Ctx, range?: { from?: string; to?: string }) {
  need(ctx, 'time.log');
  const today = todayOf(ctx);
  const from = normalizeJalali(range?.from) ?? weekStartOf(today), to = normalizeJalali(range?.to) ?? addDaysJalali(from, 6)!;
  const t = tenantOf(ctx);
  const rows = await ctx.db.select({ e: timeEntries, p: projects.title }).from(timeEntries).innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(and(eq(timeEntries.tenantId, t), eq(timeEntries.userId, ctx.userId), gte(timeEntries.workDate, from), lte(timeEntries.workDate, to)));
  const list = rows.map((r) => ({ id: r.e.id, date: r.e.workDate, minutes: r.e.minutes, note: r.e.note, projectId: r.e.projectId, project: r.p }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return { from, to, entries: list, total: list.reduce((s, x) => s + x.minutes, 0) };
}

/** پروژه‌هایی که کاربر می‌تواند روی آن‌ها ساعت ثبت کند (برای فهرست انتخاب). */
export async function loggableProjects(ctx: Ctx) {
  need(ctx, 'time.log');
  return (await listProjects(ctx)).map((p) => ({ id: p.id, label: `${p.customerName} — ${p.title}` }));
}

export async function setBudget(ctx: Ctx, projectId: string, hours: unknown) {
  need(ctx, 'time.manage'); await loadProject(ctx, projectId);
  const raw = toEnDigits(String(hours ?? '')).replace(/[٫,]/g, '.').trim();
  let minutes: number | null = null;
  if (raw !== '') { const h = Number(raw); if (!Number.isFinite(h) || h < 0 || h > 100000) throw invalid('بودجه‌ی زمان باید عددی (ساعت) باشد'); minutes = Math.round(h * 60); }
  await ctx.db.update(projects).set({ budgetMinutes: minutes }).where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantOf(ctx))));
}

export async function setAllocation(ctx: Ctx, projectId: string, userId: string, hours: unknown) {
  need(ctx, 'time.manage'); await loadProject(ctx, projectId);
  const u = await userOf(ctx, userId); if (u.role === 'CLIENT' || u.role === 'PLATFORM_ADMIN') throw invalid('کاربر نامعتبر است');
  const t = tenantOf(ctx);
  const raw = toEnDigits(String(hours ?? '')).replace(/[٫,]/g, '.').trim();
  await ctx.db.delete(projectAllocations).where(and(eq(projectAllocations.projectId, projectId), eq(projectAllocations.userId, userId), eq(projectAllocations.tenantId, t)));
  if (raw === '') return;
  const h = Number(raw); if (!Number.isFinite(h) || h < 0 || h > 100000) throw invalid('ساعت برنامه‌ریزی‌شده باید عدد باشد');
  if (h > 0) await ctx.db.insert(projectAllocations).values({ tenantId: t, projectId, userId, plannedMinutes: Math.round(h * 60) });
}

/** نمای زمان یک پروژه: بودجه، مصرف، برنامه‌ریزی و سهم هر نفر. نرخ و هزینه فقط به دارندگان time.rates نشان داده می‌شود. */
export async function projectTime(ctx: Ctx, projectId: string) {
  need(ctx, 'time.manage'); await loadProject(ctx, projectId);
  const t = tenantOf(ctx);
  const p = one(await ctx.db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.tenantId, t))));
  const ents = await ctx.db.select().from(timeEntries).where(and(eq(timeEntries.projectId, projectId), eq(timeEntries.tenantId, t)));
  const alloc = await ctx.db.select().from(projectAllocations).where(and(eq(projectAllocations.projectId, projectId), eq(projectAllocations.tenantId, t)));
  const us = await ctx.db.select().from(users).where(eq(users.tenantId, t));
  const showCost = canDo(ctx, 'time.rates');
  const ids = new Set([...ents.map((e) => e.userId), ...alloc.map((a) => a.userId)]);
  const people = [...ids].map((id) => { const u = us.find((x) => x.id === id);
    const actual = ents.filter((e) => e.userId === id).reduce((s, e) => s + e.minutes, 0), planned = alloc.find((a) => a.userId === id)?.plannedMinutes ?? 0;
    return { userId: id, name: u?.fullName ?? '—', actualMinutes: actual, plannedMinutes: planned, costRial: showCost ? Math.round(actual / 60 * (u?.hourlyRateRial ?? 0)) : null };
  }).sort((a, b) => b.actualMinutes - a.actualMinutes);
  const actual = ents.reduce((s, e) => s + e.minutes, 0);
  return { budgetMinutes: p.budgetMinutes, actualMinutes: actual, plannedMinutes: alloc.reduce((s, a) => s + a.plannedMinutes, 0), overBudget: p.budgetMinutes !== null && actual > p.budgetMinutes, people,
    recent: ents.sort((a, b) => b.workDate.localeCompare(a.workDate)).slice(0, 15).map((e) => ({ id: e.id, date: e.workDate, minutes: e.minutes, note: e.note, user: us.find((x) => x.id === e.userId)?.fullName ?? '—' })) };
}

/** بار کاری هفته‌ی مشخص برای هر نفر: ظرفیت هفتگی، ساعت ثبت‌شده، و برنامه‌ریزیِ باقی‌مانده‌ی پروژه‌ها. */
export async function weeklyLoad(ctx: Ctx, anyDate?: string) {
  need(ctx, 'time.manage');
  const t = tenantOf(ctx);
  const from = weekStartOf(normalizeJalali(anyDate) ?? todayOf(ctx)), to = addDaysJalali(from, 6)!;
  const us = (await ctx.db.select().from(users).where(and(eq(users.tenantId, t), eq(users.active, true)))).filter((u) => u.role !== 'CLIENT' && u.role !== 'PLATFORM_ADMIN');
  const all = await ctx.db.select().from(timeEntries).where(eq(timeEntries.tenantId, t));
  const alloc = await ctx.db.select().from(projectAllocations).where(eq(projectAllocations.tenantId, t));
  const rows = us.map((u) => {
    const mine = all.filter((e) => e.userId === u.id);
    const week = mine.filter((e) => e.workDate >= from && e.workDate <= to).reduce((s, e) => s + e.minutes, 0);
    const remaining = alloc.filter((a) => a.userId === u.id).reduce((s, a) => s + Math.max(0, a.plannedMinutes - mine.filter((e) => e.projectId === a.projectId).reduce((x, e) => x + e.minutes, 0)), 0);
    const cap = u.weeklyMinutes;
    return { userId: u.id, name: u.fullName, capacityMinutes: cap, weekMinutes: week, remainingPlannedMinutes: remaining,
      loadPercent: cap ? Math.round(week / cap * 100) : null, weeksToClear: cap ? Math.round(remaining / cap * 10) / 10 : null };
  }).sort((a, b) => (b.loadPercent ?? -1) - (a.loadPercent ?? -1) || a.name.localeCompare(b.name, 'fa'));
  return { from, to, rows };
}

/** سودآوری پروژه‌ها (فقط مدیر): حق‌الزحمه و دریافتی منهای هزینه‌ی ساعت‌ها با نرخ فعلی هر نفر. */
export async function profitability(ctx: Ctx) {
  need(ctx, 'time.rates');
  const t = tenantOf(ctx);
  const us = new Map((await ctx.db.select().from(users).where(eq(users.tenantId, t))).map((u) => [u.id, u.hourlyRateRial ?? 0] as const));
  const ents = await ctx.db.select().from(timeEntries).where(eq(timeEntries.tenantId, t));
  const budgets = new Map((await ctx.db.select({ id: projects.id, b: projects.budgetMinutes }).from(projects).where(eq(projects.tenantId, t))).map((x) => [x.id, x.b] as const));
  const fin = await financeRows(ctx);
  let missingRate = 0;
  const noRate = new Set<string>();
  const rows = fin.map((f) => {
    const mine = ents.filter((e) => e.projectId === f.projectId);
    const minutes = mine.reduce((s, e) => s + e.minutes, 0);
    const cost = Math.round(mine.reduce((s, e) => s + e.minutes / 60 * (us.get(e.userId) ?? 0), 0));
    for (const e of mine) if (!(us.get(e.userId) ?? 0)) noRate.add(e.userId);
    const budget = budgets.get(f.projectId) ?? null;
    return { ...f, minutes, costRial: cost, budgetMinutes: budget,
      marginRial: f.fee === null ? null : f.fee - cost, marginPercent: f.fee ? Math.round((f.fee - cost) / f.fee * 100) : null,
      cashMarginRial: f.received - cost, feePerHourRial: minutes > 0 && f.fee !== null ? Math.round(f.fee / (minutes / 60)) : null };
  }).filter((r) => r.minutes > 0 || r.budgetMinutes !== null);
  missingRate = noRate.size;
  return { rows, usersWithoutRate: missingRate,
    totals: { fee: rows.reduce((s, r) => s + (r.fee ?? 0), 0), received: rows.reduce((s, r) => s + r.received, 0), cost: rows.reduce((s, r) => s + r.costRial, 0), minutes: rows.reduce((s, r) => s + r.minutes, 0) } };
}
void notFound;
