import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { getCtx } from '@/lib/session';
import { DalError, need, tenantOf } from '@/lib/dal/core';
import { filePath } from '@/lib/files';

export const runtime = 'nodejs';
/** Employee guide files of firm-written checklists: any user of the same firm may download (the path is tenant-scoped). */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  try {
    need(ctx, 'project.read');
    const stored = (await params).file;
    if (!/^[A-Za-z0-9-]+(\.[a-z0-9]{1,8})?$/.test(stored)) return new NextResponse('not found', { status: 404 });
    const p = filePath(tenantOf(ctx), 'guides', stored);
    const n = (new URL(req.url).searchParams.get('n') ?? stored).replace(/[\r\n"]/g, '').slice(0, 200);
    return new NextResponse(new Uint8Array(readFileSync(p)), { headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n)}` } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : 404 });
    throw e;
  }
}
