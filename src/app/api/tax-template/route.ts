import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { buildTaxTemplate } from '@/lib/tax/export';

export const runtime = 'nodejs';
/** قالب دستی تراز مالیاتی (اکسل با فرمول) */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const buf = await buildTaxTemplate();
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="tax-balance-template.xlsx"; filename*=UTF-8''${encodeURIComponent('قالب-دستی-تراز-مالیاتی.xlsx')}`, 'Cache-Control': 'no-store',
  } });
}
