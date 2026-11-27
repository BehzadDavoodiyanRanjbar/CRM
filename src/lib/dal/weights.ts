import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { DEFAULT_WEIGHTS } from '../rules/constants';
import { weightsValid } from '../rules/progress';
import { type Ctx, invalid, need, tenantOf } from './core';

export async function getWeights(ctx: Ctx): Promise<Record<string, number>> {
  return await weightsOfTenant(ctx.db, tenantOf(ctx));
}

export async function weightsOfTenant(db: Ctx['db'], t: string): Promise<Record<string, number>> {
  const row = (await db.select({ w: schema.tenants.weightsJson }).from(schema.tenants).where(eq(schema.tenants.id, t)))[0];
  try {
    const w = JSON.parse(row?.w ?? '{}') as Record<string, number>;
    return Object.keys(w).length ? w : { ...DEFAULT_WEIGHTS };
  } catch { return { ...DEFAULT_WEIGHTS }; }
}

/** Weights must be non-negative numbers summing to 1 (file 1 check). */
export async function setWeights(ctx: Ctx, weights: Record<string, number>) {
  need(ctx, 'team.manage');
  const t = tenantOf(ctx);
  for (const [k, v] of Object.entries(weights)) if (!k.trim() || typeof v !== 'number' || !(v >= 0)) throw invalid('وزن‌ها نامعتبرند');
  if (!weightsValid(weights)) throw invalid('مجموع وزن‌ها باید دقیقاً ۱۰۰٪ باشد');
  await ctx.db.update(schema.tenants).set({ weightsJson: JSON.stringify(weights) }).where(eq(schema.tenants.id, t));
}

