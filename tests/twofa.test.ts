import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, PW, type World } from './helpers/world';
import { loginCheck, listUsers } from '@/lib/dal/admin';
import * as tf from '@/lib/dal/twofa';
import { decryptSecret } from '@/lib/mail';
import { totpCode } from '@/lib/totp';
import { schema } from '@/db';
import { eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48);

let w: World;
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
const secretOf = async (userId: string) => decryptSecret((await w.db.select().from(schema.users).where(eq(schema.users.id, userId)))[0].totpSecretEnc!);
beforeAll(async () => { w = await makeWorld(); }, 180000);

describe('two-factor login', () => {
  it('without 2FA login works as before', async () => {
    expect('user' in (await loginCheck(w.db, 'alpha_staff', PW))).toBe(true);
  });
  it('setup needs confirmation with a valid code before it takes effect', async () => {
    const { a } = w;
    const st = await tf.twofaStart(a.staff, 'CRM');
    expect(st.uri).toContain('otpauth://totp/');
    expect((await tf.twofaStatus(a.staff)).enabled).toBe(false);
    expect('user' in (await loginCheck(w.db, 'alpha_staff', PW))).toBe(true); // not yet active
    expect(await err(() => tf.twofaConfirm(a.staff, '000000'))).toBe('INVALID');
    const t0 = Date.now();
    await tf.twofaConfirm(a.staff, totpCode(st.secret, t0));
    expect((await tf.twofaStatus(a.staff)).enabled).toBe(true);
  });
  it('after activation the password alone is not enough', async () => {
    const s = await secretOf(w.a.staff.userId);
    expect(await loginCheck(w.db, 'alpha_staff', PW)).toEqual({ error: 'TOTP_REQUIRED' });
    expect(await loginCheck(w.db, 'alpha_staff', PW, Date.now(), '123456')).toEqual({ error: 'TOTP_BAD' });
    expect(await loginCheck(w.db, 'alpha_staff', 'wrong', Date.now(), totpCode(s))).toEqual({ error: 'BAD' });
    const later = Date.now() + 5 * 60_000;
    const ok = await loginCheck(w.db, 'alpha_staff', PW, later, totpCode(s, later));
    expect('user' in ok).toBe(true);
    expect(await loginCheck(w.db, 'alpha_staff', PW, later, totpCode(s, later))).toEqual({ error: 'TOTP_BAD' }); // replay
  });
  it('the secret is stored encrypted', async () => {
    const row = (await w.db.select().from(schema.users).where(eq(schema.users.id, w.a.staff.userId)))[0];
    expect(row.totpSecretEnc).not.toContain(await secretOf(w.a.staff.userId));
  });
  it('manager can reset, other staff and other firm cannot', async () => {
    const { a, b } = w;
    expect(await err(() => tf.twofaReset(a.staff2, a.staff.userId))).toBe('FORBIDDEN');
    expect(await err(() => tf.twofaReset(b.manager, a.staff.userId))).toBe('NOT_FOUND');
    expect((await listUsers(a.manager)).find((u) => u.id === a.staff.userId)!.totpEnabled).toBe(true);
    await tf.twofaReset(a.manager, a.staff.userId);
    expect((await tf.twofaStatus(a.staff)).enabled).toBe(false);
    expect('user' in (await loginCheck(w.db, 'alpha_staff', PW, Date.now() + 9 * 60_000))).toBe(true);
  });
  it('disable needs password and code', async () => {
    const { a } = w;
    const st = await tf.twofaStart(a.staff2, 'CRM'); await tf.twofaConfirm(a.staff2, totpCode(st.secret, Date.now()));
    const cmp = (h: string, p: string) => bcrypt.compareSync(p, h);
    expect(await err(() => tf.twofaDisable(a.staff2, 'bad', '000000', cmp))).toBe('INVALID');
    await tf.twofaDisable(a.staff2, PW, totpCode(st.secret), cmp);
    expect((await tf.twofaStatus(a.staff2)).enabled).toBe(false);
  });
});
