import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { buildTaxChecklistWorkbook } from '@/lib/tax-checklist';

export const runtime = 'nodejs';
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const buf = await buildTaxChecklistWorkbook();
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="tax-annual-checklist.xlsx"; filename*=UTF-8''${encodeURIComponent('چک-لیست-اظهارنامه-عملکرد-شرکت-ها.xlsx')}`, 'Cache-Control': 'no-store',
  } });
}
