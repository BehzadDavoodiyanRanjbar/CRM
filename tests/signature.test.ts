import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { makeWorld, type World } from './helpers/world';
import { myNotifications } from '@/lib/dal/notifications';
import { DalError } from '@/lib/dal/core';

const sent: { to: string; text: string }[] = []; const smsSent: { mobile: string; code: string }[] = [];
vi.mock('server-only', () => ({}));
vi.mock('@/lib/mail', async (orig) => ({ ...(await orig<typeof import('@/lib/mail')>()), sendMailNow: async (_db: unknown, _t: string, to: string, _s: string, text: string) => { sent.push({ to, text }); } }));
vi.mock('@/lib/sms', async (orig) => ({ ...(await orig<typeof import('@/lib/sms')>()), smsConfigured: () => true, sendSmsCode: async (mobile: string, code: string) => { smsSent.push({ mobile, code }); } }));
process.env.SESSION_SECRET = 'x'.repeat(48);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sig-')); process.env.UPLOAD_DIR = dir;

let w: World; let sg: typeof import('@/lib/dal/signature');
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
const codeFromMail = () => /: (\d{6})/.exec(sent[sent.length - 1].text)![1];
const DOC = Buffer.from('محتوای گزارش'); const HASH = createHash('sha256').update(DOC).digest('hex');
let token = ''; let reqId = '';
beforeAll(async () => { w = await makeWorld(); sg = await import('@/lib/dal/signature'); }, 180000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('creating requests', () => {
  it('only roles with sign.request, and only for projects they can see', async () => {
    const { a, b } = w; const base = { kind: 'REPORT' as const, refId: a.projectId, signerName: 'مدیر مشتری', signerEmail: 'm@x.ir', reportBytes: DOC, reportTitle: 'گزارش' };
    expect(await err(() => sg.createSignatureRequest(a.staff, base))).toBe('FORBIDDEN');
    expect(await err(() => sg.createSignatureRequest(a.sup2, base))).toBe('FORBIDDEN');          // supervisor of another team
    expect(await err(() => sg.createSignatureRequest(b.manager, base))).not.toBe('OK');           // other firm
    expect(await err(() => sg.createSignatureRequest(a.manager, { ...base, signerEmail: '', signerMobile: '' }))).toBe('INVALID'); // no channel
    expect(await err(() => sg.createSignatureRequest(a.manager, { ...base, signerEmail: 'bad' }))).toBe('INVALID');
    expect(await err(() => sg.createSignatureRequest(a.manager, { ...base, signerMobile: '123', signerEmail: '' }))).toBe('INVALID');
    const r = await sg.createSignatureRequest(a.sup, { ...base, signerMobile: '۰۹۱۲۱۲۳۴۵۶۷' });
    token = r.token; reqId = r.id; expect(token.length).toBeGreaterThan(30);
  });
  it('stores only a hash of the token and the document hash', async () => {
    const row = (await w.db.select().from((await import('@/db')).schema.signatureRequests))[0];
    expect(row.tokenHash).not.toContain(token); expect(row.docHash).toBe(HASH); expect(row.signerMobile).toBe('09121234567');
    const info = (await sg.signatureByToken(w.db, token))!; expect(info.status).toBe('PENDING'); expect(info.maskedEmail).toBe('m***@x.ir'); expect(info.channels.sms).toBe(true);
    expect(await sg.signatureByToken(w.db, 'x'.repeat(43))).toBeNull(); expect(await sg.signatureByToken(w.db, 'short')).toBeNull();
    expect(fs.readFileSync((await sg.signatureFile(w.db, token)).path)).toEqual(DOC); // exact copy is served
  });
});

describe('signing with a one-time code', () => {
  it('code goes only to the registered address; resend is throttled', async () => {
    const t0 = Date.now();
    await sg.sendSignCode(w.db, token, 'EMAIL', t0); expect(sent.at(-1)!.to).toBe('m@x.ir');
    expect(await err(() => sg.sendSignCode(w.db, token, 'EMAIL', t0 + 10_000))).toBe('INVALID');
    await sg.sendSignCode(w.db, token, 'SMS', t0 + 61_000); expect(smsSent.at(-1)!.mobile).toBe('09121234567');
  });
  it('wrong codes are limited to 5 tries then the code dies', async () => {
    const t = Date.now() + 70_000; await sg.sendSignCode(w.db, token, 'EMAIL', t + 200_000);
    const good = codeFromMail(); const wrong = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect(await err(() => sg.confirmSignature(w.db, token, wrong, { ip: '1.1.1.1', agent: 'a', channel: 'EMAIL' }, t + 200_000))).toBe('INVALID');
    expect(await err(() => sg.confirmSignature(w.db, token, good, { ip: '1.1.1.1', agent: 'a', channel: 'EMAIL' }, t + 200_000))).toBe('INVALID'); // even the right one now
  });
  it('expired code is rejected; right code signs and records evidence', async () => {
    const t = Date.now() + 400_000; await sg.sendSignCode(w.db, token, 'EMAIL', t);
    const code = codeFromMail();
    expect(await err(() => sg.confirmSignature(w.db, token, code, { ip: '1', agent: 'a', channel: 'EMAIL' }, t + 11 * 60_000))).toBe('INVALID');
    await sg.sendSignCode(w.db, token, 'EMAIL', t + 12 * 60_000); const c2 = codeFromMail();
    const r = await sg.confirmSignature(w.db, token, ' ' + c2.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]), { ip: '5.6.7.8', agent: 'Mozilla/5.0', channel: 'EMAIL' }, t + 12 * 60_000 + 5000);
    expect(r.already).toBe(false);
    const info = (await sg.signatureByToken(w.db, token))!; expect(info.status).toBe('SIGNED'); expect(info.row.signedIp).toBe('5.6.7.8'); expect(info.row.signedAgent).toBe('Mozilla/5.0'); expect(info.row.signedChannel).toBe('EMAIL'); expect(info.row.codeHash).toBeNull();
    expect((await sg.confirmSignature(w.db, token, c2, { ip: '9', agent: 'b', channel: 'EMAIL' })).already).toBe(true);
    expect((await sg.signatureByToken(w.db, token))!.row.signedIp).toBe('5.6.7.8'); // not overwritten
    expect((await myNotifications(w.a.sup)).some((n) => n.kind === 'SIGNED')).toBe(true);
  });
  it('a signed request cannot be cancelled or renewed; list shows evidence', async () => {
    expect(await err(() => sg.cancelSignatureRequest(w.a.manager, reqId))).toBe('INVALID'); expect(await err(() => sg.renewSignatureLink(w.a.manager, reqId))).toBe('INVALID');
    const l = await sg.listSignatureRequests(w.a.manager, 'REPORT', w.a.projectId); expect(l[0].status).toBe('SIGNED'); expect(l[0].hash).toBe(HASH);
    expect(await sg.listSignatureRequests(w.a.staff, 'REPORT', w.a.projectId)).toEqual([]);
    expect(await sg.listSignatureRequests(w.b.manager, 'REPORT')).toEqual([]);
  });
});

describe('cancel, renew, expiry, contracts', () => {
  it('renew invalidates the old link; cancel blocks everything; expiry is enforced', async () => {
    const { a, b } = w; const mk = async () => sg.createSignatureRequest(a.manager, { kind: 'REPORT', refId: a.projectId, signerName: 'x', signerEmail: 'q@x.ir', reportBytes: DOC });
    const r1 = await mk(); const n = await sg.renewSignatureLink(a.manager, r1.id);
    expect(await sg.signatureByToken(w.db, r1.token)).toBeNull(); expect((await sg.signatureByToken(w.db, n.token))!.status).toBe('PENDING');
    expect(await err(() => sg.cancelSignatureRequest(b.manager, r1.id))).toBe('NOT_FOUND');
    await sg.cancelSignatureRequest(a.manager, r1.id);
    expect(await err(() => sg.sendSignCode(w.db, n.token, 'EMAIL'))).toBe('INVALID'); expect(await err(() => sg.signatureFile(w.db, n.token))).toBe('NOT_FOUND');
    const r2 = await mk(); expect(await err(() => sg.sendSignCode(w.db, r2.token, 'EMAIL', Date.now() + 8 * 86400_000))).toBe('INVALID');
    expect((await sg.signatureByToken(w.db, r2.token))!.status).toBe('PENDING'); // (status computed against the real clock)
  });
  it('contracts: manager only; hash of file or of the data', async () => {
    const { a } = w; const S = (await import('@/db')).schema;
    const c = (await a.manager.db.insert(S.contracts).output().values({ tenantId: a.tenantId, customerId: a.customerId, number: 'C-9', title: 'قرارداد', startDate: '1403/01/01', amountRial: 5000, status: 'ACTIVE' }))[0];
    expect(await err(() => sg.createSignatureRequest(a.sup, { kind: 'CONTRACT', refId: c.id, signerName: 'x', signerEmail: 'q@x.ir' }))).toBe('FORBIDDEN'); // no finance.manage
    const r = await sg.createSignatureRequest(a.manager, { kind: 'CONTRACT', refId: c.id, signerName: 'x', signerEmail: 'q@x.ir' });
    const info = (await sg.signatureByToken(w.db, r.token))!; expect(info.payload.lines.join(' ')).toContain('C-9'); expect(info.row.docHash).toHaveLength(64);
    expect(await err(() => sg.createSignatureRequest(a.manager, { kind: 'CONTRACT', refId: 'nope', signerName: 'x', signerEmail: 'q@x.ir' }))).toBe('NOT_FOUND');
  });
});
