import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial, Stat } from '@/components/ui';
import { canDo } from '@/lib/dal/core';
import { ContractForm } from '@/components/contract-form';
import { CONTRACT_STATUS_LABELS, listContracts } from '@/lib/dal/contracts';
import { listCustomers, listProjects } from '@/lib/dal/crm';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { createContractAction, requestContractSignAction } from '../actions';
import { listSignatureRequests } from '@/lib/dal/signature';
import { SignPanel } from '@/components/sign-panel';
import { ContractsTable } from './contracts-table';

const IDS = ['number', 'title', 'customer', 'project', 'start', 'end', 'amount', 'status'];

export default guarded(async function Contracts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const all = await listContracts(ctx);
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'start', desc: true }] });
  const res = runTableQuery(all, query, {
    number: { get: (r) => r.number }, title: { get: (r) => r.title }, customer: { get: (r) => r.customer }, project: { get: (r) => r.project }, start: { get: (r) => r.startDate }, end: { get: (r) => r.endDate },
    amount: { get: (r) => r.amount, type: 'number' }, status: { get: (r) => r.status, type: 'multiselect' },
  }, (r) => `${r.number} ${r.title} ${r.customer} ${r.project ?? ''}`);
  const rows = res.rows.map((r) => ({ id: r.id, number: r.number, title: r.title, customerId: r.customerId, customer: r.customer, project: r.project ? `${r.project}` : '', startDate: fa(r.startDate), endDate: r.endDate ? fa(r.endDate) : '', amount: r.amount, status: r.status, statusLabel: CONTRACT_STATUS_LABELS[r.status], daysLeft: r.daysLeft }));
  const active = all.filter((r) => r.status === 'ACTIVE'); const soon = active.filter((r) => r.daysLeft !== null && r.daysLeft <= 30);
  const sum = active.reduce((s, r) => s + (r.amount ?? 0), 0);
  const customers = (await listCustomers(ctx)).map((c) => ({ id: c.id, name: c.name }));
  const projects = (await listProjects(ctx)).map((p) => ({ id: p.id, name: `${p.customerName} — ${fa(p.title)}` }));
  const signs = await listSignatureRequests(ctx, 'CONTRACT');
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">قراردادها</h1>
    <p className="text-sm text-slate-600 mb-4">ثبت قرارداد مشتریان. مبلغ قراردادهای (غیرلغوشده‌ی) هر پروژه به‌صورت خودکار حق‌الزحمه‌ی آن پروژه در «درآمد و مطالبات» می‌شود. فقط مدیر موسسه این بخش را می‌بیند.</p><Flash sp={sp} />
    <div className="grid gap-3 grid-cols-2 md:grid-cols-3 mb-5">
      <Stat label="قراردادهای فعال" value={fa(active.length)} sub={`از ${fa(all.length)} قرارداد`} />
      <Stat label="جمع مبلغ قراردادهای فعال (ریال)" value={rial(sum)} />
      <Stat label="در آستانه‌ی پایان (۳۰ روز) یا منقضی" value={fa(soon.length)} />
    </div>
    <details className="card mb-6" open={all.length === 0}><summary className="cursor-pointer font-semibold">قرارداد جدید</summary><div className="mt-3"><ContractForm action={createContractAction} back="/contracts" customers={customers} projects={projects} submit="ثبت قرارداد" fa={fa} /></div></details>
    <ContractsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} statusOptions={Object.entries(CONTRACT_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
    {canDo(ctx, 'sign.request') && <details id="sign" className="card mt-6" open={!!sp.sign || signs.length > 0}><summary className="cursor-pointer font-semibold">تأیید الکترونیک قرارداد (کد یکبارمصرف)</summary><div className="mt-3">
      <SignPanel action={requestContractSignAction} hidden={{}} back="/contracts" rows={signs} token={sp.sign} emailed={sp.emailed === '1'} base={(process.env.APP_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, '')}>
        <div><label className="lbl">قرارداد</label><select name="contractId" className="inp" required>{active.map((c) => <option key={c.id} value={c.id}>{c.number} — {c.title}</option>)}</select></div></SignPanel></div></details>}
  </>);
});