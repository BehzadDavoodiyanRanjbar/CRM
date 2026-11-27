import { describe, expect, it } from 'vitest';
import { createDecipheriv, createPrivateKey, privateDecrypt, constants } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fullInvoice } from '@/lib/invoice/json';
import { normalize, signText, xorTrim, encryptPackets, newPacket, withoutSigKeyId } from '@/lib/moodian/crypto';

const dir = 'tests/fixtures/moodian/';
const gold = JSON.parse(readFileSync(dir + 'golden.json', 'utf8'));
const clientKey = readFileSync(dir + 'test-client-private.pem', 'utf8');
const dto = (inv: { header: Record<string, unknown>; body: Record<string, unknown>[]; payments: unknown[] }) => fullInvoice({ taxid: '', header: inv.header, body: inv.body, payments: inv.payments } as never);

describe('moodian crypto vs the official Java SDK (golden vectors)', () => {
  gold.cases.forEach((c: Record<string, unknown>, i: number) => {
    it(`case ${i}: data normalization + signature are byte-identical`, () => {
      const n = normalize(dto(c.invoice as never));
      expect(n).toBe(c.normData); expect(signText(clientKey, n!)).toBe(c.sigData);
    });
    it(`case ${i}: request normalization (async list + headers) and sync packet match`, () => {
      const h = c.headers as Record<string, string>;
      const p1 = newPacket({ uid: '11111111-2222-3333-4444-555555555555', packetType: 'INVOICE.V01', fiscalId: 'A1B2C3', data: dto(c.invoice as never), dataSignature: c.sigData as string });
      const p2 = newPacket({ uid: '66666666-2222-3333-4444-555555555555', packetType: 'INVOICE.V01', fiscalId: 'A1B2C3', data: dto(c.invoice as never), dataSignature: 'sig2' });
      const nr = normalize([withoutSigKeyId(p1), withoutSigKeyId(p2)], h);
      expect(nr).toBe(c.normReq); expect(signText(clientKey, nr!)).toBe(c.sigReq);
      const ns = normalize(withoutSigKeyId(p1), h); expect(ns).toBe(c.normSync); expect(signText(clientKey, ns!)).toBe(c.sigSync);
    });
  });
  it('decrypts the real SDK ciphertext and reproduces the invoice JSON; our own encryption round-trips the same way', () => {
    const org = createPrivateKey(readFileSync(dir + 'test-org-private.pem', 'utf8'));
    const open = (pk: { symmetricKey: string; iv: string; data: string }) => {
      const hex = privateDecrypt({ key: org, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(pk.symmetricKey, 'base64')).toString('utf8');
      const key = Buffer.from(hex, 'hex'); const raw = Buffer.from(pk.data, 'base64');
      const d = createDecipheriv('aes-256-gcm', key, Buffer.from(pk.iv, 'hex'), { authTagLength: 16 }); d.setAuthTag(raw.subarray(raw.length - 16));
      return { key, plain: Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]) };
    };
    const orgPub = readFileSync(dir + 'test-org-public.b64', 'utf8').trim();
    const sdk = open(gold.encrypted); const json = JSON.parse(xorTrim(sdk.plain, sdk.key).toString('utf8'));
    expect(json.header.taxid).toBe(gold.encryptedInvoice.header.taxid); expect(json.body[0].sstt).toBe(gold.encryptedInvoice.body[0].sstt);
    const mine = newPacket({ uid: 'u9', packetType: 'INVOICE.V01', data: { a: 1, text: 'سلام #x — متن بلندتر از سی‌ودو بایت برای آزمون' } });
    encryptPackets([mine], orgPub, 'ORGKEY1');
    const back = open(mine as never); expect(JSON.parse(xorTrim(back.plain, back.key).toString('utf8'))).toEqual({ a: 1, text: 'سلام #x — متن بلندتر از سی‌ودو بایت برای آزمون' });
    expect(mine.iv).toHaveLength(32); expect(mine.encryptionKeyId).toBe('ORGKEY1');
  });
  it('normalize escapes # and uses # for null/empty; sorts E10 before E2 like Java', () => {
    expect(normalize({ a: 'x#y', b: null, c: '' }, null)).toBe('x##y####');
    const arr = Array.from({ length: 12 }, (_, i) => ({ v: String(i) })); const n = normalize(arr, null)!.split('#');
    expect(n.slice(0, 4)).toEqual(['0', '1', '10', '11']);
  });
});

import { pickKey as pickKeyT, xorTrim as xorTrimT } from '../src/lib/moodian/crypto';
describe('key choice never loses the last byte', () => {
  it('rejects a key whose xor would end in a zero byte', () => {
    const text = Buffer.from('{"a":"' + 'x'.repeat(60) + '"}', 'utf8');
    const bad = Buffer.alloc(32, 1); bad[(text.length - 1) % 32] = text[text.length - 1]; // xor آخر = ۰
    const good = Buffer.alloc(32, 2);
    expect(xorTrimT(text, bad).length).toBeLessThan(text.length); // ایراد SDK که باید از آن پرهیز شود
    const seq = [bad, good]; const k = pickKeyT([text], () => seq.shift()!);
    expect(k.equals(good)).toBe(true);
    expect(xorTrimT(text, k).length).toBe(text.length);
  });
});
