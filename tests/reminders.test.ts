import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { makeWorld, type World } from './helpers/world';
import { schema } from '@/db';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import { myNotifications } from '@/lib/dal/notifications';
import { runReminders, getReminderSettings, setReminderSettings, parseReminderSettings, tehranHour } from '@/lib/dal/reminders';
import { updateUser } from '@/lib/dal/admin';
import { addDaysJalali, todayJalali } from '@/lib/jalali';
import { sendSmsMessage } from '@/lib/sms';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
const NOW = new Date('2026-05-02T08:00:00Z'); // 11:30 Tehran
const NIGHT = new Date('2026-05-02T02:00:00Z'); // 05:30 Tehran
const TODAY = todayJalali(NOW);
let w: World; let ids: string[] = [];
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
const kinds = async (c: Parameters<typeof myNotifications>[0]) => (await myNotifications(c)).map((n) => n.kind);

beforeAll(async () => {
  w = await makeWorld(); const { a } = w; const { schema: S } = await import('@/db');
  const built = await cl.getChecklist(a.sup, a.projectId); ids = built.items.slice(0, 5).map((i) => i.id);
  await cl.assignItems(a.sup, a.projectId, {}, a.staff.userId); await cl.publishItems(a.sup, a.projectId);
  const setDate = (id: string, d: string) => a.manager.db.update(S.checklistItems).set({ plannedDateOverride: d }).where(eq(S.checklistItems.id, id));
  await setDate(ids[0], addDaysJalali(TODAY, -5)!); await setDate(ids[1], addDaysJalali(TODAY, 2)!); await setDate(ids[2], addDaysJalali(TODAY, 20)!);
  await ex.updateExecution(a.staff, ids[3], { status: 'DONE' }); // waiting for supervisor approval
  await setDate(ids[3], addDaysJalali(TODAY, -9)!); // done → not a reminder
  await a.manager.db.insert(S.contracts).values({ tenantId: a.tenantId, customerId: a.customerId, number: 'C-1', title: 'قرارداد نمونه', startDate: '1405/01/01', endDate: addDaysJalali(TODAY, 10)!, amountRial: 1000, status: 'ACTIVE' });
  const tk = (await a.manager.db.insert(S.tickets).output().values({ tenantId: a.tenantId, customerId: a.customerId, subject: 'سؤال', createdById: 'c', createdAt: new Date(NOW.getTime() - 100 * 3600_000) }))[0];
  await a.manager.db.insert(S.ticketMessages).values({ tenantId: a.tenantId, ticketId: tk.id, authorId: 'c', authorKind: 'CLIENT', body: 'سلام', createdAt: new Date(NOW.getTime() - 100 * 3600_000) });
}, 180000);
afterAll(() => { delete process.env.SMS_PROVIDER; delete process.env.SMS_API_KEY; vi.unstubAllGlobals(); });

describe('settings', () => {
  it('defaults, clamping and permission', async () => {
    expect(parseReminderSettings('خراب').dueSoonDays).toBe(3);
    expect(parseReminderSettings('{"dueSoonDays":999,"ticketHours":0}')).toMatchObject({ dueSoonDays: 30, ticketHours: 1 });
    expect(await err(() => getReminderSettings(w.a.staff))).toBe('FORBIDDEN');
    expect(await err(() => setReminderSettings(w.a.sup, {}))).toBe('FORBIDDEN');
    expect(tehranHour(NOW)).toBe(11); expect(tehranHour(NIGHT)).toBe(5);
  });
});

describe('runReminders', () => {
  it('does not send at night', async () => {
    const r = await runReminders(w.db, { now: NIGHT }); expect(r.outsideHours).toBe(true); expect(r.sent).toBe(0);
    expect((await runReminders(w.db, { now: NIGHT, force: true })).sent).toBeGreaterThan(0); // manual run ignores hours
  });
  it('sends each reminder once per day (dedupe)', async () => {
    expect((await runReminders(w.db, { now: NOW })).sent).toBe(0); // already sent by the forced run
  });
  it('right people get the right reminders; other firm gets nothing', async () => {
    const { a, b } = w;
    expect(await kinds(a.staff)).toContain('REMIND_ITEMS');
    const m = (await myNotifications(a.staff)).find((n) => n.kind === 'REMIND_ITEMS')!;
    expect(m.body).toContain('۱ آیتم عقب‌افتاده'); expect(m.body).toContain('۱ آیتم با مهلت نزدیک');
    expect(await kinds(a.sup)).toContain('REMIND_APPROVALS');
    expect(await kinds(a.manager)).toContain('REMIND_CONTRACT');
    expect(await kinds(a.sup)).toContain('REMIND_TICKETS'); // supervisor of the customer's team too
    for (const c of [b.staff, b.sup, b.manager]) expect((await kinds(c)).filter((k) => k.startsWith('REMIND'))).toEqual([]);
    expect(await kinds(a.staff2)).not.toContain('REMIND_ITEMS');
  });
  it('a new day sends again; switched-off firm and switched-off kinds are silent', async () => {
    const next = new Date(NOW.getTime() + 24 * 3600_000);
    expect((await runReminders(w.db, { now: next })).sent).toBeGreaterThan(0);
    await setReminderSettings(w.a.manager, { enabled: false });
    expect((await runReminders(w.db, { tenantId: w.a.tenantId, now: new Date(NOW.getTime() + 48 * 3600_000) })).tenants).toBe(0);
    await setReminderSettings(w.a.manager, { enabled: true, kinds: { items: false, approvals: false, tickets: false, contracts: false, receivables: false } });
    expect((await runReminders(w.db, { tenantId: w.a.tenantId, now: new Date(NOW.getTime() + 72 * 3600_000) })).sent).toBe(0);
  });
  it('sms goes out only when provider is set, enabled and the user has a mobile', async () => {
    const { a } = w; const f = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' }); vi.stubGlobal('fetch', f);
    await setReminderSettings(a.manager, { enabled: true, sms: true, email: false, kinds: { items: true, approvals: false, tickets: false, contracts: false, receivables: false } });
    await updateUser(a.manager, a.staff.userId, { mobile: '09121234567' });
    const later = new Date(NOW.getTime() + 96 * 3600_000);
    await runReminders(w.db, { now: later }); expect(f).not.toHaveBeenCalled(); // provider not set
    process.env.SMS_PROVIDER = 'kavenegar'; process.env.SMS_API_KEY = 'K'; process.env.SMS_SENDER = '1000';
    const r = await runReminders(w.db, { now: new Date(NOW.getTime() + 120 * 3600_000) });
    expect(r.sms).toBe(1); const u = new URL(String(f.mock.calls[0][0])); expect(u.pathname).toBe('/v1/K/sms/send.json'); expect(u.searchParams.get('receptor')).toBe('09121234567');
    expect(u.searchParams.get('message')).toContain('کارتابل');
  });
});

describe('free-text sms', () => {
  it('sms.ir bulk needs numeric line; invalid mobile rejected', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' }); vi.stubGlobal('fetch', f);
    await sendSmsMessage('09121234567', 'سلام', { SMS_PROVIDER: 'smsir', SMS_API_KEY: 'K', SMS_SENDER: '3000' } as never);
    expect(f.mock.calls[0][0]).toBe('https://api.sms.ir/v1/send/bulk'); expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({ lineNumber: 3000, messageText: 'سلام', mobiles: ['09121234567'] });
    expect(await err(() => sendSmsMessage('09121234567', 'x', { SMS_PROVIDER: 'smsir', SMS_API_KEY: 'K' } as never))).toBe('INVALID');
    expect(await err(() => sendSmsMessage('123', 'x', { SMS_PROVIDER: 'console' } as never))).toBe('INVALID');
  });
});
void schema;
