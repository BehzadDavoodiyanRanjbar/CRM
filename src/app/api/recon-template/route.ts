import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { buildReconTemplate } from '@/lib/recon/export';

export const runtime = 'nodejs';
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const buf = await buildReconTemplate();
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="invoice-report-template.xlsx"; filename*=UTF-8''${encodeURIComponent('قالب-استاندارد-گزارش-صورتحساب.xlsx')}`, 'Cache-Control': 'no-store',
  } });
}
