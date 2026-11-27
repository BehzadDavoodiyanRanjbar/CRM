import { redirect } from 'next/navigation';
import { pageCtx } from './page';

/** Customer-only page setup; any firm user is sent to the normal home. */
export async function portalCtx() {
  const p = await pageCtx();
  if (p.ctx.role !== 'CLIENT') redirect('/');
  return p;
}
