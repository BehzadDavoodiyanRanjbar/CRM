import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { DalError } from '@/lib/dal/core';
import { signatureFile } from '@/lib/dal/signature';

export const runtime = 'nodejs';
/** دانلود دقیقِ سندی که امضاکننده می‌بیند (با خود توکن؛ بدون ورود) */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const f = await signatureFile(getDb(), (await params).token);
    const ext = f.name.toLowerCase().endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream';
    return new NextResponse(new Uint8Array(fs.readFileSync(f.path)), { headers: { 'Content-Type': ext, 'Content-Disposition': `attachment; filename="document${f.name.slice(f.name.lastIndexOf('.'))}"; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  } catch (e) { if (e instanceof DalError) return new NextResponse('not found', { status: 404 }); throw e; }
}
