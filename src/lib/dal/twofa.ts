import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { decryptSecret, encryptSecret } from '../mail';
import { newTotpSecret, otpauthUri, verifyTotp } from '../totp';
import { type Ctx, invalid, need, notFound, tenantOf } from './core';

const { users } = schema;

async function me(ctx: Ctx) {
  const u = (await ctx.db.select().from(users).where(eq(users.id, ctx.userId)))[0];
  if (!u) throw notFound('کاربر پیدا نشد');
  return u;
}

export async function twofaStatus(ctx: Ctx) {
  const u = await me(ctx);
  return { enabled: !!u.totpEnabled, pending: !u.totpEnabled && !!u.totpSecretEnc };
}

/** Step 1: create (or replace an unconfirmed) secret. Returns the otpauth URI for the QR code and the text secret. */
export async function twofaStart(ctx: Ctx, issuer: string) {
  const u = await me(ctx);
  if (u.totpEnabled) throw invalid('ورود دومرحله‌ای از قبل فعال است');
  const secret = newTotpSecret();
  await ctx.db.update(users).set({ totpSecretEnc: encryptSecret(secret) }).where(eq(users.id, u.id));
  return { secret, uri: otpauthUri(secret, u.username, issuer) };
}

/** Re-show the pending (not yet confirmed) secret so the page can be reloaded. */
export async function twofaPending(ctx: Ctx, issuer: string) {
  const u = await me(ctx);
  if (u.totpEnabled || !u.totpSecretEnc) return null;
  const secret = decryptSecret(u.totpSecretEnc);
  return { secret, uri: otpauthUri(secret, u.username, issuer) };
}

/** Step 2: the user types the code shown by the authenticator app; only then it becomes active. */
export async function twofaConfirm(ctx: Ctx, code: string) {
  const u = await me(ctx);
  if (u.totpEnabled) throw invalid('ورود دومرحله‌ای از قبل فعال است');
  if (!u.totpSecretEnc) throw invalid('ابتدا «شروع فعال‌سازی» را بزنید');
  if (!verifyTotp(decryptSecret(u.totpSecretEnc), code, 'confirm:' + u.id)) throw invalid('کد درست نیست. کد فعلی برنامه را وارد کنید');
  await ctx.db.update(users).set({ totpEnabled: true }).where(eq(users.id, u.id));
}

/** Turning it off needs the password and a valid code. */
export async function twofaDisable(ctx: Ctx, password: string, code: string, checkPassword: (hash: string, p: string) => boolean) {
  const u = await me(ctx);
  if (!u.totpEnabled || !u.totpSecretEnc) throw invalid('ورود دومرحله‌ای فعال نیست');
  if (!checkPassword(u.passwordHash, password)) throw invalid('گذرواژه درست نیست');
  if (!verifyTotp(decryptSecret(u.totpSecretEnc), code, 'disable:' + u.id)) throw invalid('کد درست نیست');
  await ctx.db.update(users).set({ totpEnabled: false, totpSecretEnc: null }).where(eq(users.id, u.id));
}

/** Manager recovery for a colleague who lost the phone. */
export async function twofaReset(ctx: Ctx, userId: string) {
  need(ctx, 'user.manage');
  const r = await ctx.db.update(users).set({ totpEnabled: false, totpSecretEnc: null }).where(and(eq(users.id, userId), eq(users.tenantId, tenantOf(ctx)))).output();
  if (!r.length) throw notFound('کاربر پیدا نشد');
}
