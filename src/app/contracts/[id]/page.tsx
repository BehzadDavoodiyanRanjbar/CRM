import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { ContractForm } from '@/components/contract-form';
import { ConfirmButton } from '@/components/confirm-button';
import { getContract } from '@/lib/dal/contracts';
import { listCustomers, listProjects } from '@/lib/dal/crm';
import { deleteContractAction, updateContractAction } from '../../actions';

export default guarded(async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const c = await getContract(ctx, id); const here = `/contracts/${id}`;
  const customers = (await listCustomers(ctx)).map((x) => ({ id: x.id, name: x.name }));
  const projects = (await listProjects(ctx)).map((p) => ({ id: p.id, name: `${p.customerName} — ${fa(p.title)}` }));
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">قرارداد {fa(c.number)}</h1><div className="text-sm text-slate-600">{c.customer}{c.projectId && <> — پروژه: <Link className="text-brand hover:underline" href={`/projects/${c.projectId}`}>{fa(c.project)}</Link></>}</div></div>
      <div className="flex gap-2">{c.fileName && <a className="btn-ghost" href={`/api/contract-files/${c.id}`}>دریافت فایل قرارداد</a>}<Link href={`/invoices/new?contract=${c.id}`} className="btn">صدور فاکتور از این قرارداد</Link><Link href="/contracts" className="btn-ghost">بازگشت</Link></div></div><Flash sp={sp} />
    <div className="card mb-6"><ContractForm action={updateContractAction} back={here} customers={customers} projects={projects} submit="ذخیره" fa={fa}
      d={{ id: c.id, number: c.number, title: c.title, customerId: c.customerId, projectId: c.projectId, startDate: c.startDate, endDate: c.endDate, amount: c.amount, status: c.status, notes: c.notes, fileName: c.fileName }} /></div>
    <form action={deleteContractAction}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg="این قرارداد حذف شود؟ (فایل و حق‌الزحمه‌ی ناشی از آن از حساب‌ها کنار می‌رود)">حذف قرارداد</ConfirmButton></form></>);
});
