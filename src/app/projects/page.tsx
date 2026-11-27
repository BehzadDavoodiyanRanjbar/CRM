import { guarded, pageCtx } from '@/components/page';
import { fa } from '@/components/ui';
import { listProjects } from '@/lib/dal/crm';
import { DOSSIER_LABELS } from '@/lib/labels';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { ProjectsTable } from './projects-table';

const IDS = ['year', 'customer', 'dossier', 'title', 'team'];

export default guarded(async function Projects({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'year', desc: true }, { id: 'customer', desc: false }] });
  const res = runTableQuery(await listProjects(ctx), query, {
    year: { get: (r) => r.year, type: 'number' }, customer: { get: (r) => r.customerName }, dossier: { get: (r) => r.dossierType, type: 'multiselect' },
    title: { get: (r) => r.title }, team: { get: (r) => r.teamName },
  }, (r) => [r.customerName, r.title, r.teamName, r.year].filter(Boolean).join(' '));
  const rows = res.rows.map((p) => ({ id: p.id, year: p.year, yearText: fa(p.year), customerName: p.customerName, dossier: DOSSIER_LABELS[p.dossierType], dossierType: p.dossierType, title: fa(p.title), teamName: p.teamName }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-4">پروژه‌ها</h1>
    <ProjectsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} dossierOptions={Object.entries(DOSSIER_LABELS).map(([value, label]) => ({ value, label }))} />
  </>);
});
