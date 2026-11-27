import { guarded } from '@/components/page';
import { portalCtx } from '@/components/portal';
import { Flash, faDate, fa } from '@/components/ui';
import { portalHome } from '@/lib/dal/portal';
import { clientListTickets, TICKET_STATUS_LABELS } from '@/lib/dal/support';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { PortalTicketsTable } from './tickets-table';
import { clientCreateTicketAction } from '../../portal-actions';

export default guarded(async function PortalTickets({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await portalCtx();
  const IDS = ['subject', 'status', 'updated'];
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'updated', desc: true }] });
  const res = runTableQuery(await clientListTickets(ctx), query, { subject: { get: (r) => r.subject }, status: { get: (r) => r.status, type: 'multiselect' }, updated: { get: (r) => r.updatedAt, type: 'date' } }, (r) => r.subject);
  const rows = res.rows.map((t) => ({ id: t.id, subject: t.subject, status: t.status, statusLabel: TICKET_STATUS_LABELS[t.status], updatedText: faDate(t.updatedAt) })); const projects = (await portalHome(ctx)).projects;
  return wrap(<>
    <h1 className="text-xl font-bold mb-4">تیکت‌ها</h1><Flash sp={sp} />
    <form action={clientCreateTicketAction} className="card mb-6 grid gap-3"><h2 className="font-semibold">ثبت تیکت جدید</h2>
      <div><label className="lbl">موضوع</label><input name="subject" className="inp" required maxLength={200} /></div>
      <div><label className="lbl">پروژه‌ی مرتبط (اختیاری)</label><select name="projectId" defaultValue={sp.project ?? ''} className="inp"><option value="">— عمومی —</option>{projects.map((p) => <option key={p.id} value={p.id}>{fa(p.title)}</option>)}</select></div>
      <div><label className="lbl">متن پیام</label><textarea name="body" className="inp" rows={4} required maxLength={5000} /></div>
      <div><label className="lbl">پیوست (اختیاری، حداکثر ۱۰ مگابایت)</label><input type="file" name="file" className="inp" /></div>
      <div><button className="btn">ثبت تیکت</button></div></form>
    <PortalTicketsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} statusOptions={Object.entries(TICKET_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></>);
});
