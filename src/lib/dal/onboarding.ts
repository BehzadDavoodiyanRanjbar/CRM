import { and, count, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { type Ctx, need, tenantOf } from './core';

const { users, teams, customers, projects, checklists, checklistItems, timeEntries, tenants } = schema;

/** تعداد ردیف‌های یک جدول برای این موسسه (سازگار با هر دو پایگاه داده) */
async function has(ctx: Ctx, table: typeof customers | typeof projects | typeof checklists | typeof checklistItems | typeof timeEntries, t: string): Promise<boolean> {
  const r = await ctx.db.select({ n: count() }).from(table).where(eq(table.tenantId, t));
  return Number(r[0]?.n ?? 0) > 0;
}

export interface OnboardingStep { key: string; title: string; why: string; href: string; done: boolean; optional?: boolean; guide?: string }

/** وضعیت «راه‌اندازی موسسه»؛ مراحل از روی داده‌ی واقعی موسسه تیک می‌خورند. فقط مدیر. */
export async function onboardingStatus(ctx: Ctx): Promise<{ steps: OnboardingStep[]; done: number; total: number; complete: boolean }> {
  need(ctx, 'user.manage');
  const t = tenantOf(ctx);
  const staffRows = await ctx.db.select({ id: users.id, role: users.role, totp: users.totpEnabled }).from(users).where(and(eq(users.tenantId, t), eq(users.active, true)));
  const staffOnly = staffRows.filter((u) => u.role !== 'CLIENT');
  const hasTeam = Number((await ctx.db.select({ n: count() }).from(teams).where(and(eq(teams.tenantId, t), eq(teams.active, true))))[0]?.n ?? 0) > 0;
  const hasCustomer = await has(ctx, customers, t);
  const hasProject = await has(ctx, projects, t);
  const hasList = await has(ctx, checklists, t);
  const hasItems = hasList && (await has(ctx, checklistItems, t));
  const hasTime = await has(ctx, timeEntries, t);
  const smtp = (await ctx.db.select({ j: tenants.smtpJson }).from(tenants).where(eq(tenants.id, t)))[0]?.j ?? '{}';
  let mailSet = false; try { mailSet = Boolean((JSON.parse(smtp) as { host?: string }).host); } catch { /* ignore */ }
  const me = staffRows.find((u) => u.id === ctx.userId);
  const steps: OnboardingStep[] = [
    { key: 'users', title: 'همکاران را اضافه کنید', why: 'برای هر همکار یک حساب جدا بسازید (مدیر، سرپرست، کارشناس) تا سابقه‌ی کارها به نام هر نفر ثبت شود.', href: '/admin/users', done: staffOnly.length >= 2, guide: 'users' },
    { key: 'team', title: 'یک تیم بسازید', why: 'سرپرست و کارشناسان را در یک تیم بگذارید؛ سرپرست تأییدهای مرحله‌ی اول و تیکت‌های تیم را می‌بیند.', href: '/admin/teams', done: hasTeam, guide: 'teams' },
    { key: 'customer', title: 'اولین مشتری را ثبت کنید', why: 'نام و شناسه‌ی ملی مشتری را بنویسید؛ سپس برایش «پرونده» (مثلاً حسابرسی یا مالیاتی) باز کنید.', href: '/customers', done: hasCustomer, guide: 'customers' },
    { key: 'project', title: 'اولین پروژه را بسازید', why: 'پروژه برای یک سال مالی و یک پرونده ساخته می‌شود؛ تیم و تاریخ شروع را انتخاب کنید.', href: '/projects', done: hasProject, guide: 'projects' },
    { key: 'checklist', title: 'برای پروژه چک‌لیست بسازید', why: 'از «کتابخانه‌ی قالب‌ها» چک‌لیست آماده را انتخاب کنید و کارها را به همکاران بسپارید.', href: '/projects', done: hasItems, guide: 'builder' },
    { key: 'time', title: 'اولین ساعت کار را ثبت کنید', why: 'هر همکار ساعت کارش را روی پروژه ثبت می‌کند تا بودجه‌ی زمان و سودآوری دیده شود.', href: '/time', done: hasTime, guide: 'time' },
    { key: 'twofa', title: 'ورود دومرحله‌ای حساب خودتان', why: 'برای امنیت بیشتر حساب مدیر، کد ۶ رقمی برنامه‌ی روی گوشی را هم لازم کنید.', href: '/account', done: Boolean(me?.totp), optional: true, guide: 'account' },
    { key: 'mail', title: 'ایمیل موسسه را تنظیم کنید', why: 'برای ارسال اعلان و کد تأیید از ایمیل خود موسسه. اگر انجام ندهید، ایمیل سامانه استفاده می‌شود.', href: '/admin/email', done: mailSet, optional: true, guide: 'email' },
  ];
  const req = steps.filter((s) => !s.optional);
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, complete: req.every((s) => s.done) };
}
