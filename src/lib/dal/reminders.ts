import { and, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { addDaysJalali, compareJalali, jalaliWeekday, parseJalali, todayJalali } from '../jalali';
import { toFaDigits } from '../text';
import { evaluateAll } from '../engine/evaluate';
import { sendSmsMessage, smsConfigured } from '../sms';
import { type Ctx, need, tenantOf } from './core';
import { rowToItem } from './items';
import { notify, queueFlush, responsibleUsers } from './notifications';

const { tenants, users, projects, checklists, checklistItems, tickets, ticketMessages, contracts, payments, reminderLog } = schema;

export interface ReminderSettings {
  enabled: boolean; email: boolean; sms: boolean;
  dueSoonDays: number; ticketHours: number; contractDays: number;
  kinds: { items: boolean; approvals: boolean; tickets: boolean; contracts: boolean; receivables: boolean };
}
export const REMINDER_DEFAULTS: ReminderSettings = {
  enabled: true, email: true, sms: false, dueSoonDays: 3, ticketHours: 48, contractDays: 30,
  kinds: { items: true, approvals: true, tickets: true, contracts: true, receivables: true },
};
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export function parseReminderSettings(json: string | null | undefined): ReminderSettings {
  let o: Partial<ReminderSettings> & { kinds?: Partial<ReminderSettings['kinds']> } = {};
  try { o = JSON.parse(json ?? '{}') ?? {}; } catch { /* خالی */ }
  const d = REMINDER_DEFAULTS; const k: Partial<ReminderSettings['kinds']> = o.kinds ?? {};
  const b = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  return { enabled: b(o.enabled, d.enabled), email: b(o.email, d.email), sms: b(o.sms, d.sms),
    dueSoonDays: clamp(o.dueSoonDays, 0, 30, d.dueSoonDays), ticketHours: clamp(o.ticketHours, 1, 720, d.ticketHours), contractDays: clamp(o.contractDays, 1, 365, d.contractDays),
    kinds: { items: b(k.items, true), approvals: b(k.approvals, true), tickets: b(k.tickets, true), contracts: b(k.contracts, true), receivables: b(k.receivables, true) } };
}

export async function getReminderSettings(ctx: Ctx) {
  need(ctx, 'email.settings');
  const t = (await ctx.db.select().from(tenants).where(eq(tenants.id, tenantOf(ctx))))[0];
  return parseReminderSettings(t?.reminderJson);
}
export async function setReminderSettings(ctx: Ctx, input: Partial<ReminderSettings> & { kinds?: Partial<ReminderSettings['kinds']> }) {
  need(ctx, 'email.settings');
  const s = parseReminderSettings(JSON.stringify(input));
  await ctx.db.update(tenants).set({ reminderJson: JSON.stringify(s) }).where(eq(tenants.id, tenantOf(ctx)));
}
export async function recentReminders(ctx: Ctx, limit = 30) {
  need(ctx, 'email.settings');
  const rows = await ctx.db.select().from(reminderLog).where(eq(reminderLog.tenantId, tenantOf(ctx)));
  const names = new Map((await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, tenantOf(ctx)))).map((u) => [u.id, u.n]));
  return rows.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime()).slice(0, limit).map((r) => ({ id: r.id, kind: r.kind, user: names.get(r.userId) ?? '—', channels: r.channels ?? '', at: r.sentAt }));
}

export const tehranHour = (now: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', hourCycle: 'h23' }).format(now));
export const SEND_FROM = 8, SEND_UNTIL = 20; // فقط ساعت ۸ تا ۲۰ به وقت تهران

interface Msg { userId: string; kind: string; key: string; subject: string; body: string; link: string | null; sms?: string }
const fa = (n: number) => toFaDigits(String(n));

/** ساخت پیام‌های یادآوری یک موسسه (بدون ارسال). کلید هر پیام برای جلوگیری از تکرار است. */
export async function buildReminders(db: Db, tenantId: string, s: ReminderSettings, today: string, now: Date): Promise<Msg[]> {
  const out: Msg[] = [];
  const push = (m: Msg) => out.push(m);
  const mgrs = (await db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.role, 'FIRM_MANAGER'), eq(users.active, true)))).map((u) => u.id);
  const projs = await db.select().from(projects).where(eq(projects.tenantId, tenantId));
  const pById = new Map(projs.map((p) => [p.id, p]));

  if (s.kinds.items || s.kinds.approvals) {
    const rows = await db.select({ pid: checklists.projectId, i: checklistItems }).from(checklistItems).innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(and(eq(checklists.tenantId, tenantId), eq(checklistItems.tenantId, tenantId), eq(checklistItems.published, true)));
    const byProject = new Map<string, typeof rows>(); for (const r of rows) { const a = byProject.get(r.pid) ?? []; a.push(r); byProject.set(r.pid, a); }
    const soon = new Map<string, { due: number; late: number; pid: string }>();
    const waitSup = new Map<string, number>(), waitMgr = new Map<string, number>();
    for (const [pid, rs] of byProject) {
      const p = pById.get(pid); if (!p) continue;
      const ev = evaluateAll(rs.map((r) => rowToItem(r.i)), p.startDate, today);
      if (s.kinds.items) for (const it of ev) {
        if (!it.assigneeId || it.status === 'DONE' || it.status === 'OUT_OF_CONTRACT' || !it.plannedDate) continue;
        const left = compareJalali(it.plannedDate, today);
        const e = soon.get(it.assigneeId) ?? { due: 0, late: 0, pid }; if (left < 0) e.late++; else if (left <= s.dueSoonDays) e.due++; soon.set(it.assigneeId, e);
      }
      if (s.kinds.approvals) {
        const sups = await responsibleUsers(db, tenantId, pid);
        const sc = ev.filter((it) => it.status === 'DONE' && it.supervisorApproval === 'PENDING' && it.controlLevel >= 1).length;
        const mc = ev.filter((it) => it.status === 'DONE' && it.supervisorApproval === 'APPROVED' && it.managerApproval === 'PENDING' && it.controlLevel >= 2).length;
        if (sc) for (const u of sups) waitSup.set(u, (waitSup.get(u) ?? 0) + sc);
        if (mc) for (const u of mgrs) waitMgr.set(u, (waitMgr.get(u) ?? 0) + mc);
      }
    }
    for (const [u, e] of soon) if (e.due + e.late > 0) {
      const parts = [e.late ? `${fa(e.late)} آیتم عقب‌افتاده` : '', e.due ? `${fa(e.due)} آیتم با مهلت نزدیک (${fa(s.dueSoonDays)} روز آینده)` : ''].filter(Boolean).join(' و ');
      push({ userId: u, kind: 'REMIND_ITEMS', key: `items:${u}:${today}`, subject: 'یادآوری کارهای شما', body: `در کارتابل شما ${parts} وجود دارد.`, link: '/inbox', sms: `کارتابل: ${parts}` });
    }
    const wait = new Map<string, number>(); for (const m of [waitSup, waitMgr]) for (const [u, n] of m) wait.set(u, (wait.get(u) ?? 0) + n);
    for (const [u, n] of wait) push({ userId: u, kind: 'REMIND_APPROVALS', key: `appr:${u}:${today}`, subject: 'آیتم‌های منتظر تأیید', body: `${fa(n)} آیتم منتظر تأیید شماست.`, link: '/inbox', sms: `${fa(n)} آیتم منتظر تأیید شماست` });
  }

  if (s.kinds.tickets) {
    const open = (await db.select().from(tickets).where(and(eq(tickets.tenantId, tenantId), inArray(tickets.status, ['OPEN', 'IN_PROGRESS']))));
    const per = new Map<string, number>();
    for (const tk of open) {
      const last = (await db.select().from(ticketMessages).where(and(eq(ticketMessages.ticketId, tk.id), eq(ticketMessages.tenantId, tenantId)))).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      if (!last || last.authorKind !== 'CLIENT' || now.getTime() - last.createdAt.getTime() < s.ticketHours * 3600_000) continue;
      for (const u of await responsibleUsers(db, tenantId, tk.projectId, tk.customerId)) per.set(u, (per.get(u) ?? 0) + 1);
    }
    for (const [u, n] of per) push({ userId: u, kind: 'REMIND_TICKETS', key: `tick:${u}:${today}`, subject: 'تیکت‌های بی‌پاسخ', body: `${fa(n)} تیکت مشتری بیش از ${fa(s.ticketHours)} ساعت است که پاسخ نگرفته است.`, link: '/tickets', sms: `${fa(n)} تیکت مشتری بی‌پاسخ مانده است` });
  }

  if (s.kinds.contracts) {
    for (const c of await db.select().from(contracts).where(and(eq(contracts.tenantId, tenantId), eq(contracts.status, 'ACTIVE')))) {
      if (!c.endDate) continue; const left = compareJalali(c.endDate, today);
      if (left < 0 || left > s.contractDays) continue;
      const tier = left <= 7 ? 7 : s.contractDays;
      for (const u of mgrs) push({ userId: u, kind: 'REMIND_CONTRACT', key: `ctr:${c.id}:${c.endDate}:${tier}:${u}`, subject: 'نزدیک شدن پایان قرارداد', body: `قرارداد «${c.title}» (شماره ${toFaDigits(c.number)}) ${fa(left)} روز دیگر (${toFaDigits(c.endDate)}) پایان می‌یابد.`, link: '/contracts', sms: `قرارداد ${toFaDigits(c.number)} ${fa(left)} روز دیگر پایان می‌یابد` });
    }
  }

  if (s.kinds.receivables && mgrs.length) {
    const paid = new Map<string, number>(); for (const x of await db.select().from(payments).where(eq(payments.tenantId, tenantId))) paid.set(x.projectId, (paid.get(x.projectId) ?? 0) + x.amountRial);
    const fees = new Map<string, number>();
    for (const c of await db.select().from(contracts).where(eq(contracts.tenantId, tenantId))) if (c.projectId && c.status !== 'CANCELLED' && c.amountRial !== null) fees.set(c.projectId, (fees.get(c.projectId) ?? 0) + c.amountRial);
    let n = 0, sum = 0;
    for (const p of projs) { const fee = fees.get(p.id) ?? p.feeRial; if (fee === null || fee === undefined) continue; const bal = fee - (paid.get(p.id) ?? 0); if (bal > 0) { n++; sum += bal; } }
    const week = addDaysJalali(today, -weekday(today))!;
    if (n) for (const u of mgrs) push({ userId: u, kind: 'REMIND_RECEIVABLES', key: `recv:${week}:${u}`, subject: 'یادآوری مطالبات هفتگی', body: `${fa(n)} پروژه مانده‌ی دریافتنی دارد؛ جمع ${toFaDigits(sum.toLocaleString('en-US'))} ریال.`, link: '/finance', sms: `${fa(n)} پروژه مانده‌ی دریافتنی دارد` });
  }
  return out;
}
const weekday = (d: string) => jalaliWeekday(parseJalali(d)!);

export interface RunResult { tenants: number; sent: number; sms: number; skipped: number; outsideHours: boolean }

/** اجرای یادآوری‌ها. هر پیام با کلیدش فقط یک بار ارسال می‌شود. force = نادیده‌گرفتن بازه‌ی ساعت ۸ تا ۲۰ (اجرای دستی). */
export async function runReminders(db: Db, opts: { tenantId?: string; now?: Date; force?: boolean } = {}): Promise<RunResult> {
  const now = opts.now ?? new Date(); const res: RunResult = { tenants: 0, sent: 0, sms: 0, skipped: 0, outsideHours: false };
  const h = tehranHour(now);
  if (!opts.force && (h < SEND_FROM || h >= SEND_UNTIL)) { res.outsideHours = true; return res; }
  const today = todayJalali(now);
  const all = (await db.select().from(tenants)).filter((t) => t.active && (!opts.tenantId || t.id === opts.tenantId));
  for (const t of all) {
    const s = parseReminderSettings(t.reminderJson); if (!s.enabled) continue;
    res.tenants++;
    const msgs = await buildReminders(db, t.id, s, today, now);
    const done = new Set((await db.select({ k: reminderLog.dedupKey }).from(reminderLog).where(eq(reminderLog.tenantId, t.id))).map((r) => r.k));
    const mob = new Map((await db.select({ id: users.id, m: users.mobile }).from(users).where(eq(users.tenantId, t.id))).map((u) => [u.id, u.m]));
    for (const m of msgs) {
      if (done.has(m.key)) { res.skipped++; continue; }
      await notify(db, t.id, [m.userId], { kind: m.kind, subject: m.subject, body: m.body, link: m.link }, s.email);
      const ch = ['app']; if (s.email) ch.push('email');
      const phone = mob.get(m.userId);
      if (s.sms && smsConfigured() && phone && m.sms) { try { await sendSmsMessage(phone, `${m.sms}`); ch.push('sms'); res.sms++; } catch { /* پیامک ناموفق مانع بقیه نمی‌شود */ } }
      await db.insert(reminderLog).values({ tenantId: t.id, dedupKey: m.key, kind: m.kind, userId: m.userId, channels: ch.join(',') });
      done.add(m.key); res.sent++;
    }
    if (res.sent) await queueFlush(db, t.id);
  }
  return res;
}
