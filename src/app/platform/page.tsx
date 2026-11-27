import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { listTenants } from '@/lib/dal/admin';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { createTenantAction } from '../actions';
import { TenantsTable } from './tenants-table';

export default guarded(async function Platform({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const IDS = ['name', 'slug', 'active'];
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'name', desc: false }] });
  const res = runTableQuery(await listTenants(ctx), query, { name: { get: (t) => t.name }, slug: { get: (t) => t.slug }, active: { get: (t) => (t.active ? '1' : '0'), type: 'multiselect' } }, (t) => `${t.name} ${t.slug}`);
  const rows = res.rows.map((t) => ({ id: t.id, name: t.name, slug: t.slug, active: !!t.active, phone: t.signupPhone ?? '', email: t.signupEmail ?? '', trialEnd: t.trialEndsAt ? t.trialEndsAt.getTime() : null, trialText: t.trialEndsAt ? `تا ${new Date(t.trialEndsAt).toLocaleDateString('fa-IR')}` : '' }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-4">موسسه‌ها</h1><Flash sp={sp} />
    <div className="card mb-6"><h2 className="font-semibold mb-3">ساخت موسسه‌ی جدید</h2>
      <form action={createTenantAction} className="grid gap-3 md:grid-cols-5">
        <div><label className="lbl">نام موسسه</label><input name="name" className="inp" required /></div>
        <div><label className="lbl">شناسه (انگلیسی)</label><input name="slug" className="inp" dir="ltr" required /></div>
        <div><label className="lbl">نام مدیر</label><input name="fullName" className="inp" required /></div>
        <div><label className="lbl">نام کاربری مدیر</label><input name="username" className="inp" dir="ltr" required /></div>
        <div><label className="lbl">گذرواژه (حداقل ۸ نویسه)</label><input name="password" type="password" className="inp" dir="ltr" required /></div>
        <div className="md:col-span-5"><button className="btn">ساخت موسسه</button></div>
      </form></div>
    <TenantsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} /></>);
});
