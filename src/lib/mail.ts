import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { and, eq, lt } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { type Ctx, invalid, need, tenantOf } from './dal/core';
import { checkEmail } from './dal/admin';

const { tenants, notifications } = schema;
export const MAX_MAIL_ATTEMPTS = 5;

export interface SmtpSettings { host: string; port: number; secure: boolean; user: string; pass: string; from: string }
interface Stored { host?: string; port?: number; secure?: boolean; user?: string; passEnc?: string; from?: string }

// The SMTP password is stored encrypted with a key derived from SESSION_SECRET (AES-256-GCM); it never leaves the server.
const key = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET تنظیم نشده است');
  return crypto.createHash('sha256').update('smtp:' + s).digest();
};
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function decryptSecret(blob: string): string {
  const [iv, tag, enc] = blob.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

const parse = (s: string): Stored => { try { return JSON.parse(s) as Stored; } catch { return {}; } };

/** Settings of a firm, or null when mail is not configured. The password is returned only to the sender, never to pages. */
export async function loadSmtp(db: Db, tenantId: string): Promise<SmtpSettings | null> {
  const row = (await db.select({ j: tenants.smtpJson }).from(tenants).where(eq(tenants.id, tenantId)))[0];
  const s = parse(row?.j ?? '{}');
  if (!s.host || !s.port || !s.from) return null;
  let pass = '';
  try { pass = s.passEnc ? decryptSecret(s.passEnc) : ''; } catch { return null; }
  return { host: s.host, port: s.port, secure: !!s.secure, user: s.user ?? '', pass, from: s.from };
}

/** For the settings page: everything except the password. */
export async function getSmtpPublic(ctx: Ctx) {
  need(ctx, 'email.settings');
  const s = parse((await ctx.db.select({ j: tenants.smtpJson }).from(tenants).where(eq(tenants.id, tenantOf(ctx))))[0]?.j ?? '{}');
  return { host: s.host ?? '', port: s.port ?? 587, secure: !!s.secure, user: s.user ?? '', from: s.from ?? '', hasPassword: !!s.passEnc };
}

export async function setSmtp(ctx: Ctx, input: { host: string; port: number; secure: boolean; user?: string; password?: string; from: string }) {
  need(ctx, 'email.settings');
  const t = tenantOf(ctx);
  const host = String(input.host ?? '').trim();
  if (!host) { // empty host = turn mail off
    await ctx.db.update(tenants).set({ smtpJson: '{}' }).where(eq(tenants.id, t));
    return;
  }
  if (!/^[a-zA-Z0-9.-]{1,253}$/.test(host)) throw invalid('نشانی سرور ایمیل نامعتبر است');
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw invalid('درگاه (port) نامعتبر است');
  const from = checkEmail(input.from);
  if (!from) throw invalid('ایمیل فرستنده لازم است');
  const prev = parse((await ctx.db.select({ j: tenants.smtpJson }).from(tenants).where(eq(tenants.id, t)))[0]?.j ?? '{}');
  const passEnc = input.password ? encryptSecret(input.password) : prev.passEnc;
  const stored: Stored = { host, port, secure: !!input.secure, user: (input.user ?? '').trim(), from, ...(passEnc ? { passEnc } : {}) };
  await ctx.db.update(tenants).set({ smtpJson: JSON.stringify(stored) }).where(eq(tenants.id, t));
}

const transportFor = (c: SmtpSettings) => nodemailer.createTransport({
  host: c.host, port: c.port, secure: c.secure, auth: c.user ? { user: c.user, pass: c.pass } : undefined,
  connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
  tls: { rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED !== '1' },
});

const safeErr = (e: unknown, pass?: string) => {
  let m = e instanceof Error ? e.message : String(e);
  if (pass) m = m.split(pass).join('***');
  return m.slice(0, 300);
};

export async function sendTestMail(ctx: Ctx, to: string) {
  need(ctx, 'email.settings');
  const cfg = await loadSmtp(ctx.db, tenantOf(ctx));
  if (!cfg) throw invalid('ابتدا تنظیمات ایمیل را ذخیره کنید');
  const rcpt = checkEmail(to); if (!rcpt) throw invalid('ایمیل گیرنده لازم است');
  try {
    await transportFor(cfg).sendMail({ from: cfg.from, to: rcpt, subject: 'آزمایش ارسال ایمیل', text: 'این یک ایمیل آزمایشی از سامانه‌ی مدیریت موسسه است.' });
  } catch (e) { throw invalid('ارسال ناموفق بود: ' + safeErr(e, cfg.pass)); }
}

/** Sends pending notification e-mails (all firms, or one). Safe to call often; failures are retried up to MAX_MAIL_ATTEMPTS. */
let flushing = false;
export async function flushOutbox(db: Db, tenantId?: string): Promise<{ sent: number; failed: number }> {
  if (flushing) return { sent: 0, failed: 0 };
  flushing = true;
  let sent = 0, failed = 0;
  try {
    const rows = await db.select().from(notifications)
          .where(and(eq(notifications.emailStatus, 'PENDING'), lt(notifications.emailAttempts, MAX_MAIL_ATTEMPTS), ...(tenantId ? [eq(notifications.tenantId, tenantId)] : [])));
    const cache = new Map<string, SmtpSettings | null>();
    for (const n of rows) {
      if (!cache.has(n.tenantId)) cache.set(n.tenantId, await loadSmtp(db, n.tenantId));
      const cfg = cache.get(n.tenantId);
      if (!cfg || !n.emailTo) { await db.update(notifications).set({ emailStatus: 'SKIPPED' }).where(eq(notifications.id, n.id)); continue; }
      const base = (process.env.APP_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, '');
      const text = `${n.body}\n\n${n.link ? `${base}${n.link}\n\n` : ''}— سامانه‌ی مدیریت موسسه`;
      try {
        await transportFor(cfg).sendMail({ from: cfg.from, to: n.emailTo, subject: n.subject, text });
        await db.update(notifications).set({ emailStatus: 'SENT', emailAttempts: n.emailAttempts + 1, emailError: null }).where(eq(notifications.id, n.id)); sent++;
      } catch (e) {
        const attempts = n.emailAttempts + 1;
        await db.update(notifications).set({ emailStatus: attempts >= MAX_MAIL_ATTEMPTS ? 'FAILED' : 'PENDING', emailAttempts: attempts, emailError: safeErr(e, cfg.pass) }).where(eq(notifications.id, n.id)); failed++;
      }
    }
  } finally { flushing = false; }
  return { sent, failed };
}

/** Platform-level mail server (for sign-up confirmation), configured in .env: PLATFORM_SMTP_HOST/PORT/SECURE/USER/PASS/FROM. */
export function platformSmtp(): SmtpSettings | null {
  const e = process.env;
  if (!e.PLATFORM_SMTP_HOST || !e.PLATFORM_SMTP_FROM) return null;
  return { host: e.PLATFORM_SMTP_HOST, port: Number(e.PLATFORM_SMTP_PORT || 587), secure: e.PLATFORM_SMTP_SECURE === '1', user: e.PLATFORM_SMTP_USER ?? '', pass: e.PLATFORM_SMTP_PASS ?? '', from: e.PLATFORM_SMTP_FROM };
}
export async function sendPlatformMail(to: string, subject: string, text: string) {
  const cfg = platformSmtp();
  if (!cfg) throw invalid('سرویس ایمیل سامانه تنظیم نشده است. با پشتیبانی تماس بگیرید');
  try { await transportFor(cfg).sendMail({ from: cfg.from, to, subject, text }); }
  catch (e) { console.error('platform mail failed:', safeErr(e, cfg.pass)); throw invalid('ارسال ایمیل ناموفق بود. نشانی ایمیل را بررسی کنید و دوباره تلاش کنید'); }
}

/** ارسال فوریِ یک ایمیل با تنظیمات موسسه؛ اگر موسسه تنظیم نکرده باشد با سرویس ایمیل سامانه. */
export async function sendMailNow(db: Db, tenantId: string, to: string, subject: string, text: string) {
  const cfg = (await loadSmtp(db, tenantId)) ?? platformSmtp();
  if (!cfg) throw invalid('سرویس ایمیل تنظیم نشده است');
  try { await transportFor(cfg).sendMail({ from: cfg.from, to, subject, text }); }
  catch (e) { console.error('mail failed:', safeErr(e, cfg.pass)); throw invalid('ارسال ایمیل ناموفق بود'); }
}
