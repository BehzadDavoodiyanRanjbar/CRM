import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { listCustomers } from '@/lib/dal/crm';
import { canDo } from '@/lib/dal/core';
import { createCustomerAction } from '../actions';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { CustomersTable } from './customers-table';

export default guarded(async function Customers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const query = parseTableQuery(sp, { sortable: ['name', 'nationalId', 'economicCode'], filterable: ['name', 'nationalId', 'economicCode'], defaultSort: [{ id: 'name', desc: false }] });
  const all = await listCustomers(ctx);
  const res = runTableQuery(all, { ...query }, { name: { get: (c) => c.name }, nationalId: { get: (c) => c.nationalId }, economicCode: { get: (c) => c.economicCode } }, (c) => [c.name, c.nationalId, c.economicCode, c.phone].filter(Boolean).join(' '));
  const rows = res.rows.map((c) => ({ id: c.id, name: c.name, nationalId: c.nationalId, economicCode: c.economicCode, phone: c.phone }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-4">مشتریان</h1><Flash sp={sp} />
    {canDo(ctx, 'customer.write') && <details className="card mb-6"><summary className="cursor-pointer font-semibold">مشتری جدید</summary>
      <form action={createCustomerAction} className="grid gap-3 md:grid-cols-4 mt-3">
        <div><label className="lbl">نام مشتری</label><input name="name" className="inp" required /></div>
        <div><label className="lbl">شناسه ملی</label><input name="nationalId" className="inp" /></div>
        <div><label className="lbl">کد اقتصادی</label><input name="economicCode" className="inp" /></div>
        <div><label className="lbl">تلفن</label><input name="phone" className="inp" /></div>
        <div><label className="lbl">شهر</label><input name="city" className="inp" /></div>
        <div><label className="lbl">استان</label><input name="province" className="inp" /></div>
        <div><label className="lbl">شماره ثبت</label><input name="regNo" className="inp" /></div>
        <div className="md:col-span-3"><label className="lbl">نشانی</label><input name="address" className="inp" /></div><div className="flex items-end"><button className="btn">ثبت</button></div></form></details>}
    <CustomersTable rows={rows} total={res.total} query={{ ...query, page: res.page }} /></>);
});
