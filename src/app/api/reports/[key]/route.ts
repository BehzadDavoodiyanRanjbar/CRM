import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getCtx } from '@/lib/session';
import { buildReport, REPORTS, reportHeader } from '@/lib/dal/reports';
import { DalError } from '@/lib/dal/core';

export const runtime = 'nodejs';
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const sp = new URL(req.url).searchParams;
  try {
    const key = (await params).key;
    const r = await buildReport(ctx, key, { year: Number(sp.get('year')) || null, teamId: sp.get('teamId') || null, customerId: sp.get('customerId') || null });
    const hd = await reportHeader(ctx, r.filters);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(r.title.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }] });
    ws.addRow([r.title]); ws.getRow(1).font = { bold: true, size: 13 };
    ws.addRow([`${hd.firm} — تاریخ تهیه: ${r.today} — تهیه‌کننده: ${hd.preparedBy}`]);
    ws.addRow([`${r.description} — دامنه: ${hd.filterText}`]);
    const head = ws.addRow(r.columns.map((c) => c.label));
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
    head.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    const cell = (c: (typeof r.columns)[number], v: unknown) => (v === null || v === undefined ? '' : c.kind === 'pct' && typeof v === 'number' ? Math.round(v * 1000) / 10 : v);
    for (const row of r.rows) ws.addRow(r.columns.map((c) => cell(c, row[c.key])));
    if (r.totals && r.rows.length) { const t = ws.addRow(r.columns.map((c) => cell(c, r.totals![c.key]))); t.font = { bold: true }; }
    r.columns.forEach((c, i) => { ws.getColumn(i + 1).width = c.kind === 'text' ? 28 : 14; if (c.kind === 'pct') ws.getColumn(i + 1).numFmt = '0.0"٪"'; });
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const name = REPORTS.find((x) => x.key === key)?.key ?? 'report';
    return new NextResponse(new Uint8Array(buf), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="report-${name}.xlsx"` } });
  } catch (e) {
    if (e instanceof DalError) return new NextResponse(e.message, { status: e.code === 'FORBIDDEN' ? 403 : 404 });
    throw e;
  }
}
