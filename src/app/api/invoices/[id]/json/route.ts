import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { getInvoice } from '@/lib/dal/invoices';

export const runtime = 'nodejs';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  try {
    const g = await getInvoice(ctx, (await params).id);
    if (!g.json) return new NextResponse('JSON ساخته نشد (شناسه حافظه مالیاتی یا خطای فاکتور)', { status: 422 });
    return new NextResponse(JSON.stringify(g.json, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="invoice-${g.invoice.serialNo}.json"` } });
  } catch (e) { return new NextResponse(e instanceof DalError ? e.message : 'خطا', { status: e instanceof DalError ? 403 : 500 }); }
}
