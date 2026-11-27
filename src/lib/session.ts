import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { DalError, type Ctx } from './dal/core';
import { parsePerms } from './permissions';
import { trialExpired } from './dal/admin';

export const COOKIE = 'crm_session';
const MAX_AGE = 60 * 60 * 12;
const key = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET تنظیم نشده است (npm run setup)');
  return new TextEncoder().encode(s);
};

export async function createSession(userId: string) {
  const token = await new SignJWT({ uid: userId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: (process.env.APP_BASE_URL ?? '').startsWith('https://'), path: '/', maxAge: MAX_AGE });
}
export async function destroySession() { (await cookies()).delete(COOKIE); }

/** The request's Ctx, rebuilt from the DB on every call (role/tenant/active are never trusted from the cookie). */
export async function getCtx(): Promise<Ctx | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const db = getDb();
    const u = (await db.select().from(schema.users).where(eq(schema.users.id, String(payload.uid))))[0];
    if (!u || !u.active) return null;
    if (u.tenantId) {
      const t = (await db.select().from(schema.tenants).where(eq(schema.tenants.id, u.tenantId)))[0];
      if (!t || !t.active || trialExpired(t)) return null;
    }
    return { db, userId: u.id, role: u.role as Ctx['role'], tenantId: u.tenantId, customerId: u.customerId, perms: parsePerms(u.permsJson) };
  } catch { return null; }
}

export async function requireCtx(): Promise<Ctx> {
  const c = await getCtx();
  if (!c) redirect('/login');
  return c;
}

/** Runs a data-layer call from a server action; DalError messages go back to the page as ?err=… */
export async function act<T>(back: string, fn: (ctx: Ctx) => T | Promise<T>, okMsg?: string): Promise<T> {
  const ctx = await requireCtx();
  let out: T;
  try { out = await fn(ctx); } catch (e) {
    if (e instanceof DalError) redirect(withParam(back, 'err', e.message));
    throw e;
  }
  if (okMsg) redirect(withParam(back, 'ok', okMsg));
  return out;
}
export function withParam(url: string, k: string, v: string) {
  const u = new URL(url, 'http://x'); u.searchParams.set(k, v); return u.pathname + u.search + u.hash;
}
