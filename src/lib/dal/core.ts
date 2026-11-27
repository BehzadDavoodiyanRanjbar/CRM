import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db';
import { schema } from '@/db';
import { canWith, type Action, type Membership, type Role, type UserPerms } from '../permissions';
import { todayJalali } from '../jalali';

export class DalError extends Error {
  constructor(public code: 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'UNAUTHENTICATED', message: string) { super(message); }
}

/** Everything a data-layer call knows about the caller. tenantId comes from the signed session — never from user input. */
export interface Ctx {
  db: Db;
  userId: string;
  role: Role;
  tenantId: string | null;
  /** only for CLIENT users */
  customerId?: string | null;
  /** دسترسی اختصاصی کارمند (روی نقش اعمال می‌شود) */
  perms?: UserPerms | null;
  /** test hook: fixed Jalali "today" */
  today?: string;
}

export const forbidden = (m = 'دسترسی مجاز نیست') => new DalError('FORBIDDEN', m);
export const notFound = (m = 'مورد پیدا نشد') => new DalError('NOT_FOUND', m);
export const invalid = (m: string) => new DalError('INVALID', m);

export const canDo = (ctx: { role: Role; perms?: UserPerms | null }, action: Action) => canWith(ctx.role, ctx.perms, action);
export function need(ctx: Ctx, action: Action) {
  if (!canDo(ctx, action)) throw forbidden();
}

/** The caller's tenant; platform admins have none and cannot use tenant data. */
export function tenantOf(ctx: Ctx): string {
  if (!ctx.tenantId || ctx.role === 'CLIENT') throw forbidden('این بخش مخصوص کاربران موسسه است');
  return ctx.tenantId;
}

/** map با تابع async: همه‌ی عنصرها موازی اجرا و نتیجه‌ها به ترتیب برگردانده می‌شود. */
/** map ناهمگام با سقف هم‌زمانی (۸) تا هزاران درخواست ناگهانی استخر اتصال پایگاه‌داده را پر نکند؛ ترتیب نتیجه حفظ می‌شود. */
export async function pmap<T, U>(a: readonly T[], f: (x: T, i: number) => Promise<U>, limit = 8): Promise<U[]> {
  const out = new Array<U>(a.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, a.length) }, async () => { while (next < a.length) { const i = next++; out[i] = await f(a[i], i); } }));
  return out;
}

export const todayOf = (ctx: Ctx) => ctx.today ?? todayJalali();

export function one<T>(rows: T[], msg?: string): T {
  if (!rows.length) throw notFound(msg);
  return rows[0];
}

export async function memberships(ctx: Ctx): Promise<Membership[]> {
  const t = tenantOf(ctx);
  return await ctx.db.select({ teamId: schema.teamMembers.teamId, userId: schema.teamMembers.userId, isSupervisor: schema.teamMembers.isSupervisor })
      .from(schema.teamMembers).where(eq(schema.teamMembers.tenantId, t));
}

export const andT = (ctx: Ctx, tenantCol: Parameters<typeof eq>[0], ...rest: Parameters<typeof and>) => and(eq(tenantCol, tenantOf(ctx)), ...rest);

export function str(v: unknown, label: string, max = 500, required = true): string | null {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
    if (required) throw invalid(`${label} لازم است`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) throw invalid(`${label} بیش از حد طولانی است`);
  return s;
}

// ---- حافظه‌ی کوتاه‌مدت برای گزارش‌های سنگین: درخواست‌های هم‌زمان یکسان یک‌بار محاسبه می‌شوند و نتیجه چند ثانیه می‌ماند.
const cacheStore = new Map<string, { at: number; v: Promise<unknown> }>();
export function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const ttl = process.env.VITEST ? 0 : Number(process.env.REPORT_CACHE_SECONDS ?? 15) * 1000;
  if (!(ttl > 0)) return fn();
  const now = Date.now(); const hit = cacheStore.get(key);
  if (hit && now - hit.at < ttl) return hit.v as Promise<T>;
  if (cacheStore.size > 500) for (const [k, e] of cacheStore) if (now - e.at >= ttl) cacheStore.delete(k);
  const v = fn(); cacheStore.set(key, { at: now, v });
  v.catch(() => { if (cacheStore.get(key)?.v === v) cacheStore.delete(key); });
  return v;
}
