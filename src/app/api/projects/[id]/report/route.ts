import { NextResponse } from 'next/server';
import { getCtx } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { projectReportData } from '@/lib/dal/project-report';
import { buildReportDocx } from '@/lib/report/docx';

export const runtime = 'nodejs';
/** دانلود گزارش رسیدگی Word: ?type=client (نسخه‌ی مشتری) یا ?type=internal (نسخه‌ی داخلی) */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const variant = new URL(req.url).searchParams.get('type') === 'internal' ? 'INTERNAL' : 'CLIENT';
  try {
    const d = await projectReportData(ctx, (await params).id, variant);
    const buf = await buildReportDocx(d);
    const name = `گزارش رسیدگی ${variant === 'INTERNAL' ? '(داخلی) ' : ''}- ${d.customerName} - ${d.year}.docx`.replace(/[\\/:*?"<>|]/g, ' ');
    return new NextResponse(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="report-${variant.toLowerCase()}.docx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : e.code === 'NOT_FOUND' ? 404 : 400 });
    throw e;
  }
}
