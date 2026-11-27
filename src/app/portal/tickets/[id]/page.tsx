import Link from 'next/link';
import { guarded } from '@/components/page';
import { portalCtx } from '@/components/portal';
import { TicketTag } from '@/components/blocks';
import { Flash, faDate } from '@/components/ui';
import { clientGetTicket, TICKET_STATUS_LABELS } from '@/lib/dal/support';
import { clientReplyAction } from '../../../portal-actions';

export default guarded(async function PortalTicket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await portalCtx();
  const v = await clientGetTicket(ctx, id);
  return wrap(<>
    <div className="flex items-center justify-between mb-4"><h1 className="text-xl font-bold">{v.ticket.subject} <TicketTag status={v.ticket.status} label={TICKET_STATUS_LABELS[v.ticket.status]} /></h1><Link href="/portal/tickets" className="btn-ghost">بازگشت</Link></div><Flash sp={sp} />
    <div className="space-y-3 mb-6">{v.messages.map((m) => <div key={m.id} className={`card ${m.kind === 'STAFF' ? 'border-brand/40 bg-blue-50/40' : ''}`}><div className="text-xs text-slate-500 mb-1">{m.kind === 'STAFF' ? 'موسسه' : 'شما'} — {faDate(m.createdAt)}</div><p className="whitespace-pre-line text-sm">{m.body}</p></div>)}</div>
    {v.files.length > 0 && <div className="card mb-6"><h2 className="font-semibold mb-2">فایل‌ها</h2><ul className="text-sm">{v.files.map((f) => <li key={f.id}>📎 <a className="text-brand hover:underline" href={`/api/client-files/${f.id}`}>{f.name}</a></li>)}</ul></div>}
    <form action={clientReplyAction} className="card grid gap-3"><input type="hidden" name="id" value={id} /><div><label className="lbl">پیام جدید</label><textarea name="body" className="inp" rows={3} maxLength={5000} /></div>
      <div><label className="lbl">پیوست (اختیاری)</label><input type="file" name="file" className="inp" /></div><div><button className="btn">ارسال</button></div></form></>);
});
