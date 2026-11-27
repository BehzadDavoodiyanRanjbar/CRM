import { guarded, pageCtx } from '@/components/page';
import { faDate } from '@/components/ui';
import { listTickets, TICKET_STATUS_LABELS } from '@/lib/dal/support';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { TicketsTable } from './tickets-table';

const IDS = ['subject', 'customer', 'status', 'updated'];

export default guarded(async function Tickets({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'updated', desc: true }] });
  const res = runTableQuery(await listTickets(ctx), query, {
    subject: { get: (r) => r.subject }, customer: { get: (r) => r.customerName }, status: { get: (r) => r.status, type: 'multiselect' }, updated: { get: (r) => r.updatedAt, type: 'date' },
  }, (r) => `${r.subject} ${r.customerName}`);
  const rows = res.rows.map((t) => ({ id: t.id, subject: t.subject, customerName: t.customerName, status: t.status, statusLabel: TICKET_STATUS_LABELS[t.status], updatedText: faDate(t.updatedAt) }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">تیکت‌های مشتریان</h1><p className="text-sm text-slate-600 mb-4">سرپرست فقط تیکت‌های پروژه‌های تیم خودش را می‌بیند؛ مدیر موسسه همه را.</p>
    <TicketsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} statusOptions={Object.entries(TICKET_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
  </>);
});
