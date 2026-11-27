/** ارسال و استعلام فاکتور از/به سامانه مؤدیان، مدیریت کلید و گزارش ممیزی. فقط 'invoice.manage'. */
import { generateKeyPairSync, createPublicKey } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { type Ctx, DalError, invalid, need, one, tenantOf } from './core';
import { getInvoice } from './invoices';
import { hasErrors } from '../invoice/validate';
import { MoodianClient, MoodianError, moodianErrText, type InquiryItem, type Transport } from '../moodian/client';
import { privateKeyOf } from '../moodian/crypto';
import { openSecret, sealSecret } from '../moodian/secret';

const { taxSettings, taxEnvCreds, invoices, taxSendLogs } = schema;
export const DEFAULT_API_URL = { sandbox: 'https://sandboxrc.tax.gov.ir/req/api/self-tsp', prod: 'https://tp.tax.gov.ir/req/api/self-tsp' } as const;

/** فقط برای آزمون‌ها: جایگزینی لایه‌ی شبکه. */
let testTransport: Transport | undefined; export const __setTransport = (t?: Transport) => { testTransport = t; };
const tokens = new Map<string, { token: string; exp: number }>(); // کلید: tenant:env

type Env = 'sandbox' | 'prod';
const envOf = (v: unknown): Env => (v === 'prod' ? 'prod' : 'sandbox');
const URL_ENV: Record<Env, string> = { sandbox: 'MO_V1_SANDBOX_URL', prod: 'MO_V1_PROD_URL' };
const ALT_PATH = '/requestsmanager/api/self-tsp';
/** آدرس‌های قابل امتحان یک محیط، به ترتیب: آدرس سفارشی (اگر هست) ← متغیر محیطی ← پیش‌فرض ← جایگزین. */
export function apiUrlsFor(env: Env, custom?: string | null): string[] {
  if (custom) return [custom];
  const fromEnv = process.env[URL_ENV[env]]?.trim();
  const def = DEFAULT_API_URL[env]; const alt = def.replace(/\/req\/api\/self-tsp$/, ALT_PATH);
  return [...new Set([fromEnv, def, alt].filter((x): x is string => !!x))];
}
const wrongHostFor = (env: Env, url: string) => (env === 'prod' ? /sandbox/i.test(url) : !/sandbox/i.test(url));

type Creds = { apiUrl: string | null; keyId: string | null; privateKeyEnc: string | null; publicKeyPem: string | null; orgKeyId: string | null; orgPublicKey: string | null; keyCreatedAt: Date | null };
async function settingsRow(ctx: Ctx) { return (await ctx.db.select().from(taxSettings).where(eq(taxSettings.tenantId, tenantOf(ctx))))[0]; }
async function activeEnv(ctx: Ctx): Promise<Env> { return envOf((await settingsRow(ctx))?.env); }
/** انتقال یک‌باره‌ی کلید/آدرس قدیمی (که یکی بود) به ردیف محیط مربوط؛ محیط از روی آدرس ذخیره‌شده حدس زده می‌شود. */
async function migrateLegacy(ctx: Ctx) {
  const t = tenantOf(ctx); const r = await settingsRow(ctx); if (!r || (!r.privateKeyEnc && !r.apiUrl)) return;
  const env: Env = r.apiUrl ? (/sandbox/i.test(r.apiUrl) ? 'sandbox' : 'prod') : envOf(r.env);
  const ex = (await ctx.db.select({ i: taxEnvCreds.id }).from(taxEnvCreds).where(and(eq(taxEnvCreds.tenantId, t), eq(taxEnvCreds.env, env))))[0];
  if (!ex) await ctx.db.insert(taxEnvCreds).values({ tenantId: t, env, apiUrl: r.apiUrl, keyId: r.keyId, privateKeyEnc: r.privateKeyEnc, publicKeyPem: r.publicKeyPem, orgKeyId: r.orgKeyId, orgPublicKey: r.orgPublicKey, keyCreatedAt: r.privateKeyEnc ? new Date() : null });
  await ctx.db.update(taxSettings).set({ apiUrl: null, keyId: null, privateKeyEnc: null, publicKeyPem: null, orgKeyId: null, orgPublicKey: null }).where(eq(taxSettings.tenantId, t));
}
async function credsOf(ctx: Ctx, env: Env): Promise<Creds> {
  await migrateLegacy(ctx);
  const r = (await ctx.db.select().from(taxEnvCreds).where(and(eq(taxEnvCreds.tenantId, tenantOf(ctx)), eq(taxEnvCreds.env, env))))[0];
  return r ?? { apiUrl: null, keyId: null, privateKeyEnc: null, publicKeyPem: null, orgKeyId: null, orgPublicKey: null, keyCreatedAt: null };
}
async function saveCreds(ctx: Ctx, env: Env, v: Partial<Creds>) {
  const t = tenantOf(ctx); await credsOf(ctx, env);
  const ex = (await ctx.db.select({ i: taxEnvCreds.id }).from(taxEnvCreds).where(and(eq(taxEnvCreds.tenantId, t), eq(taxEnvCreds.env, env))))[0];
  if (ex) await ctx.db.update(taxEnvCreds).set({ ...v, updatedAt: new Date() }).where(eq(taxEnvCreds.id, ex.i));
  else await ctx.db.insert(taxEnvCreds).values({ tenantId: t, env, ...v });
  tokens.delete(t + ':' + env);
}

/** تنظیمات یک محیط (پیش‌فرض: محیط فعال شرکت). */
export async function moodianSettings(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const r = await settingsRow(ctx); const active = envOf(r?.env); const env = forEnv ?? active;
  const c = await credsOf(ctx, env);
  return { env, activeEnv: active, apiUrl: c.apiUrl || apiUrlsFor(env)[0], customUrl: !!c.apiUrl, memoryId: r?.taxMemoryId ?? '', hasKey: !!c.privateKeyEnc, publicKeyPem: c.publicKeyPem ?? '', keyId: c.keyId ?? '', orgKeyId: c.orgKeyId ?? '', keyCreatedAt: c.keyCreatedAt };
}

// ---------- کلید ----------
const spkiPem = (privatePem: string) => createPublicKey(privateKeyOf(privatePem)).export({ type: 'spki', format: 'pem' }).toString();
async function storeKey(ctx: Ctx, env: Env, privatePem: string, keyId: string | null) {
  let pub: string;
  try { const k = privateKeyOf(privatePem); if (k.asymmetricKeyType !== 'rsa') throw new Error('rsa'); if ((k.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('size'); pub = spkiPem(privatePem); }
  catch (e) { throw invalid(e instanceof Error && e.message === 'size' ? 'طول کلید باید حداقل ۲۰۴۸ بیت باشد' : 'کلید خصوصی نامعتبر است (فرمت PEM از نوع PKCS#8 / RSA لازم است)'); }
  await saveCreds(ctx, env, { privateKeyEnc: sealSecret(privatePem), publicKeyPem: pub, keyId, orgKeyId: null, orgPublicKey: null, keyCreatedAt: new Date() });
  await log(ctx, { action: 'KEY', ok: true, message: `کلید جدید ثبت شد (${env === 'prod' ? 'واقعی' : 'آزمایشی'})` });
  return pub;
}
/** تولید جفت‌کلید RSA-2048 در خود برنامه؛ کلید عمومی را باید در کارپوشه‌ی همان محیط بارگذاری کرد. */
export async function generateClientKey(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  return await storeKey(ctx, env, privateKey, (await moodianSettings(ctx, env)).keyId || null);
}
export async function saveClientKey(ctx: Ctx, privatePem: unknown, keyId?: unknown, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const p = String(privatePem ?? '').trim(); if (!p) throw invalid('کلید خصوصی خالی است');
  const kid = String(keyId ?? '').trim() || null; if (kid && kid.length > 100) throw invalid('شناسه کلید طولانی است');
  return await storeKey(ctx, forEnv ?? await activeEnv(ctx), p, kid);
}
export async function saveKeyId(ctx: Ctx, keyId: unknown, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx); const kid = String(keyId ?? '').trim() || null; if (kid && kid.length > 100) throw invalid('شناسه کلید طولانی است');
  await saveCreds(ctx, env, { keyId: kid });
}
export async function removeClientKey(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx);
  await saveCreds(ctx, env, { privateKeyEnc: null, publicKeyPem: null, keyId: null, orgKeyId: null, orgPublicKey: null, keyCreatedAt: null });
  await log(ctx, { action: 'KEY', ok: true, message: `کلید حذف شد (${env === 'prod' ? 'واقعی' : 'آزمایشی'})` });
}
export async function saveApiUrl(ctx: Ctx, url: unknown, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx); const u = String(url ?? '').trim();
  if (u && !/^https:\/\/[^\s]+$/.test(u)) throw invalid('آدرس API باید با https:// شروع شود');
  if (u && wrongHostFor(env, u)) throw invalid(env === 'prod' ? 'این آدرس مربوط به محیط آزمایشی (Sandbox) است و برای محیط واقعی مجاز نیست' : 'آدرس محیط آزمایشی باید شامل sandbox باشد');
  await saveCreds(ctx, env, { apiUrl: u && !apiUrlsFor(env).includes(u) ? u : null, orgKeyId: null, orgPublicKey: null });
}

// ---------- گزارش ممیزی ----------
interface LogIn { action: string; ok: boolean; invoiceId?: string | null; uid?: string | null; referenceNumber?: string | null; requestTraceId?: string | null; httpStatus?: number | null; message?: string | null }
async function log(ctx: Ctx, e: LogIn) {
  try { await ctx.db.insert(taxSendLogs).values({ tenantId: tenantOf(ctx), action: e.action, ok: e.ok, invoiceId: e.invoiceId ?? null, uid: e.uid ?? null, referenceNumber: e.referenceNumber ?? null, requestTraceId: e.requestTraceId ?? null, httpStatus: e.httpStatus ?? null, message: (e.message ?? '').slice(0, 1200) || null, userId: ctx.userId }); } catch { /* گزارش نباید عملیات را بشکند */ }
}
export async function listSendLogs(ctx: Ctx, limit = 200) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  return (await ctx.db.select().from(taxSendLogs).where(eq(taxSendLogs.tenantId, t)).orderBy(desc(taxSendLogs.createdAt))).slice(0, limit);
}

// ---------- کلاینت ----------
async function client(ctx: Ctx, forEnv?: Env) {
  const t = tenantOf(ctx); const r = await settingsRow(ctx);
  if (!r?.taxMemoryId) throw invalid('شناسه حافظه مالیاتی در «تنظیمات مؤدیان» ثبت نشده است');
  const env = forEnv ?? envOf(r.env); const cr = await credsOf(ctx, env); const label = env === 'prod' ? 'واقعی' : 'آزمایشی';
  if (!cr.privateKeyEnc) throw invalid(`کلید خصوصی محیط ${label} ثبت نشده است؛ در «تنظیمات مؤدیان» برای همین محیط کلید تولید یا وارد کنید`);
  let pk: string; try { pk = openSecret(cr.privateKeyEnc); } catch (e) { throw invalid(e instanceof Error ? e.message : 'کلید باز نشد'); }
  const tk = t + ':' + env; const urls = apiUrlsFor(env, cr.apiUrl);
  const c = new MoodianClient({ baseUrl: urls[0], baseUrls: urls, memoryId: r.taxMemoryId.toUpperCase(), privateKey: pk, keyId: cr.keyId, orgPublicKey: cr.orgPublicKey, orgKeyId: cr.orgKeyId, transport: testTransport, token: tokens.get(tk) ?? null, retryDelaysMs: Array.from({ length: Math.max(0, Math.min(6, r.connectRetries ?? 3)) }, (_, i) => (testTransport ? 0 : 2000 * (i + 1))), timeoutMs: Math.max(10, Math.min(300, r.timeoutSec ?? 60)) * 1000 });
  return { c, env, remember: async () => { if (c.cfg.token) tokens.set(tk, c.cfg.token); if (c.cfg.orgPublicKey && (c.cfg.orgPublicKey !== cr.orgPublicKey || c.cfg.orgKeyId !== cr.orgKeyId)) await saveCreds(ctx, env, { orgPublicKey: c.cfg.orgPublicKey, orgKeyId: c.cfg.orgKeyId }); } };
}
const failMsg = (e: unknown) => (e instanceof MoodianError ? e.message : e instanceof Error ? e.message : String(e));

/** «آزمایش اتصال»: دریافت کلید سازمان + توکن. */
export async function testConnection(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const { c, remember } = await client(ctx, forEnv);
  try { const si = await c.serverInformation(); await c.token(true); await remember(); await log(ctx, { action: 'TEST', ok: true, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: 'اتصال و دریافت توکن موفق' }); return { ok: true, message: 'اتصال برقرار شد و توکن دریافت شد', serverTime: si.serverTime }; }
  catch (e) { await log(ctx, { action: 'TEST', ok: false, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: failMsg(e) }); throw invalid(failMsg(e)); }
}

// ---------- ارسال ----------
export async function sendInvoice(ctx: Ctx, id: string, opts: { confirmProd?: boolean } = {}) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const g = await getInvoice(ctx, id); const inv = g.invoice;
  if (inv.sendStatus === 'CONFIRMED') throw invalid('این فاکتور قبلاً تأیید شده است');
  if (inv.sendStatus === 'SENT') throw invalid('این فاکتور ارسال شده و منتظر نتیجه است؛ ابتدا «استعلام» بزنید');
  if (hasErrors(g.issues)) throw invalid('فاکتور خطا دارد و ارسال نمی‌شود: ' + g.issues.filter((x) => x.level === 'error').slice(0, 3).map((x) => x.message).join(' | '));
  if (!g.json) throw invalid('شناسه حافظه مالیاتی ثبت نشده است');
  const { c, env, remember } = await client(ctx);
  if (env === 'prod' && !opts.confirmProd) throw invalid('محیط «واقعی» انتخاب شده است؛ ارسال باید صریحاً تأیید شود');
  const uid = randomUUID(); const prev = inv.sendStatus;
  // ادعای انحصاری (پیش از تماس شبکه): دو کلیک/دو درخواست هم‌زمان نمی‌توانند یک فاکتور را دوبار بفرستند.
  const claimed = await ctx.db.update(invoices).set({ sendStatus: 'SENT', sendUid: uid, sendEnv: env, taxNo: g.taxNo, sentAt: new Date(), sendError: null, updatedAt: new Date() })
    .where(and(eq(invoices.id, id), eq(invoices.tenantId, t), inArray(invoices.sendStatus, ['READY', 'REJECTED', 'DRAFT']))).output();
  if (!claimed.length) throw new DalError('CONFLICT', 'وضعیت فاکتور همین الان تغییر کرد؛ صفحه را تازه کنید');
  try {
    const [r] = await c.sendInvoices([{ uid, invoice: g.json }]); await remember();
    if (r.errorCode) {
      const msg = `${r.errorCode}${r.errorDetail ? ': ' + r.errorDetail : ''}`;
      await ctx.db.update(invoices).set({ sendStatus: 'REJECTED', sendError: msg, sendRef: r.referenceNumber, updatedAt: new Date() }).where(and(eq(invoices.id, id), eq(invoices.tenantId, t)));
      await log(ctx, { action: 'SEND', ok: false, invoiceId: id, uid, referenceNumber: r.referenceNumber, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: msg });
      return { status: 'REJECTED' as const, message: msg };
    }
    await ctx.db.update(invoices).set({ sendRef: r.referenceNumber, sendError: null, updatedAt: new Date() }).where(and(eq(invoices.id, id), eq(invoices.tenantId, t)));
    await log(ctx, { action: 'SEND', ok: true, invoiceId: id, uid, referenceNumber: r.referenceNumber, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: 'ارسال شد؛ منتظر نتیجه' });
    return { status: 'SENT' as const, message: 'فاکتور ارسال شد. نتیجه را با «استعلام» بگیرید.' };
  } catch (e) {
    const timeout = e instanceof MoodianError && e.status === undefined && /مهلت/.test(e.message); // پاسخ گم شده؛ ممکن است سامانه دریافت کرده باشد
    const msg = failMsg(e);
    // خطای انتقال (شبکه/۵xx/۴۰۱) → فاکتور «آماده ارسال» می‌ماند و دوباره قابل ارسال است؛ فقط «مهلت تمام شد» نامعلوم است.
    if (!timeout) await ctx.db.update(invoices).set({ sendStatus: prev === 'DRAFT' ? 'READY' : prev, sendError: (e instanceof MoodianError && e.status !== undefined && e.status < 500 ? '' : 'خطای انتقال: ') + msg, updatedAt: new Date() }).where(and(eq(invoices.id, id), eq(invoices.tenantId, t)));
    else await ctx.db.update(invoices).set({ sendError: 'نتیجه‌ی ارسال نامعلوم است (' + msg + ')؛ «استعلام» بزنید. تا روشن‌شدن نتیجه دوباره نفرستید.', updatedAt: new Date() }).where(and(eq(invoices.id, id), eq(invoices.tenantId, t)));
    await log(ctx, { action: 'SEND', ok: false, invoiceId: id, uid, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: (timeout ? 'نامعلوم: ' : '') + msg });
    throw invalid(timeout ? 'ارسال نامعلوم ماند: ' + msg + ' — برای روشن‌شدن نتیجه «استعلام» بزنید.' : msg);
  }
}

// ---------- استعلام ----------
function verdict(it: InquiryItem | undefined): { status: 'CONFIRMED' | 'REJECTED' | null; error: string | null; note: string } {
  if (!it) return { status: null, error: null, note: 'نتیجه‌ای برنگشت' };
  const s = it.status.toUpperCase();
  if (s === 'SUCCESS') return { status: 'CONFIRMED', error: null, note: it.warning.length ? 'تأیید با هشدار: ' + moodianErrText(it.warning) : 'تأیید شد' };
  if (s === 'FAILED') return { status: 'REJECTED', error: moodianErrText(it.error) || 'رد شد (جزئیات خطا برنگشت)', note: 'رد شد' };
  if (s === 'IN_PROGRESS') return { status: null, error: null, note: 'هنوز در صف بررسی است' };
  if (s === 'NOT_FOUND') return { status: null, error: null, note: 'شماره پیگیری پیدا نشد (ممکن است هنوز ثبت نشده باشد)' };
  return { status: null, error: null, note: 'وضعیت ناشناخته: ' + it.status };
}
async function apply(ctx: Ctx, invoiceId: string, uid: string, it: InquiryItem | undefined, c: MoodianClient) {
  const t = tenantOf(ctx); const v = verdict(it);
  if (v.status) await ctx.db.update(invoices).set({ sendStatus: v.status, sendError: v.error, sendRef: it?.referenceNumber ?? undefined, updatedAt: new Date() }).where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, t), eq(invoices.sendStatus, 'SENT')));
  else if (it?.status.toUpperCase() === 'NOT_FOUND' || it?.status.toUpperCase() === 'IN_PROGRESS') { /* بدون تغییر */ }
  await log(ctx, { action: 'INQUIRY', ok: v.status !== 'REJECTED', invoiceId, uid, referenceNumber: it?.referenceNumber, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: v.note + (v.error ? ' — ' + v.error : '') });
  return v;
}
export async function inquireInvoice(ctx: Ctx, id: string) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const inv = one(await ctx.db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.tenantId, t))), 'فاکتور پیدا نشد');
  if (!inv.sendUid) throw invalid('این فاکتور هنوز ارسال نشده است');
  const { c, remember } = await client(ctx, inv.sendEnv ? envOf(inv.sendEnv) : undefined);
  try { const [it] = await c.inquiryByUid([inv.sendUid]); await remember(); const v = await apply(ctx, id, inv.sendUid, it, c); return { status: v.status ?? 'SENT', message: v.note, error: v.error }; }
  catch (e) { await log(ctx, { action: 'INQUIRY', ok: false, invoiceId: id, uid: inv.sendUid, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: failMsg(e) }); throw invalid(failMsg(e)); }
}
/** استعلام همه‌ی فاکتورهای «ارسال‌شده» (دسته‌ای ۵۰تایی). */
export async function inquirePending(ctx: Ctx) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const rows = (await ctx.db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.sendStatus, 'SENT')))).filter((r) => r.sendUid);
  if (!rows.length) return { checked: 0, confirmed: 0, rejected: 0, pending: 0 };
  let confirmed = 0, rejected = 0, pending = 0; const active = await activeEnv(ctx);
  for (const env of ['sandbox', 'prod'] as Env[]) { // هر فاکتور از همان محیطی که در آن ارسال شده استعلام می‌شود
    const mine = rows.filter((r) => envOf(r.sendEnv ?? active) === env); if (!mine.length) continue;
    const { c, remember } = await client(ctx, env);
    for (let i = 0; i < mine.length; i += 50) {
      const part = mine.slice(i, i + 50); let items: InquiryItem[];
      try { items = await c.inquiryByUid(part.map((r) => r.sendUid!)); await remember(); } catch (e) { await log(ctx, { action: 'INQUIRY', ok: false, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: failMsg(e) }); throw invalid(failMsg(e)); }
      for (const r of part) { const v = await apply(ctx, r.id, r.sendUid!, items.find((x) => x.uid === r.sendUid), c); if (v.status === 'CONFIRMED') confirmed++; else if (v.status === 'REJECTED') rejected++; else pending++; }
    }
  }
  return { checked: rows.length, confirmed, rejected, pending };
}

/** «تست شبکه»: به آدرس‌های هر محیط یک درخواست ساده می‌زند (بدون کلید و توکن) و نتیجه را برمی‌گرداند. */
export async function networkTest(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx); const cr = await credsOf(ctx, env); const out: { url: string; ok: boolean; status: number | null; ms: number; note: string }[] = [];
  const tp = testTransport ?? (await import('../moodian/client')).fetchTransport;
  for (const base of apiUrlsFor(env, cr.apiUrl)) {
    const t0 = Date.now(); const url = base.replace(/\/+$/, '') + '/sync/GET_SERVER_INFORMATION';
    try { const r = await tp(url, { method: 'POST', headers: { 'Content-Type': 'application/json', requestTraceId: randomUUID(), timestamp: String(Date.now()) }, body: '{}', timeoutMs: 20_000 });
      const ok = ![404, 502, 503, 504].includes(r.status);
      out.push({ url: base, ok, status: r.status, ms: Date.now() - t0, note: ok ? 'شبکه سالم است' : r.status === 404 ? 'مسیر پیدا نشد (آدرس عوض شده؟)' : 'سرور سازمان موقتاً در دسترس نیست؛ شبکه‌ی شما مشکلی ندارد' });
    } catch (e) { out.push({ url: base, ok: false, status: null, ms: Date.now() - t0, note: failMsg(e) }); }
  }
  await log(ctx, { action: 'TEST', ok: out.some((x) => x.ok), message: `تست شبکه (${env === 'prod' ? 'واقعی' : 'آزمایشی'}): ` + out.map((x) => `${x.status ?? 'بدون پاسخ'} ${x.ms}ms`).join(' | ') });
  return out;
}

/** «تشخیص کامل»: چهار گام پشت‌سرهم (شبکه ← کلید سازمان ← توکن ← شناسه حافظه) و گزارش هر گام؛ هیچ فاکتوری ارسال نمی‌شود. */
export async function probe(ctx: Ctx, forEnv?: Env) {
  need(ctx, 'invoice.manage'); const env = forEnv ?? await activeEnv(ctx);
  const steps: { step: string; ok: boolean; ms: number; note: string }[] = [];
  const add = (step: string, ok: boolean, t0: number, note: string) => { steps.push({ step, ok, ms: Date.now() - t0, note }); return ok; };
  let t0 = Date.now(); const net = await networkTest(ctx, env);
  if (!add('۱) شبکه', net.some((x) => x.ok), t0, net.map((x) => `${x.status ?? 'بدون پاسخ'}`).join('/'))) return { env, ok: false, steps };
  let c: MoodianClient; let remember: () => Promise<void>;
  try { ({ c, remember } = await client(ctx, env)); } catch (e) { add('۲) تنظیمات', false, Date.now(), failMsg(e)); return { env, ok: false, steps }; }
  t0 = Date.now(); try { const si = await c.serverInformation(); add('۲) کلید سازمان', true, t0, 'شناسه ' + si.keyId); } catch (e) { add('۲) کلید سازمان', false, t0, failMsg(e)); return { env, ok: false, steps }; }
  t0 = Date.now(); try { await c.token(true); add('۳) توکن', true, t0, 'دریافت شد'); } catch (e) { add('۳) توکن', false, t0, failMsg(e)); return { env, ok: false, steps }; }
  t0 = Date.now(); try { await c.fiscalInformation(); add('۴) شناسه حافظه', true, t0, 'معتبر است'); } catch (e) { add('۴) شناسه حافظه', false, t0, failMsg(e)); }
  await remember();
  const ok = steps.every((x) => x.ok);
  await log(ctx, { action: 'TEST', ok, requestTraceId: c.lastCall?.requestTraceId, httpStatus: c.lastCall?.status, message: `تشخیص کامل (${env === 'prod' ? 'واقعی' : 'آزمایشی'}): ` + steps.map((x) => `${x.step} ${x.ok ? 'موفق' : 'ناموفق: ' + x.note}`).join(' | ') });
  return { env, ok, steps };
}

/** ارسال همه‌ی فاکتورهای «آماده ارسال» (به ترتیب سریال). خطای یک فاکتور مانع بقیه نمی‌شود. */
export async function sendReady(ctx: Ctx, opts: { confirmProd?: boolean } = {}) {
  need(ctx, 'invoice.manage'); const t = tenantOf(ctx);
  const rows = (await ctx.db.select().from(invoices).where(and(eq(invoices.tenantId, t), eq(invoices.sendStatus, 'READY')))).filter((r) => !r.superseded).sort((a, b) => Number(a.serialNo) - Number(b.serialNo));
  let sent = 0; const failed: string[] = [];
  for (const r of rows) {
    try { const x = await sendInvoice(ctx, r.id, opts); if (x.status === 'SENT') sent++; else failed.push(`${Number(r.serialNo)}: ${x.message}`); }
    catch (e) { if (e instanceof DalError && /واقعی.*تأیید/.test(e.message)) throw e; failed.push(`${Number(r.serialNo)}: ${e instanceof Error ? e.message : 'خطا'}`); }
  }
  return { total: rows.length, sent, failed };
}
