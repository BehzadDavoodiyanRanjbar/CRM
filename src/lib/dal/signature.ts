import { createHash, randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs';
import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import type { Db } from '@/db';
import { storeFile, filePath } from '../files';
import { sendMailNow, platformSmtp, loadSmtp } from '../mail';
import { smsConfigured, sendSmsCode } from '../sms';
import { toEnDigits } from '../text';
import { type Ctx, DalError, canDo, invalid, need, notFound, one, str, tenantOf } from './core';
import { loadProject } from './crm';
import { notify } from './notifications';

const { signatureRequests, contracts, customers, tenants } = schema;

export const SIGN_LINK_DAYS = 7, CODE_MINUTES = 10, MAX_CODE_TRIES = 5, RESEND_SECONDS = 60;
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
const tokenHash = (t: string) => sha('sign:' + t);
const codeHash = (id: string, code: string) => sha(`${id}:${toEnDigits(code).trim()}`);
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export type SignRow = typeof signatureRequests.$inferSelect;
export interface Payload { kind: 'REPORT' | 'CONTRACT'; title: string; lines: string[]; fileName: string | null; fileStored: string | null; fileSize: number | null }

export interface SignInput { kind: 'REPORT' | 'CONTRACT'; refId: string; signerName: unknown; signerEmail?: unknown; signerMobile?: unknown; reportBytes?: Buffer; reportTitle?: string; reportLines?: string[] }

/** درخواست امضا؛ فایل دقیقِ ارائه‌شده نگه داشته و هش آن ثبت می‌شود. توکن فقط همین یک بار برگردانده می‌شود. */
export async function createSignatureRequest(ctx: Ctx, input: SignInput) {
  need(ctx, 'sign.request');
  const t = tenantOf(ctx);
  const name = str(input.signerName, 'نام امضاکننده', 200)!;
  const email = str(input.signerEmail, 'ایمیل', 200, false)?.toLowerCase() ?? null; if (email && !emailOk(email)) throw invalid('ایمیل معتبر نیست');
  const mobile = toEnDigits(String(input.signerMobile ?? '')).replace(/[\s-]/g, '') || null; if (mobile && !/^09\d{9}$/.test(mobile)) throw invalid('شماره موبایل باید مثل 09121234567 باشد');
  if (!email && !mobile) throw invalid('حداقل یکی از ایمیل یا موبایل امضاکننده لازم است (کد تأیید به آن فرستاده می‌شود)');
  let payload: Payload; let hash: string;
  if (input.kind === 'REPORT') {
    need(ctx, 'report.project'); await loadProject(ctx, input.refId);
    if (!input.reportBytes) throw invalid('فایل گزارش آماده نیست');
    const f = storeFile(t, 'signatures', `${input.refId}.docx`, input.reportBytes);
    payload = { kind: 'REPORT', title: input.reportTitle ?? 'گزارش رسیدگی', lines: input.reportLines ?? [], fileName: `${input.reportTitle ?? 'report'}.docx`, fileStored: f.storedName, fileSize: f.size };
    hash = sha(input.reportBytes);
  } else {
    need(ctx, 'finance.manage');
    const c = one(await ctx.db.select().from(contracts).where(and(eq(contracts.id, input.refId), eq(contracts.tenantId, t))), 'قرارداد پیدا نشد');
    if (c.status === 'CANCELLED') throw invalid('قرارداد لغو شده است');
    const cust = (await ctx.db.select().from(customers).where(eq(customers.id, c.customerId)))[0];
    const lines = [`شماره قرارداد: ${c.number}`, `مشتری: ${cust?.name ?? ''}`, `شروع: ${c.startDate}${c.endDate ? `   پایان: ${c.endDate}` : ''}`, ...(c.amountRial !== null ? [`مبلغ: ${c.amountRial.toLocaleString('en-US')} ریال`] : [])];
    payload = { kind: 'CONTRACT', title: `قرارداد ${c.number} — ${c.title}`, lines, fileName: c.fileName, fileStored: null, fileSize: c.fileSize };
    if (c.fileStored) {
      const bytes = fs.readFileSync(filePath(t, 'contracts', c.fileStored));
      const f = storeFile(t, 'signatures', c.fileName ?? 'contract.pdf', bytes); // نسخه‌ی ثابت‌شده؛ با ویرایش بعدی قرارداد عوض نمی‌شود
      payload.fileStored = f.storedName; hash = sha(bytes);
    } else hash = sha(JSON.stringify(payload));
  }
  const token = randomBytes(32).toString('base64url');
  const row = (await ctx.db.insert(signatureRequests).output().values({
    tenantId: t, kind: input.kind, refId: input.refId, title: payload.title, payloadJson: JSON.stringify(payload), docHash: hash,
    signerName: name, signerEmail: email, signerMobile: mobile, tokenHash: tokenHash(token),
    expiresAt: new Date(Date.now() + SIGN_LINK_DAYS * 86400_000), createdById: ctx.userId,
  }))[0];
  let emailed = false;
  if (email && ((await loadSmtp(ctx.db, t)) || platformSmtp())) {
    try { await sendMailNow(ctx.db, t, email, `درخواست تأیید: ${payload.title}`, `${name} عزیز،\n\nبرای مشاهده و تأیید «${payload.title}» این پیوند را باز کنید (تا ${SIGN_LINK_DAYS} روز معتبر است):\n${baseUrl()}/sign/${token}\n\nدر آن صفحه یک کد تأیید به ایمیل یا موبایل شما فرستاده می‌شود.`); emailed = true; } catch { /* لینک در صفحه هم نمایش داده می‌شود */ }
  }
  return { id: row.id, token, emailed };
}
const baseUrl = () => (process.env.APP_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, '');

export async function listSignatureRequests(ctx: Ctx, kind: 'REPORT' | 'CONTRACT', refId?: string) {
  if (!canDo(ctx, 'sign.request')) return [];
  return (await ctx.db.select().from(signatureRequests).where(and(eq(signatureRequests.tenantId, tenantOf(ctx)), eq(signatureRequests.kind, kind), ...(refId ? [eq(signatureRequests.refId, refId)] : []))))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((r) => ({ id: r.id, refId: r.refId, title: r.title, signer: r.signerName, status: effectiveStatus(r), signedAt: r.signedAt, signedChannel: r.signedChannel, signedIp: r.signedIp, hash: r.docHash, createdAt: r.createdAt, expiresAt: r.expiresAt }));
}
export const effectiveStatus = (r: SignRow, now = Date.now()): 'PENDING' | 'SIGNED' | 'CANCELLED' | 'EXPIRED' => r.status === 'PENDING' && r.expiresAt.getTime() <= now ? 'EXPIRED' : (r.status as 'PENDING' | 'SIGNED' | 'CANCELLED');

export async function cancelSignatureRequest(ctx: Ctx, id: string) {
  need(ctx, 'sign.request');
  const r = one(await ctx.db.select().from(signatureRequests).where(and(eq(signatureRequests.id, id), eq(signatureRequests.tenantId, tenantOf(ctx)))), 'درخواست پیدا نشد');
  if (r.status === 'SIGNED') throw invalid('این مورد امضا شده و قابل لغو نیست');
  await ctx.db.update(signatureRequests).set({ status: 'CANCELLED', codeHash: null }).where(eq(signatureRequests.id, r.id));
}

/** لینک تازه (قبلی باطل می‌شود)؛ برای وقتی که لینک گم شده یا منقضی شده است. */
export async function renewSignatureLink(ctx: Ctx, id: string) {
  need(ctx, 'sign.request');
  const r = one(await ctx.db.select().from(signatureRequests).where(and(eq(signatureRequests.id, id), eq(signatureRequests.tenantId, tenantOf(ctx)))), 'درخواست پیدا نشد');
  if (r.status !== 'PENDING') throw invalid('فقط درخواست‌های در انتظار امضا لینک تازه می‌گیرند');
  const token = randomBytes(32).toString('base64url');
  await ctx.db.update(signatureRequests).set({ tokenHash: tokenHash(token), codeHash: null, codeAttempts: 0, expiresAt: new Date(Date.now() + SIGN_LINK_DAYS * 86400_000) }).where(eq(signatureRequests.id, r.id));
  return { token };
}

// ---------- سمت امضاکننده (بدون ورود به سامانه) ----------
export async function signatureByToken(db: Db, token: string, now = Date.now()) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const r = (await db.select().from(signatureRequests).where(eq(signatureRequests.tokenHash, tokenHash(token))))[0];
  if (!r) return null;
  const firm = (await db.select().from(tenants).where(eq(tenants.id, r.tenantId)))[0];
  const payload = JSON.parse(r.payloadJson) as Payload;
  return { row: r, status: effectiveStatus(r, now), payload, firmName: firm?.name ?? '',
    channels: { email: !!r.signerEmail, sms: !!r.signerMobile && smsConfigured() },
    maskedEmail: r.signerEmail ? r.signerEmail.replace(/^(.).*(@.*)$/, '$1***$2') : null, maskedMobile: r.signerMobile ? r.signerMobile.slice(0, 4) + '***' + r.signerMobile.slice(-2) : null };
}

export async function signatureFile(db: Db, token: string) {
  const s = await signatureByToken(db, token);
  if (!s || s.status === 'CANCELLED' || s.status === 'EXPIRED' || !s.payload.fileStored) throw notFound('فایل پیدا نشد');
  return { path: filePath(s.row.tenantId, 'signatures', s.payload.fileStored), name: s.payload.fileName ?? 'document' };
}

/** ارسال کد ۶ رقمی یکبارمصرف به ایمیل یا موبایل ثبت‌شده‌ی امضاکننده (نه هر نشانی دلخواه). */
export async function sendSignCode(db: Db, token: string, channel: 'EMAIL' | 'SMS', now = Date.now()) {
  const s = await signatureByToken(db, token, now); if (!s) throw notFound('پیوند معتبر نیست');
  if (s.status !== 'PENDING') throw invalid(s.status === 'SIGNED' ? 'این مورد قبلاً تأیید شده است' : 'این پیوند دیگر معتبر نیست');
  const r = s.row;
  if (r.codeExpiresAt && r.codeExpiresAt.getTime() - CODE_MINUTES * 60_000 > now - RESEND_SECONDS * 1000) throw invalid('کد اخیراً فرستاده شده؛ یک دقیقه صبر کنید و دوباره بخواهید');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  if (channel === 'EMAIL') {
    if (!r.signerEmail) throw invalid('برای این درخواست ایمیلی ثبت نشده است');
    await sendMailNow(db, r.tenantId, r.signerEmail, `کد تأیید: ${code}`, `کد تأیید شما برای «${r.title}»: ${code}\nاین کد تا ${CODE_MINUTES} دقیقه معتبر است. اگر شما درخواست نکرده‌اید، این پیام را نادیده بگیرید.`);
  } else {
    if (!r.signerMobile) throw invalid('برای این درخواست موبایلی ثبت نشده است');
    if (!smsConfigured()) throw invalid('سرویس پیامک فعال نیست؛ کد را از راه ایمیل بگیرید');
    await sendSmsCode(r.signerMobile, code, s.firmName || 'موسسه');
  }
  await db.update(signatureRequests).set({ codeHash: codeHash(r.id, code), codeExpiresAt: new Date(now + CODE_MINUTES * 60_000), codeAttempts: 0 }).where(eq(signatureRequests.id, r.id));
  return { channel };
}

/** تأیید با کد؛ هویت (نام، کانال)، زمان، نشانی اینترنتی، مرورگر و هش سند ثبت می‌شود. */
export async function confirmSignature(db: Db, token: string, code: string, meta: { ip: string; agent: string; channel: 'EMAIL' | 'SMS' }, now = Date.now()) {
  const s = await signatureByToken(db, token, now); if (!s) throw notFound('پیوند معتبر نیست');
  if (s.status === 'SIGNED') return { already: true };
  if (s.status !== 'PENDING') throw invalid('این پیوند دیگر معتبر نیست');
  const r = s.row;
  if (!r.codeHash || !r.codeExpiresAt || r.codeExpiresAt.getTime() < now) throw invalid('کدی فعال نیست یا منقضی شده؛ کد تازه بخواهید');
  if (r.codeAttempts >= MAX_CODE_TRIES) throw invalid('تعداد تلاش‌ها بیش از حد بود؛ کد تازه بخواهید');
  if (codeHash(r.id, code) !== r.codeHash) {
    await db.update(signatureRequests).set({ codeAttempts: r.codeAttempts + 1, ...(r.codeAttempts + 1 >= MAX_CODE_TRIES ? { codeHash: null } : {}) }).where(eq(signatureRequests.id, r.id));
    throw invalid('کد درست نیست');
  }
  const done = await db.update(signatureRequests).set({ status: 'SIGNED', signedAt: new Date(now), signedIp: meta.ip.slice(0, 80), signedAgent: meta.agent.slice(0, 300), signedChannel: meta.channel, codeHash: null })
    .where(and(eq(signatureRequests.id, r.id), eq(signatureRequests.status, 'PENDING'))).output();
  if (!done.length) return { already: true };
  await notify(db, r.tenantId, [r.createdById], { kind: 'SIGNED', subject: 'تأیید الکترونیک انجام شد', body: `${r.signerName} «${r.title}» را تأیید کرد.`, link: r.kind === 'REPORT' ? `/projects/${r.refId}#sign` : '/contracts' }, true);
  return { already: false };
}
export { DalError };
