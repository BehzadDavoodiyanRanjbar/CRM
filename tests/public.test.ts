import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { Db } from '@/db';
import { freshDb } from './helpers/world';
import { issueSignupSms, verifySignupSms, signupSmsStatus, maskPhone, requestTrialSignup, completeTrialSignup, peekTrialSignup, loginCheck, setTrial, trialDaysLeft, TRIAL_DAYS } from '@/lib/dal/admin';
import { schema } from '@/db';
import { rateHit } from '@/lib/ratelimit';
import type { Ctx } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, delete: () => undefined }) }));
process.env.SESSION_SECRET = 'x'.repeat(48);

const DAY = 86400000;
const good = { firmName: 'موسسه نمونه', fullName: 'علی رضایی', username: 'ali.rezaei', password: 'Passw0rd!x', phone: '۰۹۱۲۱۲۳۴۵۶۷', email: 'a@b.ir' };

describe('captcha', () => {
  it('accepts the right answer once (also Persian digits), rejects wrong/replayed/expired/garbage', async () => {
    const { newCaptcha, checkCaptcha, renderSvg } = await import('@/lib/captcha');
    const c = await newCaptcha();
    expect(c.svg).toContain('<svg'); expect(c.svg).not.toContain(c.answer);
    expect(await checkCaptcha(c.token, '00000')).toBe(false);
    const c2 = await newCaptcha();
    const fa = c2.answer.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    expect(await checkCaptcha(c2.token, fa)).toBe(true);
    expect(await checkCaptcha(c2.token, fa)).toBe(false); // replay
    const c3 = await newCaptcha();
    expect(await checkCaptcha(c3.token, c3.answer)).toBe(true);
    expect(await checkCaptcha(undefined, '12345')).toBe(false);
    expect(await checkCaptcha('not.a.jwt', '12345')).toBe(false);
    const c4 = await newCaptcha(); expect(await checkCaptcha(c4.token, 'abcde')).toBe(false);
    expect(renderSvg('12345')).toContain('polyline');
  });
});

describe('free trial', () => {
  let db: Db;
  beforeAll(async () => { db = await freshDb(); });
  it('self sign-up creates a firm + manager with a 15-day trial', async () => {
    const now = Date.now();
    const req = await requestTrialSignup(db, good, now);
    expect((await db.select().from(schema.tenants)).length).toBe(0); // nothing is created before the e-mail is confirmed
    expect(await peekTrialSignup(db, req.token, now)).toBe(true);
    expect(await peekTrialSignup(db, 'x'.repeat(64), now)).toBe(false);
    await expect((async () => await completeTrialSignup(db, req.token, now + 25 * 3600000))()).rejects.toThrow(/منقضی/);
    const r = await completeTrialSignup(db, req.token, now);
    await expect((async () => await completeTrialSignup(db, req.token, now))()).rejects.toThrow(); // single use
    expect(r.trialEndsAt.getTime()).toBe(now + TRIAL_DAYS * DAY);
    const t = (await db.select().from(schema.tenants))[0]!;
    expect(t.signupPhone).toBe('09121234567'); // Persian digits normalised
    const u = (await db.select().from(schema.users))[0]!;
    expect(u.role).toBe('FIRM_MANAGER'); expect(u.tenantId).toBe(t.id);
    expect(await trialDaysLeft(db, t.id, now)).toBe(15);
  });
  it('rejects duplicates and bad input', async () => {
    await expect((async () => await requestTrialSignup(db, { ...good, username: 'other.user' }))()).rejects.toThrow(/موبایل/);
    await expect((async () => await requestTrialSignup(db, { ...good, phone: '09129999999' }))()).rejects.toThrow(/نام کاربری/);
    await expect((async () => await requestTrialSignup(db, { ...good, username: 'u2.user', phone: '09128888888' }))()).rejects.toThrow(/ایمیل/);
    await expect((async () => await requestTrialSignup(db, { ...good, username: 'u2.user', phone: '12345', email: 'n@x.ir' }))()).rejects.toThrow(/موبایل/);
    await expect((async () => await requestTrialSignup(db, { ...good, username: 'u3.user', phone: '09125555555', email: 'n@x.ir', password: 'short' }))()).rejects.toThrow();
    await expect((async () => await requestTrialSignup(db, { ...good, username: 'u3.user', phone: '09125555555', email: '' }))()).rejects.toThrow();
  });
  it('login works during the trial and is blocked (with its own reason) after it ends; wrong password stays BAD', async () => {
    const now = Date.now();
    expect('user' in (await loginCheck(db, 'ali.rezaei', good.password, now + 14 * DAY))).toBe(true);
    expect(await loginCheck(db, 'ali.rezaei', good.password, now + 16 * DAY)).toEqual({ error: 'TRIAL_ENDED' });
    expect(await loginCheck(db, 'ali.rezaei', 'wrong', now + 16 * DAY)).toEqual({ error: 'BAD' });
  });
  it('platform admin can extend or make the firm permanent', async () => {
    const admin = (await db.insert(schema.users).output().values({ tenantId: null, username: 'plat', passwordHash: 'x', fullName: 'p', role: 'PLATFORM_ADMIN' }))[0];
    const ctx: Ctx = { db, userId: admin.id, role: 'PLATFORM_ADMIN', tenantId: null };
    const t = (await db.select().from(schema.tenants))[0]!;
    await setTrial(ctx, t.id, 30, Date.now() + 20 * DAY); // expired by then; extends from "now"
    expect('user' in (await loginCheck(db, 'ali.rezaei', good.password, Date.now() + 40 * DAY))).toBe(true);
    await setTrial(ctx, t.id, null);
    expect(await trialDaysLeft(db, t.id)).toBeNull();
    expect('user' in (await loginCheck(db, 'ali.rezaei', good.password, Date.now() + 999 * DAY))).toBe(true);
    await expect((async () => await setTrial({ ...ctx, role: 'FIRM_MANAGER' }, t.id, 5))()).rejects.toThrow();
  });
});

describe('rate limit', () => {
  it('allows max hits per window then blocks', async () => {
    const t0 = 5_000_000;
    expect([1, 2, 3].map(() => rateHit('k', 3, 1000, t0))).toEqual([true, true, true]);
    expect(rateHit('k', 3, 1000, t0 + 10)).toBe(false);
    expect(rateHit('k', 3, 1000, t0 + 2000)).toBe(true);
  });
});

describe('SMS phone verification', () => {
  let db: Db;
  beforeAll(async () => { db = await freshDb(); });
  const mk = async (n: number) => await requestTrialSignup(db, { ...good, username: `smsuser${n}`, phone: `0912000000${n}`, email: `sms${n}@x.test` });
  it('requires a correct, fresh code before the firm can be created', async () => {
    const now = Date.now(); const req = await mk(1);
    await expect((async () => await completeTrialSignup(db, req.token, now, { requirePhone: true }))()).rejects.toThrow(/موبایل/);
    const { code, phone } = await issueSignupSms(db, req.token, now);
    expect(code).toMatch(/^\d{6}$/); expect(phone).toBe('09120000001'); expect(maskPhone(phone)).toBe('0912***0001');
    expect((await db.select().from(schema.signupRequests)).some((r) => JSON.stringify(r).includes(code))).toBe(false); // فقط هش ذخیره می‌شود
    await expect((async () => await issueSignupSms(db, req.token, now + 10_000))()).rejects.toThrow(/ثانیه/); // ارسال مجدد ۶۰ ثانیه
    const wrong = code === '000000' ? '111111' : '000000';
    await expect((async () => await verifySignupSms(db, req.token, wrong, now + 1000))()).rejects.toThrow(/درست نیست/);
    await expect((async () => await verifySignupSms(db, req.token, code, now + 6 * 60000))()).rejects.toThrow(/منقضی/); // بعد از ۵ دقیقه
    const again = await issueSignupSms(db, req.token, now + 6 * 60000);
    await verifySignupSms(db, req.token, toFa(again.code), now + 6 * 60000 + 1000); // ارقام فارسی هم پذیرفته می‌شود
    expect((await signupSmsStatus(db, req.token, now + 7 * 60000))?.verified).toBe(true);
    expect((await completeTrialSignup(db, req.token, now + 7 * 60000, { requirePhone: true })).tenantId).toBeTruthy();
  });
  it('locks the code after 5 wrong attempts', async () => {
    const now = Date.now(); const req = await mk(2); const { code } = await issueSignupSms(db, req.token, now);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect((async () => await verifySignupSms(db, req.token, wrong, now + 1000))()).rejects.toThrow();
    await expect((async () => await verifySignupSms(db, req.token, code, now + 2000))()).rejects.toThrow(/کد جدید|منقضی|ارسال نشده/); // حتی کد درست هم دیگر کار نمی‌کند
    expect((await signupSmsStatus(db, req.token, now + 3000))?.verified).toBe(false);
  });
  it('without the SMS requirement sign-up works as before', async () => {
    const req = await mk(3); expect((await completeTrialSignup(db, req.token)).tenantId).toBeTruthy();
  });
});
const toFa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
