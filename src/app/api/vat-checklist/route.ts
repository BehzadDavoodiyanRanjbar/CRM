import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { buildVatChecklistWorkbook } from '@/lib/vat-checklist';

export const runtime = 'nodejs';
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const buf = await buildVatChecklistWorkbook();
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="vat-quarterly-checklist.xlsx"; filename*=UTF-8''${encodeURIComponent('چک-لیست-اظهارنامه-ارزش-افزوده-فصلی.xlsx')}`, 'Cache-Control': 'no-store',
  } });
}
