import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { exportProject } from '@/lib/dal/execution';
import { DalError } from '@/lib/dal/core';

export const runtime = 'nodejs';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  try {
    const buf = await exportProject(ctx, (await params).id);
    return new NextResponse(new Uint8Array(buf), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="checklist.xlsx"' } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : 404 });
    throw e;
  }
}
