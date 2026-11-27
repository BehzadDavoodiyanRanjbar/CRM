import bcrypt from 'bcryptjs';
import { randomBytes, createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { toEnDigits } from '../text';
import { decryptSecret } from '../mail';
import { verifyTotp } from '../totp';
import { parseRial } from './finance';
import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { can, canHavePerms, DELEGABLE, parsePerms, type Action, type Role } from '../permissions';
import { type Ctx, DalError, forbidden, invalid, need, notFound, one, str, tenantOf } from './core';


const { tenants, users, teams, teamMembers, signupRequests } = schema;

export const PASSWORD_MIN = 8;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;

function checkPassword(p: string) {
  if (typeof p !== 'string' || p.length < PASSWORD_MIN) throw invalid(`رمز عبور باید حداقل ${PASSWORD_MIN} نویسه باشد`);
}
function checkUsername(u: string) {
  if (!USERNAME_RE.test(u)) throw invalid('نام کاربری باید ۳ تا ۴۰ نویسه‌ی انگلیسی/عدد و . _ - باشد');
}
const hash = (p: string) => bcrypt.hashSync(p, 10);
export function checkEmail(v: string | null | undefined): string | null {
  const e = (v ?? '').trim();
  if (!e) return null;
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw invalid('نشانی ایمیل نامعتبر است');
  return e;
}

// ---------- platform admin: firms ----------
export async function createTenant(ctx: Ctx, input: { name: string; slug: string; managerUsername: string; managerPassword: string; managerFullName: string }) {
  need(ctx, 'tenant.manage');
  const name = str(input.name, 'نام موسسه', 200)!;
  const slug = str(input.slug, 'شناسه‌ی موسسه', 60)!.toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) throw invalid('شناسه‌ی موسسه فقط حروف انگلیسی کوچک، عدد و - باشد');
  checkUsername(input.managerUsername); checkPassword(input.managerPassword);
  const fullName = str(input.managerFullName, 'نام مدیر', 200)!;
  return await ctx.db.transaction(async (tx) => {
      if ((await tx.select().from(tenants).where(eq(tenants.slug, slug))).length) throw new DalError('CONFLICT', 'این شناسه قبلاً استفاده شده است');
      if ((await tx.select().from(users).where(eq(users.username, input.managerUsername))).length) throw new DalError('CONFLICT', 'این نام کاربری قبلاً استفاده شده است');
      const t = (await tx.insert(tenants).output().values({ name, slug }))[0];
      const m = (await tx.insert(users).output().values({ tenantId: t.id, username: input.managerUsername, passwordHash: hash(input.managerPassword), fullName, role: 'FIRM_MANAGER' }))[0];
      return { tenant: t, manager: { id: m.id, username: m.username } };
    });
}

export async function listTenants(ctx: Ctx) {
  need(ctx, 'tenant.manage');
  return await ctx.db.select().from(tenants);
}

export async function setTenantActive(ctx: Ctx, tenantId: string, active: boolean) {
  need(ctx, 'tenant.manage');
  const r = await ctx.db.update(tenants).set({ active }).where(eq(tenants.id, tenantId)).output();
  if (!r.length) throw notFound('موسسه پیدا نشد');
}

// ---------- authentication (no ctx: used by login) ----------
export const TRIAL_DAYS = 15;
export const trialExpired = (t: { trialEndsAt: Date | null }, now = Date.now()) => !!t.trialEndsAt && t.trialEndsAt.getTime() <= now;

export type LoginResult = { user: { id: string; role: Ctx['role']; tenantId: string | null; customerId: string | null; fullName: string } } | { error: 'BAD' | 'TRIAL_ENDED' | 'TOTP_REQUIRED' | 'TOTP_BAD' };

/** Password check + firm state (inactive firm / ended free trial). */
export async function loginCheck(db: Db, username: string, password: string, now = Date.now(), totp = ''): Promise<LoginResult> {
  const u = (await db.select().from(users).where(eq(users.username, String(username ?? '').trim())))[0];
  // constant-ish time: always run a hash compare
  const ok = bcrypt.compareSync(String(password ?? ''), u?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi');
  if (!u || !ok || !u.active) return { error: 'BAD' };
  if (u.tenantId) {
    const t = (await db.select().from(tenants).where(eq(tenants.id, u.tenantId)))[0];
    if (!t || !t.active) return { error: 'BAD' };
    if (trialExpired(t, now)) return { error: 'TRIAL_ENDED' };
  }
  if (u.totpEnabled && u.totpSecretEnc) {
    if (!String(totp ?? '').trim()) return { error: 'TOTP_REQUIRED' };
    let okCode = false;
    try { okCode = verifyTotp(decryptSecret(u.totpSecretEnc), String(totp), 'login:' + u.id, now); } catch { okCode = false; }
    if (!okCode) return { error: 'TOTP_BAD' };
  }
  return { user: { id: u.id, role: u.role as Ctx['role'], tenantId: u.tenantId, customerId: u.customerId, fullName: u.fullName } };
}
export async function authenticate(db: Db, username: string, password: string) {
  const r = await loginCheck(db, username, password);
  return 'user' in r ? r.user : null;
}

export const SIGNUP_LINK_HOURS = 24;
const tokHash = (t: string) => createHash('sha256').update(t).digest('hex');

interface SignupInput { firmName: string; fullName: string; username: string; password: string; phone: string; email: string }
function checkSignup(input: SignupInput) {
  const firmName = str(input.firmName, 'نام موسسه', 200)!;
  const fullName = str(input.fullName, 'نام و نام خانوادگی', 200)!;
  const username = String(input.username ?? '').trim();
  checkUsername(username); checkPassword(input.password);
  const phone = toEnDigits(String(input.phone ?? '')).replace(/[\s-]/g, '');
  if (!/^09\d{9}$/.test(phone)) throw invalid('شماره موبایل باید مثل 09121234567 باشد');
  const email = str(input.email, 'ایمیل', 200, true)!.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('ایمیل معتبر نیست');
  return { firmName, fullName, username, phone, email };
}
async function checkFree(db: Db, v: { username: string; phone: string; email: string }) {
  if ((await db.select().from(users).where(eq(users.username, v.username))).length) throw new DalError('CONFLICT', 'این نام کاربری قبلاً استفاده شده است');
  if ((await db.select().from(tenants).where(eq(tenants.signupPhone, v.phone))).length) throw new DalError('CONFLICT', 'با این شماره موبایل قبلاً ثبت‌نام شده است. برای ادامه با پشتیبانی تماس بگیرید');
  if ((await db.select().from(tenants).where(eq(tenants.signupEmail, v.email))).length) throw new DalError('CONFLICT', 'با این ایمیل قبلاً ثبت‌نام شده است. برای ادامه با پشتیبانی تماس بگیرید');
}

/** Step 1 of the free-trial sign-up: validates, stores a pending request and returns the e-mail token. Nothing is created yet. */
export async function requestTrialSignup(db: Db, input: SignupInput, now = Date.now()) {
  const v = checkSignup(input);
  await checkFree(db, v);
  await db.delete(signupRequests).where(eq(signupRequests.email, v.email)); // a new request replaces the old one
  const token = randomBytes(32).toString('hex');
  await db.insert(signupRequests).values({
        tokenHash: tokHash(token), email: v.email, phone: v.phone, expiresAt: new Date(now + SIGNUP_LINK_HOURS * 3600000),
        payloadJson: JSON.stringify({ firmName: v.firmName, fullName: v.fullName, username: v.username, passwordHash: hash(input.password) }),
      });
  return { token, email: v.email };
}

/** Is this confirmation link still valid? (does not consume it) */
export async function peekTrialSignup(db: Db, token: string, now = Date.now()) {
  const r = (await db.select().from(signupRequests).where(eq(signupRequests.tokenHash, tokHash(String(token ?? '')))))[0];
  return !!r && r.expiresAt.getTime() > now;
}

// ---- تأیید موبایل با پیامک (اختیاری؛ وقتی سرویس پیامک تنظیم باشد) ----
export const SMS_CODE_MINUTES = 5, SMS_RESEND_SECONDS = 60, SMS_MAX_ATTEMPTS = 5;
const smsHashOf = (id: string, code: string) => createHash('sha256').update(`sms|${id}|${code}`).digest('hex');
export const maskPhone = (p: string) => `${p.slice(0, 4)}***${p.slice(-4)}`;

/** وضعیت مرحله‌ی تأیید موبایل برای صفحه‌ی لینک ایمیل. */
export async function signupSmsStatus(db: Db, token: string, now = Date.now()) {
  const r = (await db.select().from(signupRequests).where(eq(signupRequests.tokenHash, tokHash(String(token ?? '')))))[0];
  if (!r || r.expiresAt.getTime() <= now) return null;
  const wait = r.smsSentAt ? Math.max(0, Math.ceil((r.smsSentAt.getTime() + SMS_RESEND_SECONDS * 1000 - now) / 1000)) : 0;
  return { phone: r.phone, masked: maskPhone(r.phone), verified: r.phoneVerified, codeSent: !!r.smsHash && !!r.smsExpiresAt && r.smsExpiresAt.getTime() > now, resendIn: wait };
}

/** کد ۶‌رقمی جدید می‌سازد (فقط هشِ آن ذخیره می‌شود). ارسال مجدد زودتر از ۶۰ ثانیه ممکن نیست. */
export async function issueSignupSms(db: Db, token: string, now = Date.now()) {
  const r = (await db.select().from(signupRequests).where(eq(signupRequests.tokenHash, tokHash(String(token ?? '')))))[0];
  if (!r || r.expiresAt.getTime() <= now) throw new DalError('NOT_FOUND', 'لینک تأیید نامعتبر یا منقضی شده است. دوباره ثبت‌نام کنید');
  if (r.phoneVerified) throw invalid('موبایل شما قبلاً تأیید شده است');
  if (r.smsSentAt && now - r.smsSentAt.getTime() < SMS_RESEND_SECONDS * 1000) throw invalid(`ارسال دوباره‌ی کد تا ${Math.ceil((SMS_RESEND_SECONDS * 1000 - (now - r.smsSentAt.getTime())) / 1000)} ثانیه‌ی دیگر ممکن است`);
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db.update(signupRequests).set({ smsHash: smsHashOf(r.id, code), smsExpiresAt: new Date(now + SMS_CODE_MINUTES * 60000), smsSentAt: new Date(now), smsAttempts: 0 }).where(eq(signupRequests.id, r.id));
  return { code, phone: r.phone };
}

/** کد پیامکی را بررسی می‌کند؛ بعد از ۵ تلاش ناموفق کد باطل می‌شود و باید کد تازه گرفت. */
export async function verifySignupSms(db: Db, token: string, codeInput: string, now = Date.now()) {
  const r = (await db.select().from(signupRequests).where(eq(signupRequests.tokenHash, tokHash(String(token ?? '')))))[0];
  if (!r || r.expiresAt.getTime() <= now) throw new DalError('NOT_FOUND', 'لینک تأیید نامعتبر یا منقضی شده است. دوباره ثبت‌نام کنید');
  if (r.phoneVerified) return;
  const code = toEnDigits(String(codeInput ?? '')).replace(/\s/g, '');
  if (!r.smsHash || !r.smsExpiresAt || r.smsExpiresAt.getTime() <= now) throw invalid('کد پیامکی منقضی شده یا هنوز ارسال نشده است. «ارسال کد» را بزنید');
  if (r.smsAttempts >= SMS_MAX_ATTEMPTS) throw invalid('تعداد تلاش‌ها بیش از حد مجاز است. کد جدید بگیرید');
  const ok = /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(smsHashOf(r.id, code)), Buffer.from(r.smsHash));
  if (!ok) {
    await db.update(signupRequests).set({ smsAttempts: r.smsAttempts + 1, ...(r.smsAttempts + 1 >= SMS_MAX_ATTEMPTS ? { smsHash: null } : {}) }).where(eq(signupRequests.id, r.id));
    throw invalid('کد واردشده درست نیست');
  }
  await db.update(signupRequests).set({ phoneVerified: true, smsHash: null, smsExpiresAt: null, smsAttempts: 0 }).where(eq(signupRequests.id, r.id));
}

/** Step 2: the e-mail link was confirmed — creates the firm with its first manager; access ends after TRIAL_DAYS. */
export async function completeTrialSignup(db: Db, token: string, now = Date.now(), opts: { requirePhone?: boolean } = {}) {
  return await db.transaction(async (tx) => {
      const r = (await tx.select().from(signupRequests).where(eq(signupRequests.tokenHash, tokHash(String(token ?? '')))))[0];
      if (!r || r.expiresAt.getTime() <= now) throw new DalError('NOT_FOUND', 'لینک تأیید نامعتبر یا منقضی شده است. دوباره ثبت‌نام کنید');
      if (opts.requirePhone && !r.phoneVerified) throw invalid('ابتدا موبایل خود را با کد پیامکی تأیید کنید');
      const p = JSON.parse(r.payloadJson) as { firmName: string; fullName: string; username: string; passwordHash: string };
      await checkFree(tx as unknown as Db, { username: p.username, phone: r.phone, email: r.email });
      const slug = `t-${randomBytes(5).toString('hex')}`;
      const t = (await tx.insert(tenants).output().values({ name: p.firmName, slug, trialEndsAt: new Date(now + TRIAL_DAYS * 86400000), signupPhone: r.phone, signupEmail: r.email }))[0];
      const m = (await tx.insert(users).output().values({ tenantId: t.id, username: p.username, passwordHash: p.passwordHash, fullName: p.fullName, role: 'FIRM_MANAGER', email: r.email }))[0];
      await tx.delete(signupRequests).where(eq(signupRequests.id, r.id));
      return { tenantId: t.id, userId: m.id, trialEndsAt: t.trialEndsAt! };
    });
}

/** Platform admin: extend the trial by `days` (from now or from its current end if later), or make the firm permanent (null). */
export async function setTrial(ctx: Ctx, tenantId: string, days: number | null, now = Date.now()) {
  need(ctx, 'tenant.manage');
  let trialEndsAt: Date | null = null;
  if (days !== null) {
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw invalid('تعداد روز نامعتبر است');
    const cur = (await ctx.db.select().from(tenants).where(eq(tenants.id, tenantId)))[0];
    const base = Math.max(now, cur?.trialEndsAt?.getTime() ?? 0);
    trialEndsAt = new Date(base + days * 86400000);
  }
  const r = await ctx.db.update(tenants).set({ trialEndsAt }).where(eq(tenants.id, tenantId)).output();
  if (!r.length) throw notFound('موسسه پیدا نشد');
}

/** Days left of the firm's free trial (null = not a trial). */
export async function trialDaysLeft(db: Db, tenantId: string | null, now = Date.now()): Promise<number | null> {
  if (!tenantId) return null;
  const t = (await db.select().from(tenants).where(eq(tenants.id, tenantId)))[0];
  if (!t?.trialEndsAt) return null;
  return Math.max(0, Math.ceil((t.trialEndsAt.getTime() - now) / 86400000));
}

// ---------- users of a firm ----------
const FIRM_ROLES = ['FIRM_MANAGER', 'SUPERVISOR', 'STAFF'] as const;

export async function listUsers(ctx: Ctx) {
  const t = tenantOf(ctx);
  if (ctx.role === 'STAFF') throw forbidden();
  return (await ctx.db.select({ id: users.id, username: users.username, fullName: users.fullName, role: users.role, jobRole: users.jobRole, email: users.email, active: users.active, totpEnabled: users.totpEnabled, mobile: users.mobile, hourlyRateRial: users.hourlyRateRial, weeklyMinutes: users.weeklyMinutes })
      .from(users).where(eq(users.tenantId, t))).filter((u) => u.role !== 'CLIENT');
}

export async function createUser(ctx: Ctx, input: { username: string; password: string; fullName: string; role: string; jobRole?: string | null; email?: string | null }) {
  need(ctx, 'user.manage');
  const t = tenantOf(ctx);
  if (!(FIRM_ROLES as readonly string[]).includes(input.role)) throw invalid('نقش نامعتبر است');
  checkUsername(input.username); checkPassword(input.password);
  const fullName = str(input.fullName, 'نام و نام خانوادگی', 200)!;
  if ((await ctx.db.select().from(users).where(eq(users.username, input.username))).length) throw new DalError('CONFLICT', 'این نام کاربری قبلاً استفاده شده است');
  const u = (await ctx.db.insert(users).output().values({
      tenantId: t, username: input.username, passwordHash: hash(input.password), fullName, role: input.role, jobRole: str(input.jobRole, 'نقش شغلی', 200, false), email: checkEmail(input.email),
    }))[0];
  return { id: u.id };
}

export async function updateUser(ctx: Ctx, userId: string, patch: { fullName?: string; role?: string; jobRole?: string | null; email?: string | null; active?: boolean; mobile?: string | null; hourlyRate?: unknown; weeklyHours?: unknown }) {
  need(ctx, 'user.manage');
  const t = tenantOf(ctx);
  const cur = one(await ctx.db.select().from(users).where(and(eq(users.id, userId), eq(users.tenantId, t))), 'کاربر پیدا نشد');
  if (cur.role === 'CLIENT') throw invalid('کاربران مشتری از صفحه‌ی خود مشتری مدیریت می‌شوند');
  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.email !== undefined) set.email = checkEmail(patch.email);
  if (patch.fullName !== undefined) set.fullName = str(patch.fullName, 'نام', 200)!;
  if (patch.jobRole !== undefined) set.jobRole = str(patch.jobRole, 'نقش شغلی', 200, false);
  if (patch.mobile !== undefined) {
    const m = toEnDigits(String(patch.mobile ?? '')).replace(/[\s-]/g, '');
    if (m && !/^09\d{9}$/.test(m)) throw invalid('شماره موبایل باید مثل 09121234567 باشد');
    set.mobile = m || null;
  }
  if (patch.hourlyRate !== undefined) { need(ctx, 'time.rates'); set.hourlyRateRial = parseRial(patch.hourlyRate, 'نرخ ساعتی', true); }
  if (patch.weeklyHours !== undefined) {
    const raw = toEnDigits(String(patch.weeklyHours ?? '')).trim();
    if (raw === '') set.weeklyMinutes = null;
    else { const h = Number(raw); if (!Number.isFinite(h) || h < 0 || h > 100) throw invalid('ساعت کار هفتگی باید عددی بین ۰ تا ۱۰۰ باشد'); set.weeklyMinutes = Math.round(h * 60); }
  }
  if (patch.role !== undefined) {
    if (!(FIRM_ROLES as readonly string[]).includes(patch.role)) throw invalid('نقش نامعتبر است');
    if (cur.id === ctx.userId && patch.role !== 'FIRM_MANAGER') throw invalid('نقش خودتان را نمی‌توانید تغییر دهید');
    set.role = patch.role;
  }
  if (patch.active !== undefined) {
    if (cur.id === ctx.userId && !patch.active) throw invalid('خودتان را نمی‌توانید غیرفعال کنید');
    set.active = patch.active;
  }
  if (Object.keys(set).length) await ctx.db.update(users).set(set).where(and(eq(users.id, userId), eq(users.tenantId, t)));
  // a user who is no longer a supervisor/manager cannot keep supervisor flags
  if (set.role === 'STAFF') await ctx.db.update(teamMembers).set({ isSupervisor: false }).where(and(eq(teamMembers.userId, userId), eq(teamMembers.tenantId, t)));
}

export async function setPassword(ctx: Ctx, userId: string, password: string) {
  checkPassword(password);
  const t = tenantOf(ctx);
  if (userId !== ctx.userId) need(ctx, 'user.manage');
  const r = await ctx.db.update(users).set({ passwordHash: hash(password) }).where(and(eq(users.id, userId), eq(users.tenantId, t))).output();
  if (!r.length) throw notFound('کاربر پیدا نشد');
}

// ---------- teams ----------
export async function listTeams(ctx: Ctx) {
  const t = tenantOf(ctx);
  const ts = await ctx.db.select().from(teams).where(eq(teams.tenantId, t));
  const ms = await ctx.db.select({ teamId: teamMembers.teamId, userId: teamMembers.userId, isSupervisor: teamMembers.isSupervisor, fullName: users.fullName, jobRole: users.jobRole, role: users.role })
      .from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId)).where(eq(teamMembers.tenantId, t));
  return ts.map((x) => ({ ...x, members: ms.filter((m) => m.teamId === x.id) }));
}

export async function createTeam(ctx: Ctx, name: string) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  const n = str(name, 'نام تیم', 120)!;
  if ((await ctx.db.select().from(teams).where(and(eq(teams.tenantId, t), eq(teams.name, n)))).length) throw new DalError('CONFLICT', 'تیمی با این نام وجود دارد');
  return { id: (await ctx.db.insert(teams).output().values({ tenantId: t, name: n }))[0].id };
}

export async function renameTeam(ctx: Ctx, teamId: string, name: string) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  const n = str(name, 'نام تیم', 120)!;
  const r = await ctx.db.update(teams).set({ name: n }).where(and(eq(teams.id, teamId), eq(teams.tenantId, t))).output();
  if (!r.length) throw notFound('تیم پیدا نشد');
}

export async function setTeamActive(ctx: Ctx, teamId: string, active: boolean) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  const r = await ctx.db.update(teams).set({ active }).where(and(eq(teams.id, teamId), eq(teams.tenantId, t))).output();
  if (!r.length) throw notFound('تیم پیدا نشد');
}

/** Add or update a member. Only supervisors/managers can carry the «سرپرست تیم» flag. */
export async function setMember(ctx: Ctx, teamId: string, userId: string, isSupervisor: boolean) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  one(await ctx.db.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.tenantId, t))), 'تیم پیدا نشد');
  const u = one(await ctx.db.select().from(users).where(and(eq(users.id, userId), eq(users.tenantId, t))), 'کاربر پیدا نشد');
  if (isSupervisor && u.role === 'STAFF') throw invalid('فقط کاربر با نقش سرپرست یا مدیر می‌تواند سرپرست تیم باشد');
  const ex = (await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), eq(teamMembers.tenantId, t))))[0];
  if (ex) await ctx.db.update(teamMembers).set({ isSupervisor }).where(eq(teamMembers.id, ex.id));
  else await ctx.db.insert(teamMembers).values({ tenantId: t, teamId, userId, isSupervisor });
}

export async function removeMember(ctx: Ctx, teamId: string, userId: string) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  await ctx.db.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), eq(teamMembers.tenantId, t)));
}

// ---------- progress weights per firm ----------
export { getWeights, setWeights } from './weights';


// ---------- دسترسی اختصاصی کارمند ----------
export async function getUserAccess(ctx: Ctx, userId: string) {
  need(ctx, 'user.manage'); const t = tenantOf(ctx);
  const u = one(await ctx.db.select().from(users).where(and(eq(users.id, userId), eq(users.tenantId, t))), 'کاربر پیدا نشد');
  if (!canHavePerms(u.role)) throw invalid('دسترسی اختصاصی فقط برای سرپرست و کارمند تعریف می‌شود');
  return { id: u.id, fullName: u.fullName, role: u.role as Role, perms: parsePerms(u.permsJson) };
}
/** modes: برای هر دسترسی «inherit» (طبق نقش) | «grant» (مجاز) | «deny» (ممنوع). دسترسی‌های غیرقابل‌واگذاری نادیده گرفته می‌شود. */
export async function setUserAccess(ctx: Ctx, userId: string, modes: Record<string, string>) {
  need(ctx, 'user.manage'); const cur = await getUserAccess(ctx, userId);
  const grant: Action[] = [], deny: Action[] = [];
  for (const d of DELEGABLE) { const m = modes[d.action]; const base = can(cur.role, d.action);
    if (m === 'grant' && !base) grant.push(d.action); else if (m === 'deny' && base) deny.push(d.action); } // مقدار هم‌جهت با نقش ذخیره نمی‌شود
  await ctx.db.update(users).set({ permsJson: grant.length || deny.length ? JSON.stringify({ grant, deny }) : null }).where(and(eq(users.id, userId), eq(users.tenantId, tenantOf(ctx))));
  return { grant: grant.length, deny: deny.length };
}
