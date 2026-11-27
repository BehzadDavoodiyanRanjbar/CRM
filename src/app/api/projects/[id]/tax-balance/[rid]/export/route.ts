import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { taxBalanceResult } from '@/lib/dal/tax-balance';
import { buildTaxWorkbook } from '@/lib/tax/export';

export const runtime = 'nodejs';
/** گزارش اکسل تراز مالیاتی (با فرمول‌های زنده) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const { id, rid } = await params;
  try {
    const d = await taxBalanceResult(ctx, id, rid);
    const buf = await buildTaxWorkbook({ title: d.title, customer: d.customer, projectName: d.projectName, year: d.year }, d.result);
    const name = `${d.title} - ${d.customer}.xlsx`.replace(/[\\/:*?"<>|]/g, ' ');
    return new NextResponse(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="tax-balance.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store',
    } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : e.code === 'NOT_FOUND' ? 404 : 400 });
    throw e;
  }
}
