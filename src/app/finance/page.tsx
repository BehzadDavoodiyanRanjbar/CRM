import { guarded, pageCtx } from '@/components/page';
import { fa, rial, Stat } from '@/components/ui';
import { financeRows, financeSummary } from '@/lib/dal/finance';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { FinanceTable } from './finance-table';

const IDS = ['customer', 'project', 'year', 'fee', 'received', 'balance'];

export default guarded(async function Finance({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const sum = await financeSummary(ctx); const all = await financeRows(ctx);
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'balance', desc: true }] });
  const res = runTableQuery(all, query, {
    customer: { get: (r) => r.customer }, project: { get: (r) => r.project }, year: { get: (r) => String(r.year), type: 'multiselect' },
    fee: { get: (r) => r.fee, type: 'number' }, received: { get: (r) => r.received, type: 'number' }, balance: { get: (r) => r.balance, type: 'number' },
  }, (r) => `${r.customer} ${r.project}`);
  const rows = res.rows.map((r) => ({ ...r, pct: r.fee ? Math.round((r.received / r.fee) * 100) : null }));
  const years = [...new Set(all.map((r) => r.year))].sort((a, b) => b - a).map((y) => ({ value: String(y), label: fa(y) }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">درآمد و مطالبات</h1>
    <p className="text-sm text-slate-600 mb-4">مبلغ‌ها به ریال‌اند. حق‌الزحمه و دریافتی‌ها را در صفحه‌ی هر پروژه ثبت کنید. مانده = حق‌الزحمه − دریافتی‌ها. فقط مدیر موسسه این بخش را می‌بیند.</p>
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-5">
      <Stat label="جمع قراردادها" value={rial(sum.contracted)} sub={`${fa(sum.configured)} از ${fa(sum.total)} پروژه دارای حق‌الزحمه`} />
      <Stat label="جمع دریافتی‌ها" value={rial(sum.received)} />
      <Stat label="مطالبات (مانده)" value={rial(sum.receivable)} />
      <Stat label={`دریافتی سال ${fa(sum.year)}`} value={rial(sum.thisYear)} sub={`این ماه: ${rial(sum.thisMonth)}`} />
    </div>
    <FinanceTable rows={rows} total={res.total} query={{ ...query, page: res.page }} yearOptions={years} />
  </>);
});
