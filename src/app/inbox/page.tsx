import { guarded, pageCtx } from '@/components/page';
import { fa } from '@/components/ui';
import { myInbox } from '@/lib/dal/execution';
import { QC_LABELS, STATUS_LABELS } from '@/lib/rules/constants';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { InboxTable } from './inbox-table';

const IDS = ['project', 'title', 'planned', 'late', 'status', 'qc'];

export default guarded(async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const all = await myInbox(ctx);
  const open = all.filter((r) => r.finalStatus !== 'DONE' && r.finalStatus !== 'OUT_OF_CONTRACT');
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'late', desc: true }, { id: 'planned', desc: false }] });
  const res = runTableQuery(all, query, {
    project: { get: (r) => r.customerName }, title: { get: (r) => r.title }, planned: { get: (r) => r.plannedDate }, late: { get: (r) => r.lateDays ?? 0, type: 'number' },
    status: { get: (r) => r.finalStatus, type: 'multiselect' }, qc: { get: (r) => (r.qc ? QC_LABELS[r.qc] : '') },
  }, (r) => `${r.customerName} ${r.projectTitle} ${r.title}`);
  const rows = res.rows.map((i) => ({ id: i.id, customerName: i.customerName, projectTitle: fa(i.projectTitle), title: i.title, plannedText: i.plannedDate ? fa(i.plannedDate) : '—', lateDays: i.lateDays ?? 0,
    status: i.finalStatus ?? '', statusLabel: i.finalStatus ? STATUS_LABELS[i.finalStatus] : '—', qcLabel: i.qc ? QC_LABELS[i.qc] : '—' }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">کارتابل من</h1>
    <p className="text-sm text-slate-600 mb-4">{fa(all.length)} آیتم ارجاع‌شده، {fa(open.length)} باز</p>
    <InboxTable rows={rows} total={res.total} query={{ ...query, page: res.page }} statusOptions={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
  </>);
});
