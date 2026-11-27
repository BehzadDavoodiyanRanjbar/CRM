process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDecipheriv, createPrivateKey, createPublicKey, createVerify, constants, privateDecrypt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { makeWorld, type World } from './helpers/world';
import { schema } from '@/db';
import { DalError } from '@/lib/dal/core';
import { updateCustomer } from '@/lib/dal/crm';
import * as inv from '@/lib/dal/invoices';
import * as md from '@/lib/dal/moodian';
import { normalize, xorTrim, withoutSigKeyId } from '@/lib/moodian/crypto';
import { MoodianError, type Transport } from '@/lib/moodian/client';

const fx = 'tests/fixtures/moodian/';
const orgPriv = createPrivateKey(readFileSync(fx + 'test-org-private.pem', 'utf8')); const orgPub = readFileSync(fx + 'test-org-public.b64', 'utf8').trim();
let w: World; let clientPub = '';
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const verify = (pem: string, text: string, sig: string) => createVerify('RSA-SHA256').update(Buffer.from(text, 'utf8')).verify(createPublicKey(pem), Buffer.from(sig, 'base64'));
const decrypt = (p: { symmetricKey: string; iv: string; data: string }) => {
  const key = Buffer.from(privateDecrypt({ key: orgPriv, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(p.symmetricKey, 'base64')).toString('utf8'), 'hex'); const raw = Buffer.from(p.data, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(p.iv, 'hex'), { authTagLength: 16 }); d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(xorTrim(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]), key).toString('utf8'));
};

// سرور جعلی مؤدیان: امضای درخواست/بسته را با کلید عمومی مشتری راستی‌آزمایی می‌کند و بسته‌ی رمزشده را باز می‌کند.
const srv = { calls: [] as string[], tokenLife: 3600, rejectToken401Once: false, status: 'SUCCESS' as string, netDown: false, connectFail: 0, timeout: false, sent: [] as { uid: string; invoice: Record<string, unknown> }[], badSig: 0, orderKeyOk: true };
const transport: Transport = async (url, init) => {
  if (srv.netDown) throw new MoodianError('اتصال برقرار نشد');
  if (srv.connectFail > 0) { srv.connectFail--; throw new MoodianError('Connect Timeout Error', undefined, 'CONNECT'); }
  if (srv.timeout && url.includes('/async/')) throw new MoodianError('پاسخی از سامانه مؤدیان نرسید (مهلت تمام شد)');
  const path = url.split('/req/api/self-tsp')[1]; srv.calls.push(path); const body = JSON.parse(init.body); const h = init.headers;
  const ok = (result: unknown) => ({ status: 200, text: JSON.stringify({ timestamp: 1, result }) });
  const req = { sig: body.signature as string, hdr: { requestTraceId: h.requestTraceId, timestamp: h.timestamp, ...(h.Authorization ? { Authorization: h.Authorization } : {}) } };
  if (path.startsWith('/sync/')) {
    expect(verify(clientPub, normalize(withoutSigKeyId(body.packet), req.hdr)!, req.sig)).toBe(true);
    const t = path.slice(6);
    if (t === 'GET_SERVER_INFORMATION') return ok({ data: { serverTime: 1, publicKeys: [{ key: orgPub, id: 'ORGKEY1', algorithm: 'RSA', purpose: 1 }] } });
    if (t === 'GET_TOKEN') { expect(body.packet.data.username).toBe('ABC123'); return ok({ data: { token: 'TOKEN-' + srv.calls.length, expiresIn: srv.tokenLife } }); }
    if (!h.Authorization?.startsWith('Bearer TOKEN-')) return { status: 401, text: '{}' };
    if (srv.rejectToken401Once) { srv.rejectToken401Once = false; return { status: 401, text: '{}' }; }
    if (t === 'GET_FISCAL_INFORMATION') return ok({ data: { nameTrade: 'x', fiscalStatus: 'ACTIVE' } });
    if (t === 'INQUIRY_BY_UID') return ok({ data: (body.packet.data as { uid: string }[]).map((x) => ({ referenceNumber: 'REF-' + x.uid.slice(0, 4), uid: x.uid, status: srv.status, packetType: 'receive_invoice_confirm', fiscalId: 'ABC123', data: { error: srv.status === 'FAILED' ? [{ code: '012802', message: 'مجاز نیست', errorType: 'ERROR' }] : [], warning: [], success: srv.status === 'SUCCESS' } })) });
  }
  if (path === '/async/normal-enqueue') {
    if (!h.Authorization?.startsWith('Bearer TOKEN-')) return { status: 401, text: '{}' };
    if (srv.rejectToken401Once) { srv.rejectToken401Once = false; return { status: 401, text: '{}' }; }
    const norm = normalize(body.packets.map((p: Record<string, unknown>) => (p.signatureKeyId ? p : withoutSigKeyId(p as never))), req.hdr)!; if (!verify(clientPub, norm, req.sig)) srv.badSig++;
    const res = body.packets.map((p: { uid: string; dataSignature: string; symmetricKey: string; iv: string; data: string; encryptionKeyId: string }) => {
      expect(p.encryptionKeyId).toBe('ORGKEY1'); const invoice = decrypt(p); if (!verify(clientPub, normalize(invoice)!, p.dataSignature)) srv.badSig++;
      srv.sent.push({ uid: p.uid, invoice }); return { uid: p.uid, referenceNumber: 'REF-' + p.uid.slice(0, 4), errorCode: null, errorDetail: null };
    });
    return ok(res).status === 200 ? { status: 200, text: JSON.stringify({ timestamp: 1, result: res }) } : { status: 500, text: '' };
  }
  return { status: 404, text: '{}' };
};

const form = (): inv.InvoiceForm => ({ customerId: w.a.customerId, dateJalali: '1403/01/20', timeHM: '10:00', inty: 1, inp: 1, ins: 1, setm: 2, items: [{ sstid: '2720000000001', sstt: 'خدمات', am: 1, fee: 1_000_000, vra: 10 }] } as inv.InvoiceForm);
const row = async (id: string) => (await w.a.manager.db.select().from(schema.invoices).where(eq(schema.invoices.id, id)))[0];

beforeAll(async () => {
  w = await makeWorld(); md.__setTransport(transport);
  await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'sandbox', defaultVat: '10', defaultSstid: '2720000000001' });
  await updateCustomer(w.a.manager, w.a.customerId, { name: 'شرکت نمونه', economicCode: '10320000000', personType: 2 });
  clientPub = await md.generateClientKey(w.a.manager);
});

describe('moodian send / inquiry against a signature-verifying fake server', () => {
  it('permissions & tenant isolation; key is stored sealed, never as PEM; only public key is shown', async () => {
    expect(await codeOf(() => md.testConnection(w.a.staff))).toBe('FORBIDDEN');
    const s = await md.moodianSettings(w.a.manager); expect(s.hasKey).toBe(true); expect(s.publicKeyPem).toContain('BEGIN PUBLIC KEY'); expect(JSON.stringify(s)).not.toContain('PRIVATE');
    const raw = (await w.a.manager.db.select().from(schema.taxEnvCreds))[0]; expect(raw.privateKeyEnc).toMatch(/^v1:/); expect(raw.privateKeyEnc).not.toContain('PRIVATE');
    expect((await md.moodianSettings(w.b.manager)).hasKey).toBe(false);
    expect(await codeOf(() => md.sendInvoice(w.b.manager, 'x'))).toBe('NOT_FOUND');
  });
  it('rejects an invalid / short key', async () => {
    expect(await codeOf(() => md.saveClientKey(w.a.manager, 'not a key'))).toBe('INVALID');
  });
  it('test connection fetches the org key and a token', async () => {
    const r = await md.testConnection(w.a.manager); expect(r.ok).toBe(true); expect((await md.moodianSettings(w.a.manager)).orgKeyId).toBe('ORGKEY1');
  });
  it('full probe reports four steps; staff forbidden; stops at the first failing step', async () => {
    expect(await codeOf(() => md.probe(w.a.staff))).toBe('FORBIDDEN');
    md.__setTransport((u, i) => (i.body === '{}' ? Promise.resolve({ status: 200, text: '{}' }) : transport(u, i))); // درخواست خام تست شبکه‌ی گام ۱
    const r = await md.probe(w.a.manager, 'sandbox'); md.__setTransport(transport); expect(r.steps.map((x) => x.step.slice(0, 2))).toEqual(['۱)', '۲)', '۳)', '۴)']); expect(r.steps.every((x) => x.ok)).toBe(true); expect(r.ok).toBe(true);
    md.__setTransport(async () => ({ status: 503, text: '' }));
    const bad = await md.probe(w.a.manager, 'sandbox'); md.__setTransport(transport);
    expect(bad.ok).toBe(false); expect(bad.steps).toHaveLength(1); expect(bad.steps[0].step).toContain('شبکه');
  });
  it('global settings: timeout/retries default, validated, saved, and used by the client', async () => {
    const g = await inv.getTaxSettings(w.a.manager); expect([g.timeoutSec, g.connectRetries]).toEqual([60, 3]);
    expect(await codeOf(() => inv.saveTaxSettings(w.a.manager, { ...g, timeoutSec: '5' }))).toBe('INVALID');
    expect(await codeOf(() => inv.saveTaxSettings(w.a.manager, { ...g, connectRetries: '9' }))).toBe('INVALID');
    await inv.saveTaxSettings(w.a.manager, { ...g, timeoutSec: '90', connectRetries: '1' });
    const h = await inv.getTaxSettings(w.a.manager); expect([h.timeoutSec, h.connectRetries]).toEqual([90, 1]);
    srv.connectFail = 2; const bad = await codeOf(() => md.testConnection(w.a.manager)); srv.connectFail = 0; expect(bad).toBeTruthy(); // ۱ تلاش مجدد کافی نیست
    await inv.saveTaxSettings(w.a.manager, { ...g, timeoutSec: '60', connectRetries: '3' });
    srv.connectFail = 2; expect((await md.testConnection(w.a.manager)).ok).toBe(true); srv.connectFail = 0;
  });
  it('scenarios T1..T9: drafts only in sandbox, valid, and T6-T8 need a sent reference', async () => {
    const cust = w.a.customerId; const ids: Record<string, string> = {};
    for (const id of ['T1', 'T2', 'T3', 'T4', 'T5', 'T9']) { const r = await inv.createScenarioDraft(w.a.manager, id, { customerId: cust }); const g = await row(r.id); expect(g.sendStatus).not.toBe('SENT'); ids[id] = r.id; expect(await w.a.manager.db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, r.id))).not.toHaveLength(0); }
    expect((await row(ids.T9)).inty).toBe(2); expect((await row(ids.T3)).setm).toBe(3);
    expect(await codeOf(() => inv.createScenarioDraft(w.a.manager, 'T6', { refId: ids.T1 }))).toBe('INVALID'); // مرجع هنوز ارسال نشده
    expect(await codeOf(() => inv.createScenarioDraft(w.a.manager, 'T1', {}))).toBe('INVALID');
    expect(await codeOf(() => inv.createScenarioDraft(w.a.staff, 'T1', { customerId: cust }))).toBe('FORBIDDEN');
    for (const k of ['T1', 'T2', 'T3']) await md.sendInvoice(w.a.manager, ids[k]); expect((await row(ids.T1)).sendStatus).toBe('SENT');
    const t6 = await inv.createScenarioDraft(w.a.manager, 'T6', { refId: ids.T1 }); expect((await row(t6.id)).ins).toBe(2);
    const t7 = await inv.createScenarioDraft(w.a.manager, 'T7', { refId: ids.T2 }); expect((await row(t7.id)).ins).toBe(4);
    const t8 = await inv.createScenarioDraft(w.a.manager, 'T8', { refId: ids.T3 }); expect((await row(t8.id)).ins).toBe(3);
    const g = await inv.getTaxSettings(w.a.manager); await inv.saveTaxSettings(w.a.manager, { ...g, env: 'prod' });
    expect(await codeOf(() => inv.createScenarioDraft(w.a.manager, 'T1', { customerId: cust }))).toBe('INVALID'); // محیط واقعی
    await inv.saveTaxSettings(w.a.manager, { ...g, env: 'sandbox' }); srv.sent.length = 0;
  });
  it('sends: packet is signed, encrypted and request-signed correctly; invoice becomes SENT, then CONFIRMED on SUCCESS', async () => {
    const c = await inv.createInvoice(w.a.manager, form()); expect(c.status).toBe('READY');
    const r = await md.sendInvoice(w.a.manager, c.id); expect(r.status).toBe('SENT');
    expect(srv.badSig).toBe(0); expect(srv.sent).toHaveLength(1);
    const sent = srv.sent[0].invoice as { header: Record<string, unknown>; body: unknown[] }; expect(sent.header.tbill).toBe(1_100_000); expect(String(sent.header.taxid)).toHaveLength(22);
    const a = await row(c.id); expect(a.sendStatus).toBe('SENT'); expect(a.sendUid).toBe(srv.sent[0].uid); expect(a.sendRef).toMatch(/^REF-/);
    expect(await codeOf(() => md.sendInvoice(w.a.manager, c.id))).toBe('INVALID'); // ارسال دوباره‌ی SENT ممنوع
    expect(await codeOf(() => inv.deleteInvoice(w.a.manager, c.id))).toBe('FORBIDDEN'); // قفل
    srv.status = 'IN_PROGRESS'; expect((await md.inquireInvoice(w.a.manager, c.id)).status).toBe('SENT');
    srv.status = 'SUCCESS'; expect((await md.inquireInvoice(w.a.manager, c.id)).status).toBe('CONFIRMED'); expect((await row(c.id)).sendStatus).toBe('CONFIRMED');
  });
  it('FAILED inquiry → REJECTED with the tax-office error; the invoice becomes editable and can be re-sent', async () => {
    const c = await inv.createInvoice(w.a.manager, form()); await md.sendInvoice(w.a.manager, c.id);
    srv.status = 'FAILED'; const r = await md.inquireInvoice(w.a.manager, c.id); expect(r.status).toBe('REJECTED'); expect(r.error).toContain('012802');
    expect((await row(c.id)).sendError).toContain('012802');
    srv.status = 'SUCCESS'; const again = await md.sendInvoice(w.a.manager, c.id); expect(again.status).toBe('SENT');
  });
  it('bulk inquiry updates every pending invoice', async () => {
    srv.status = 'SUCCESS'; const a = await inv.createInvoice(w.a.manager, form()); const b = await inv.createInvoice(w.a.manager, form());
    await md.sendInvoice(w.a.manager, a.id); await md.sendInvoice(w.a.manager, b.id);
    const r = await md.inquirePending(w.a.manager); expect(r.confirmed).toBeGreaterThanOrEqual(2); expect((await row(a.id)).sendStatus).toBe('CONFIRMED');
  });
  it('an expired token (401) is renewed once and the call succeeds', async () => {
    const c = await inv.createInvoice(w.a.manager, form()); srv.rejectToken401Once = true;
    expect((await md.sendInvoice(w.a.manager, c.id)).status).toBe('SENT'); expect(srv.badSig).toBe(0);
  });
  it('connect-timeouts (request never reached the server) are retried; if they persist the invoice stays READY', async () => {
    const c = await inv.createInvoice(w.a.manager, form()); srv.connectFail = 2;
    expect((await md.sendInvoice(w.a.manager, c.id)).status).toBe('SENT'); expect(srv.connectFail).toBe(0);
    const d = await inv.createInvoice(w.a.manager, form()); srv.connectFail = 99;
    expect(await codeOf(() => md.sendInvoice(w.a.manager, d.id))).toBe('INVALID'); srv.connectFail = 0;
    expect((await row(d.id)).sendStatus).toBe('READY'); expect((await md.sendInvoice(w.a.manager, d.id)).status).toBe('SENT');
  });
  it('connection failure keeps the invoice READY and re-sendable; only a lost response (timeout) is left uncertain', async () => {
    const c = await inv.createInvoice(w.a.manager, form()); srv.netDown = true;
    expect(await codeOf(() => md.sendInvoice(w.a.manager, c.id))).toBe('INVALID'); srv.netDown = false;
    const a = await row(c.id); expect(a.sendStatus).toBe('READY'); expect(a.sendError).toContain('خطای انتقال');
    srv.timeout = true; expect(await codeOf(() => md.sendInvoice(w.a.manager, c.id))).toBe('INVALID'); srv.timeout = false;
    const b = await row(c.id); expect(b.sendStatus).toBe('SENT'); expect(b.sendError).toContain('نامعلوم');
    expect(await codeOf(() => md.sendInvoice(w.a.manager, c.id))).toBe('INVALID');
  });
  it('credentials are separate per environment; the sent invoice remembers its environment and tax number', async () => {
    const sb = await md.moodianSettings(w.a.manager, 'sandbox'); const pr = await md.moodianSettings(w.a.manager, 'prod');
    expect(sb.hasKey).toBe(true); expect(pr.hasKey).toBe(false);
    await md.generateClientKey(w.a.manager, 'prod'); const pr2 = await md.moodianSettings(w.a.manager, 'prod');
    expect(pr2.hasKey).toBe(true); expect(pr2.publicKeyPem).not.toBe((await md.moodianSettings(w.a.manager, 'sandbox')).publicKeyPem);
    await md.removeClientKey(w.a.manager, 'prod'); expect((await md.moodianSettings(w.a.manager, 'prod')).hasKey).toBe(false); expect((await md.moodianSettings(w.a.manager, 'sandbox')).hasKey).toBe(true);
    const c = await inv.createInvoice(w.a.manager, form()); await md.sendInvoice(w.a.manager, c.id); const a = await row(c.id);
    expect(a.sendEnv).toBe('sandbox'); expect(a.taxNo).toHaveLength(22);
  });
  it('API URL rules: sandbox url cannot be set for prod; fallback list and 404 fallback', async () => {
    expect(await codeOf(() => md.saveApiUrl(w.a.manager, 'https://sandboxrc.tax.gov.ir/req/api/self-tsp', 'prod'))).toBe('INVALID');
    const l = md.apiUrlsFor('prod'); expect(l[0]).toBe('https://tp.tax.gov.ir/req/api/self-tsp'); expect(l[1]).toBe('https://tp.tax.gov.ir/requestsmanager/api/self-tsp');
    md.__setTransport(async (u) => (u.includes('/req/api/') ? { status: 503, text: '' } : { status: 200, text: '{}' }));
    const r = await md.networkTest(w.a.manager, 'sandbox'); md.__setTransport(transport);
    expect(r[0].ok).toBe(false); expect(r[0].note).toContain('موقتاً'); expect(r[1].ok).toBe(true); expect(r[1].status).toBe(200);
  });
  it('production needs explicit confirmation; invalid invoices are not sent', async () => {
    const bad = await inv.createInvoice(w.a.manager, { ...form(), items: [{ sstid: '1', sstt: 'x', am: 1, fee: 5, vra: 10 }] } as inv.InvoiceForm);
    expect(await codeOf(() => md.sendInvoice(w.a.manager, bad.id))).toBe('INVALID');
    await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'prod', defaultVat: '10', defaultSstid: '2720000000001' });
    const c = await inv.createInvoice(w.a.manager, form());
    expect(await codeOf(() => md.sendInvoice(w.a.manager, c.id))).toBe('INVALID');
    await inv.saveTaxSettings(w.a.manager, { economicCode: '12345678901', taxMemoryId: 'abc123', env: 'sandbox', defaultVat: '10', defaultSstid: '2720000000001' });
  });
  it('audit log has entries and never contains key material or tokens', async () => {
    const logs = await md.listSendLogs(w.a.manager); expect(logs.length).toBeGreaterThan(5);
    const all = JSON.stringify(logs); expect(all).not.toContain('PRIVATE'); expect(all).not.toContain('TOKEN-'); expect(logs.some((l) => l.action === 'SEND' && l.ok)).toBe(true);
    expect((await md.listSendLogs(w.b.manager)).length).toBe(0);
  });

  it('اصلاحی / برگشت / ابطال: فقط روی فاکتور ارسال‌شده، با ردیف‌های کپی‌شده و مرجع درست', async () => {
    const draft = await inv.createInvoice(w.a.manager, form());
    expect(await codeOf(() => inv.draftFromRef(w.a.manager, draft.id, 2))).toBe('INVALID'); // هنوز ارسال نشده
    await md.sendInvoice(w.a.manager, draft.id);
    const fix = await inv.draftFromRef(w.a.manager, draft.id, 2);
    expect(fix).toMatchObject({ ins: 2, refInvoiceId: draft.id, customerId: w.a.customerId }); expect(fix.items).toHaveLength(1); expect(fix.items[0].refSstid).toBe('2720000000001');
    const ret = await inv.draftFromRef(w.a.manager, draft.id, 4); expect(ret.ins).toBe(4);
    expect(String(fix.refTaxId)).toMatch(/^[0-9A-Z]{22}$/); expect(ret.refTaxId).toBe(fix.refTaxId); // شماره مالیاتی مرجع خودکار پر می‌شود
    const g0 = await inv.getInvoice(w.a.manager, draft.id); expect(inv.refActions(g0.invoice)).toEqual({ correct: true, cancel: true, ret: true });
    // ابطال یک‌مرحله‌ای
    const c = await inv.createCancelInvoice(w.a.manager, draft.id);
    const cr = await row(c.id); expect(cr.ins).toBe(3); expect(cr.refInvoiceId).toBe(draft.id); expect(cr.sendStatus).toBe('READY'); expect(cr.taxNo).toBeFalsy();
    const g1 = await inv.getInvoice(w.a.manager, draft.id); expect(g1.invoice.superseded).toBe(true);
    expect(inv.refActions(g1.invoice)).toEqual({ correct: false, cancel: false, ret: false });
    expect(await codeOf(() => inv.createCancelInvoice(w.a.manager, draft.id))).toBe('INVALID'); // قبلاً ابطال شده
    expect(await codeOf(() => inv.draftFromRef(w.a.manager, c.id, 2))).toBe('INVALID'); // مرجع ابطالی نمی‌شود
    // فاکتور ابطالی به سامانه می‌رود و بدنه‌ی خالی دارد
    srv.sent.length = 0; expect((await md.sendInvoice(w.a.manager, c.id)).status).toBe('SENT');
    expect(srv.sent.at(-1)?.invoice.body).toEqual([]); expect(srv.sent.at(-1)?.invoice.header).toMatchObject({ ins: 3 });
  });

  it('ساعت صدور در آینده خطا می‌دهد و فاکتور آماده‌ی ارسال نمی‌شود؛ ساعت گذشته مشکلی ندارد', async () => {
    const todayJalali = () => String(w.a.manager.today); // تاریخ ثابتِ دنیای تست
    const bad = await inv.createInvoice(w.a.manager, { ...form(), dateJalali: todayJalali(), timeHM: '23:59' });
    expect(bad.status).toBe('DRAFT'); expect(bad.issues.some((x) => x.field === 'time')).toBe(true);
    const ok = await inv.createInvoice(w.a.manager, { ...form(), dateJalali: todayJalali(), timeHM: '00:00' });
    expect(ok.issues.some((x) => x.field === 'time')).toBe(false);
  });
});
