import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { requireCtx } from '@/lib/session';
import { Shell } from './ui';
import { unreadCount } from '@/lib/dal/notifications';
import { trialDaysLeft } from '@/lib/dal/admin';

/** Common page setup: authenticated ctx + shell data. */
export async function pageCtx() {
  const ctx = await requireCtx();
  const u = (await ctx.db.select().from(schema.users).where(eq(schema.users.id, ctx.userId)))[0];
  const unread = await unreadCount(ctx);
  const trialDays = await trialDaysLeft(ctx.db, ctx.tenantId);
  return { ctx, name: u?.fullName ?? '', wrap: (n: React.ReactNode) => <Shell ctx={ctx} name={u?.fullName ?? ''} unread={unread} trialDays={trialDays}>{n}</Shell> };
}

import { notFound, redirect } from 'next/navigation';
import { DalError } from '@/lib/dal/core';

/** Wraps a page so data-layer errors become a 404 / the «no access» page instead of a server error. */
export function guarded<A extends unknown[]>(page: (...a: A) => Promise<React.ReactNode>) {
  return async (...a: A) => {
    try { return await page(...a); } catch (e) {
      if (e instanceof DalError) { if (e.code === 'NOT_FOUND') notFound(); redirect('/forbidden'); }
      throw e;
    }
  };
}
