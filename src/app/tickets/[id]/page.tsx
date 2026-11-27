import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { TicketTag, Pill } from '@/components/blocks';
import { Flash, faDate } from '@/components/ui';
import { getTicket, TICKET_STATUS_LABELS, TICKET_STATUSES } from '@/lib/dal/support';
import { setTicketStatusAction, staffReplyAction } from '../../portal-actions';

export default guarded(async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const v = await getTicket(ctx, id);
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">{v.ticket.subject}</h1><div className="text-sm text-slate-600">مشتری: <Link className="text-brand hover:underline" href={`/customers/${v.ticket.customerId}`}>{v.customerName}</Link> — وضعیت: <TicketTag status={v.ticket.status} label={TICKET_STATUS_LABELS[v.ticket.status]} /></div></div>
      <div className="flex gap-2">{TICKET_STATUSES.filter((s) => s !== v.ticket.status).map((s) => <form key={s} action={setTicketStatusAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={s} /><button className="btn-ghost">{s === 'CLOSED' ? 'بستن تیکت' : `تغییر به «${TICKET_STATUS_LABELS[s]}»`}</button></form>)}</div></div><Flash sp={sp} />
    <div className="space-y-3 mb-6">{v.messages.map((m) => <div key={m.id} className={`card ${m.internal ? 'border-amber-300 bg-amber-50' : m.kind === 'STAFF' ? 'bg-blue-50/40' : ''}`}><div className="text-xs text-slate-500 mb-1">{m.by ?? '—'} <Pill color={m.kind === 'STAFF' ? 'blue' : undefined}>{m.kind === 'STAFF' ? 'موسسه' : 'مشتری'}</Pill>{m.internal ? <Pill color="gold">یادداشت داخلی — برای مشتری نمایش داده نمی‌شود</Pill> : null} — {faDate(m.createdAt)}</div><p className="whitespace-pre-line text-sm">{m.body}</p></div>)}</div>
    {v.files.length > 0 && <div className="card mb-6"><h2 className="font-semibold mb-2">فایل‌ها</h2><ul className="text-sm">{v.files.map((f) => <li key={f.id}>📎 <a className="text-brand hover:underline" href={`/api/client-files/${f.id}`}>{f.name}</a></li>)}</ul></div>}
    <form action={staffReplyAction} className="card grid gap-3"><input type="hidden" name="id" value={id} /><div><label className="lbl">پاسخ</label><textarea name="body" className="inp" rows={3} maxLength={5000} /></div>
      <div><label className="lbl">پیوست (اختیاری)</label><input type="file" name="file" className="inp" /></div>
      <label className="text-sm flex items-center gap-2"><input type="checkbox" name="internal" value="1" /> یادداشت داخلی (مشتری نمی‌بیند)</label><div><button className="btn">ثبت</button></div></form></>);
});
