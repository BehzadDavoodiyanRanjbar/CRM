'use client';
import Link from 'next/link';
import { useState } from 'react';
import { cancelInvoiceAction, deleteInvoiceAction } from '../invoice-actions';
import { inquireInvoiceAction } from '../moodian-actions';

export interface InvRow {
  id: string; serial: string; date: string; customerId: string; customer: string; pattern: string; subject: string;
  pre: number; tax: number; total: number; sign: 1 | -1; counted: boolean;
  status: string; statusLabel: string; taxNo: string | null; sendError: string | null;
  receivable: boolean; paid: number; remaining: number; settle: string;
  canEdit: boolean; canDelete: boolean; canInquire: boolean; hasJson: boolean; canCorrect: boolean; canReturn: boolean; canCancel: boolean;
}
export interface InvTotals { label: string; pre: string; tax: string; total: string }

const CHIP: Record<string, string> = { DRAFT: 'bg-slate-100 text-slate-700', READY: 'bg-amber-50 text-amber-700 border border-amber-200', SENT: 'bg-blue-50 text-blue-700 border border-blue-200', CONFIRMED: 'bg-green-50 text-green-700 border border-green-300', REJECTED: 'bg-red-50 text-red-700 border border-red-200' };
const fd = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const num = (n: number) => fd(Math.abs(n).toLocaleString('en-US'));
const signed = (n: number) => (n < 0 ? '−' : '') + num(n);

export function InvoicesTable({ rows, totals, here }: { rows: InvRow[]; totals: InvTotals; here: string }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest('a,button,form,input,summary')) return;
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };
  const picked = rows.filter((r) => sel.has(r.id) && r.counted);
  const sum = (k: 'pre' | 'tax' | 'total') => picked.reduce((n, r) => n + r.sign * r[k], 0);
  const skippedPicked = rows.filter((r) => sel.has(r.id) && !r.counted).length;
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr>{['سریال', 'تاریخ', 'مشتری', 'الگو', 'موضوع', 'پیش از مالیات', 'مالیات', 'مجموع', 'وضعیت', 'شماره مالیاتی', ''].map((h, i) => <th key={i} className="th">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} onClick={(e) => toggle(e, r.id)} className={`inv-row ${sel.has(r.id) ? 'sel' : ''} ${r.counted ? '' : 'dim'}`}>
            <td className="td"><Link className="text-brand hover:underline" href={`/invoices/${r.id}`}>{r.serial}</Link></td>
            <td className="td whitespace-nowrap">{r.date}</td>
            <td className="td whitespace-nowrap"><Link className="hover:underline" href={`/customers/${r.customerId}`}>{r.customer}</Link></td>
            <td className="td whitespace-nowrap">{r.pattern}</td>
            <td className="td whitespace-nowrap">{r.subject}</td>
            <td className="td whitespace-nowrap">{signed(r.sign * r.pre)}</td>
            <td className="td whitespace-nowrap">{signed(r.sign * r.tax)}</td>
            <td className="td whitespace-nowrap font-medium">{signed(r.sign * r.total)}</td>
            <td className="td"><span className={`inv-chip ${CHIP[r.status] ?? ''}`} title={r.sendError ?? undefined}>{r.statusLabel}</span></td>
            <td className="td font-mono text-xs" dir="ltr">{r.taxNo ?? '—'}</td>
            <td className="td"><div className="flex flex-nowrap items-center gap-1 justify-end">
              {r.canDelete && <form action={deleteInvoiceAction} onSubmit={(e) => { if (!window.confirm('این فاکتور حذف شود؟')) e.preventDefault(); }}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={here} /><button className="rb red">حذف</button></form>}
              {r.canEdit ? <Link href={`/invoices/${r.id}`} className="rb">اصلاح</Link> : <span className="rb off" title="فاکتور ارسال‌شده قابل ویرایش نیست">اصلاح</span>}
              {r.receivable && <Link href={`/customers/${r.customerId}/ledger`} className="inv-chip bg-green-50 text-green-700 border border-green-300" title="صورت‌حساب مشتری و ثبت دریافت">دریافت {num(r.paid)} | {r.remaining > 0 ? `مانده ${num(r.remaining)}` : '۰ مانده'}</Link>}
              <Link href={`/invoices/${r.id}/print`} target="_blank" className="rb">چاپ</Link>
              {r.hasJson ? <a href={`/api/invoices/${r.id}/json`} className="rb">JSON</a> : <span className="rb off" title="JSON ساخته نشده">JSON</span>}
              {r.canInquire ? <form action={inquireInvoiceAction}><input type="hidden" name="id" value={r.id} /><button className="rb">وضعیت</button></form> : <span className="rb off">وضعیت</span>}
              {r.canCorrect ? <Link href={`/invoices/new?ref=${r.id}&ins=2`} className="rb" title="صدور فاکتور اصلاحی روی این فاکتور">اصلاحی</Link> : <span className="rb off" title="برای این فاکتور مجاز نیست">اصلاحی</span>}
              {r.canReturn ? <Link href={`/invoices/new?ref=${r.id}&ins=4`} className="rb" title="صدور فاکتور برگشت از فروش (کامل یا بخشی)">برگشت</Link> : <span className="rb off" title="برای این فاکتور مجاز نیست">برگشت</span>}
              {r.canCancel ? <form action={cancelInvoiceAction} onSubmit={(e) => { if (!window.confirm(`فاکتور ${r.serial} ابطال شود؟ یک فاکتور «ابطالی» ساخته می‌شود که باید به سامانه مؤدیان ارسال شود.`)) e.preventDefault(); }}><input type="hidden" name="id" value={r.id} /><button className="rb red" title="صدور فاکتور ابطالی">ابطال</button></form> : <span className="rb off" title="برای این فاکتور مجاز نیست">ابطال</span>}
            </div></td>
          </tr>))}
        {!rows.length && <tr><td className="td text-slate-500" colSpan={11}>فاکتوری با این فیلترها پیدا نشد.</td></tr>}
        {sel.size > 0 && <tr className="bg-blue-50 font-medium"><td className="td" colSpan={5}>جمع انتخاب‌شده ({fd(sel.size)} فاکتور{skippedPicked ? ` — ${fd(skippedPicked)} مورد ابطال/کنارگذاشته/ردشده در جمع نیامده` : ''}) <button className="rb mr-2" onClick={() => setSel(new Set())}>لغو انتخاب</button></td><td className="td whitespace-nowrap">{signed(sum('pre'))}</td><td className="td whitespace-nowrap">{signed(sum('tax'))}</td><td className="td whitespace-nowrap">{signed(sum('total'))}</td><td className="td" colSpan={3} /></tr>}
        <tr className="font-semibold bg-slate-50"><td className="td" colSpan={5}>{totals.label}</td><td className="td whitespace-nowrap">{totals.pre}</td><td className="td whitespace-nowrap">{totals.tax}</td><td className="td whitespace-nowrap">{totals.total}</td><td className="td" colSpan={3} /></tr>
      </tbody></table></div>);
}
