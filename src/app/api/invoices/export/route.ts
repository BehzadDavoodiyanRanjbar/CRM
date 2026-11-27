import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getCtx } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { listInvoices, readyInvoicesJson } from '@/lib/dal/invoices';
import { filterInvoices, invoiceTotals, isCounted } from '@/lib/invoice/list-filter';
import { INVOICE_PATTERNS, INVOICE_SUBJECTS, SEND_STATUS } from '@/lib/invoice/types';

export const runtime = 'nodejs';
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse('unauthorized', { status: 401 });
  const sp = new URL(req.url).searchParams; const fmt = sp.get('fmt') ?? 'csv';
  try {
    if (fmt === 'json') {
      const list = await readyInvoicesJson(ctx);
      return new NextResponse(JSON.stringify(list.map((x) => x.json), null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="ready-invoices.json"' } });
    }
    const f = Object.fromEntries(['from', 'to', 'customer', 'inp', 'ins', 'status', 'serial'].map((k) => [k, sp.get(k) ?? '']));
    const rows = filterInvoices(await listInvoices(ctx), f).sort((a, b) => a.serialNo - b.serialNo);
    const head = ['سریال', 'تاریخ', 'مشتری', 'الگو', 'موضوع', 'پیش از مالیات', 'مالیات', 'مجموع', 'وضعیت', 'شماره مالیاتی', 'محاسبه در جمع'];
    const line = (x: (typeof rows)[number]) => { const sg = x.ins === 4 ? -1 : 1; return [x.serialNo, x.dateJalali, x.customer, INVOICE_PATTERNS[x.inp] ?? x.inp, INVOICE_SUBJECTS[x.ins as 1] ?? x.ins, sg * x.pre, sg * x.tax, sg * x.tbill, SEND_STATUS[x.status as 'DRAFT'] ?? x.status, x.taxNo ?? '', isCounted(x) ? 'بله' : 'خیر']; };
    const t = invoiceTotals(rows); const foot = ['جمع کل', '', `${t.count} صورتحساب`, '', '', t.pre, t.tax, t.total, '', '', ''];
    if (fmt === 'xlsx') {
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('فاکتورها', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
      const h = ws.addRow(head); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
      rows.forEach((x) => ws.addRow(line(x))); ws.addRow(foot).font = { bold: true };
      [10, 12, 30, 22, 14, 16, 14, 16, 14, 26, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; }); [6, 7, 8].forEach((c) => { ws.getColumn(c).numFmt = '#,##0'; });
      const buf = Buffer.from(await wb.xlsx.writeBuffer());
      return new NextResponse(new Uint8Array(buf), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="invoices.xlsx"' } });
    }
    const esc = (v: unknown) => { const s = String(v ?? ''); const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
    const csv = '﻿' + [head, ...rows.map(line), foot].map((r) => r.map(esc).join(',')).join('\r\n');
    return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="invoices.csv"' } });
  } catch (e) { return new NextResponse(e instanceof DalError ? e.message : 'خطا', { status: e instanceof DalError ? 403 : 500 }); }
}
