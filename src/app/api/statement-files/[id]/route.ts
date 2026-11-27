import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { getCtx } from '@/lib/session';
import { getStatementFile } from '@/lib/dal/fin-statements';
import { DalError } from '@/lib/dal/core';

export const runtime = 'nodejs';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  try {
    const f = await getStatementFile(ctx, (await params).id);
    return new NextResponse(new Uint8Array(readFileSync(f.path)), { headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : 404 });
    throw e;
  }
}
