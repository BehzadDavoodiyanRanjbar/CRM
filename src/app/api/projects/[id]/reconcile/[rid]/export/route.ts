import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { reconRunResult } from '@/lib/dal/recon';
import { buildReconWorkbook } from '@/lib/recon/export';

export const runtime = 'nodejs';
/** گزارش اکسل مغایرت‌گیری یک اجرا */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const { id, rid } = await params;
  try {
    const d = await reconRunResult(ctx, id, rid);
    const buf = await buildReconWorkbook({ title: d.title, customer: d.customer, files: d.files }, d.result);
    const name = `${d.title} - ${d.customer}.xlsx`.replace(/[\\/:*?"<>|]/g, ' ');
    return new NextResponse(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="reconciliation.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store',
    } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : e.code === 'NOT_FOUND' ? 404 : 400 });
    throw e;
  }
}
