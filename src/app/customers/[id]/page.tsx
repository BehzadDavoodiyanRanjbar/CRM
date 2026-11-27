import { JalaliDateInput } from '@/components/jalali-date-input';
import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { listContracts, CONTRACT_STATUS_LABELS } from '@/lib/dal/contracts';
import { PageTabs, Pill, TicketTag } from '@/components/blocks';
import { DashboardView } from '@/components/dash';
import { getCustomer } from '@/lib/dal/crm';
import { customerDashboard } from '@/lib/dal/execution';
import { listTeams } from '@/lib/dal/admin';
import { DOSSIER_LABELS, DOSSIER_TYPES, type DossierType } from '@/lib/labels';
import { listClientUsers } from '@/lib/dal/portal';
import { listRequests, ticketsOfCustomer, REQUEST_STATUS_LABELS, TICKET_STATUS_LABELS } from '@/lib/dal/support';
import { DalError, canDo } from '@/lib/dal/core';
import { createRequestAction, setRequestStatusAction, createClientUserAction, setClientActiveAction, resetClientPasswordAction } from '../../portal-actions';
import { addContactAction, addNoteAction, createDossierAction, createProjectAction, deleteCustomerAction, deleteDossierAction, removeContactAction, updateCustomerAction } from '../../actions';

export default guarded(async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const d = await getCustomer(ctx, id); const here = `/customers/${id}`;
  const write = canDo(ctx, 'customer.write'); const teams = ctx.role === 'FIRM_MANAGER' ? (await listTeams(ctx)).filter((t) => t.active) : [];
  const dash = canDo(ctx, 'dashboard.view') ? (await customerDashboard(ctx, id)) : null;
  const c = d.customer;
  const tryOr = async <T,>(fn: () => Promise<T>, fb: T): Promise<T> => { try { return await fn(); } catch (e) { if (e instanceof DalError) return fb; throw e; } };
  const clients = ctx.role === 'FIRM_MANAGER' ? (await listClientUsers(ctx, id)) : null;
  const reqs = await tryOr(async () => await listRequests(ctx, id), null); const tks = await tryOr(async () => await ticketsOfCustomer(ctx, id), []);
  const contractList = ctx.role === 'FIRM_MANAGER' ? (await listContracts(ctx, { customerId: id })) : null;
  const allProjects = d.dossiers.flatMap((x) => x.projects);
  return wrap(<>
    <div className="flex items-center justify-between mb-4"><h1 className="text-xl font-bold">{c.name}</h1><div className="flex gap-2">{canDo(ctx, 'invoice.manage') && <Link href={`/customers/${id}/ledger`} className="btn-ghost">حساب مالی</Link>}<Link href="/customers" className="btn-ghost">بازگشت</Link></div></div><Flash sp={sp} />
    <PageTabs items={[
      { key: 'info', label: 'مشخصات و مخاطبین', children: <>    <div className="grid gap-4 md:grid-cols-2 mb-6">
      <div className="card"><h2 className="font-semibold mb-3">مشخصات</h2>
        <form action={updateCustomerAction} className="grid gap-3 grid-cols-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={here} />
          <div className="col-span-2"><label className="lbl">نام</label><input name="name" defaultValue={c.name} className="inp" disabled={!write} /></div>
          <div><label className="lbl">شناسه ملی</label><input name="nationalId" defaultValue={c.nationalId ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">کد اقتصادی</label><input name="economicCode" defaultValue={c.economicCode ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">تلفن</label><input name="phone" defaultValue={c.phone ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">شهر</label><input name="city" defaultValue={c.city ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">استان</label><input name="province" defaultValue={c.province ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">شماره ثبت</label><input name="regNo" defaultValue={c.regNo ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">نشانی</label><input name="address" defaultValue={c.address ?? ''} className="inp" disabled={!write} /></div>
          <div className="col-span-2 text-xs text-slate-500 mt-1">مشخصات خریدار برای صورتحساب الکترونیک (سامانه مؤدیان)</div>
          <div><label className="lbl">نوع شخص</label><select name="personType" defaultValue={c.personType ?? ''} className="inp" disabled={!write}><option value="">—</option><option value="1">حقیقی</option><option value="2">حقوقی</option><option value="3">مشارکت مدنی</option><option value="4">اتباع غیرایرانی</option></select></div>
          <div><label className="lbl">کد پستی (۱۰ رقم)</label><input name="postalCode" defaultValue={c.postalCode ?? ''} className="inp" inputMode="numeric" disabled={!write} /></div>
          <div><label className="lbl">کد شعبه</label><input name="branchCode" defaultValue={c.branchCode ?? ''} className="inp" disabled={!write} /></div>
          <div><label className="lbl">شماره گذرنامه (اتباع)</label><input name="passportNo" defaultValue={c.passportNo ?? ''} className="inp" disabled={!write} /></div>
          {write && <div className="col-span-2"><button className="btn">ذخیره</button></div>}</form>
        {write && <form action={deleteCustomerAction} className="mt-3"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={here} /><button className="btn-danger">حذف مشتری</button></form>}</div>
      <div className="card"><h2 className="font-semibold mb-3">مخاطبین</h2>
        <div className="overflow-x-auto mb-3"><table className="w-full"><thead><tr><th className="th">نام</th><th className="th">سمت</th><th className="th">تلفن</th><th className="th"></th></tr></thead><tbody>{d.contacts.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>مخاطبی ثبت نشده است.</td></tr>}{d.contacts.map((p) => <tr key={p.id}><td className="td">{p.name}</td><td className="td">{p.position ?? '—'}</td><td className="td">{p.phone ? fa(p.phone) : '—'}</td><td className="td">{write && <form action={removeContactAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={here} /><button className="btn-danger" style={{ minHeight: 28 }}>حذف</button></form>}</td></tr>)}</tbody></table></div>
        {write && <form action={addContactAction} className="grid grid-cols-2 gap-2"><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="back" value={here} />
          <input name="name" className="inp" placeholder="نام" required /><input name="position" className="inp" placeholder="سمت" /><input name="phone" className="inp" placeholder="تلفن" /><input name="email" className="inp" placeholder="ایمیل" dir="ltr" /><button className="btn-ghost col-span-2">افزودن مخاطب</button></form>}</div></div>

</> },
      { key: 'dos', label: `پرونده‌ها و پروژه‌ها (${fa(allProjects.length)})`, children: <>    
    <div className="space-y-4 mb-6">{d.dossiers.length === 0 && <div className="card text-sm text-slate-500">هنوز پرونده‌ای ثبت نشده است.</div>}
      {d.dossiers.map((ds) => <div key={ds.id} className="card">
        <div className="flex items-center justify-between mb-2"><div className="font-semibold">{DOSSIER_LABELS[ds.type as DossierType]} — {ds.title}</div>
          {write && <form action={deleteDossierAction}><input type="hidden" name="id" value={ds.id} /><input type="hidden" name="back" value={here} /><button className="btn-danger">حذف پرونده</button></form>}</div>
        <table className="w-full mb-3"><thead><tr><th className="th">سال</th><th className="th">عنوان پروژه</th></tr></thead><tbody>{ds.projects.length === 0 && <tr><td className="td text-slate-500" colSpan={2}>پروژه‌ای ندارد.</td></tr>}{ds.projects.map((p) => <tr key={p.id}><td className="td">{fa(p.year)}</td><td className="td"><Link className="text-brand hover:underline" href={`/projects/${p.id}`}>{fa(p.title)}</Link></td></tr>)}</tbody></table>
        {write && <form action={createProjectAction} className="flex flex-wrap gap-2 items-end"><input type="hidden" name="dossierId" value={ds.id} /><input type="hidden" name="back" value={here} />
          <div><label className="lbl">سال شمسی</label><input name="year" className="inp w-24" placeholder="1403" required /></div>
          <div><label className="lbl">تاریخ شروع</label><JalaliDateInput name="startDate" className="inp w-36" placeholder="1403/01/01" required /></div>
          <div><label className="lbl">تیم</label><select name="teamId" className="inp w-40"><option value="">— بدون تیم —</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <button className="btn-ghost">ساخت پروژه‌ی سالانه</button></form>}</div>)}</div>
    {write && <form action={createDossierAction} className="card mb-6 flex flex-wrap gap-2 items-end"><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="back" value={here} />
      <div><label className="lbl">نوع پرونده</label><select name="type" className="inp">{DOSSIER_TYPES.map((t) => <option key={t} value={t}>{DOSSIER_LABELS[t]}</option>)}</select></div>
      <div className="flex-1 min-w-48"><label className="lbl">عنوان</label><input name="title" className="inp" required /></div><button className="btn">افزودن پرونده</button></form>}

</> },
      { key: 'req', label: 'درخواست مدرک و تیکت', children: <>    {reqs && <div className="mb-6"><h2 className="font-semibold mb-3">درخواست مدرک از مشتری</h2>
      <form action={createRequestAction} className="grid gap-2 md:grid-cols-4 mb-4"><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="back" value={here} />
        <div><label className="lbl">عنوان</label><input name="title" className="inp" required /></div><div><label className="lbl">مهلت (شمسی)</label><JalaliDateInput name="dueDate" className="inp" placeholder="1403/02/20" /></div>
        <div><label className="lbl">پروژه (اختیاری)</label><select name="projectId" className="inp"><option value="">—</option>{allProjects.map((p) => <option key={p.id} value={p.id}>{fa(p.title)}</option>)}</select></div>
        <div className="flex items-end"><button className="btn-ghost w-full">ثبت درخواست</button></div><div className="md:col-span-4"><label className="lbl">توضیحات</label><input name="description" className="inp" /></div></form>
      <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">عنوان</th><th className="th">وضعیت</th><th className="th">مهلت</th><th className="th">فایل‌ها</th><th className="th"></th></tr></thead><tbody>{reqs.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>درخواستی ثبت نشده است.</td></tr>}{reqs.map((r) => <tr key={r.id}><td className="td">{r.title}</td><td className="td"><Pill color={r.status === 'CLOSED' ? undefined : 'blue'}>{REQUEST_STATUS_LABELS[r.status]}</Pill></td><td className="td">{r.dueDate ? fa(r.dueDate) : '—'}</td><td className="td">{r.files.map((f) => <div key={f.id}>📎 <a className="text-brand hover:underline" href={`/api/client-files/${f.id}`}>{f.name}</a></div>)}</td>
        <td className="td"><form action={setRequestStatusAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="status" value={r.status === 'CLOSED' ? 'OPEN' : 'CLOSED'} /><button className="btn-ghost" style={{ minHeight: 30 }}>{r.status === 'CLOSED' ? 'بازکردن' : 'بستن'}</button></form></td></tr>)}</tbody></table></div></div>}
    {tks.length > 0 && <div className="mb-6"><h2 className="font-semibold mb-3">تیکت‌های مشتری</h2><div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">موضوع</th><th className="th">وضعیت</th></tr></thead><tbody>{tks.map((t) => <tr key={t.id}><td className="td"><Link className="text-brand hover:underline" href={`/tickets/${t.id}`}>{t.subject}</Link></td><td className="td"><TicketTag status={t.status} label={TICKET_STATUS_LABELS[t.status]} /></td></tr>)}</tbody></table></div></div>}
</> },
      ...(clients ? [{ key: 'portal', label: 'پرتال مشتری', children: <>    {clients && <div className=""><h2 className="font-semibold mb-1">کاربران پرتال مشتری</h2><p className="text-xs text-slate-500 mb-3">مشتری با این کاربر وارد پرتال می‌شود و فقط داده‌های همین مشتری را می‌بیند.</p>
      <div className="overflow-x-auto mb-3"><table className="w-full"><thead><tr><th className="th">نام</th><th className="th">نام کاربری</th><th className="th">ایمیل</th><th className="th">وضعیت</th><th className="th"></th></tr></thead><tbody>{clients.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>کاربری ساخته نشده است.</td></tr>}{clients.map((u) => <tr key={u.id}><td className="td">{u.fullName}</td><td className="td" dir="ltr">{u.username}</td><td className="td" dir="ltr">{u.email ?? '—'}</td><td className="td"><Pill color={u.active ? 'green' : undefined}>{u.active ? 'فعال' : 'غیرفعال'}</Pill></td>
        <td className="td"><div className="flex flex-wrap gap-2"><form action={setClientActiveAction}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="active" value={u.active ? '0' : '1'} /><button className="btn-ghost" style={{ minHeight: 30 }}>{u.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</button></form>
        <form action={resetClientPasswordAction} className="flex gap-1"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="back" value={here} /><input name="password" type="password" className="inp" style={{ width: 150, minHeight: 30 }} dir="ltr" placeholder="گذرواژه‌ی جدید" autoComplete="new-password" /><button className="btn-ghost whitespace-nowrap" style={{ minHeight: 30 }}>تغییر گذرواژه</button></form></div></td></tr>)}</tbody></table></div>
      <form action={createClientUserAction} className="grid gap-2 md:grid-cols-5"><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="back" value={here} />
        <input name="fullName" className="inp" placeholder="نام" required /><input name="username" className="inp" dir="ltr" placeholder="نام کاربری" required /><input name="password" type="password" className="inp" dir="ltr" placeholder="گذرواژه (حداقل ۸ نویسه)" required /><input name="email" className="inp" dir="ltr" placeholder="ایمیل (اختیاری)" /><button className="btn-ghost">افزودن کاربر مشتری</button></form></div>}
</> }] : []),
      ...(contractList ? [{ key: 'contracts', label: `قراردادها (${fa(contractList.length)})`, children: <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">شماره</th><th className="th">موضوع</th><th className="th">شروع</th><th className="th">پایان</th><th className="th">مبلغ (ریال)</th><th className="th">وضعیت</th></tr></thead><tbody>
        {contractList.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>قراردادی ثبت نشده است. از منوی «قراردادها» ثبت کنید.</td></tr>}
        {contractList.map((x) => <tr key={x.id}><td className="td"><Link className="text-brand hover:underline" href={`/contracts/${x.id}`}>{fa(x.number)}</Link></td><td className="td">{x.title}</td><td className="td">{fa(x.startDate)}</td><td className="td">{x.endDate ? fa(x.endDate) : '—'}</td><td className="td">{x.amount === null ? '—' : fa(x.amount.toLocaleString('en-US'))}</td><td className="td"><Pill color={x.status === 'ACTIVE' ? 'green' : undefined}>{CONTRACT_STATUS_LABELS[x.status]}</Pill></td></tr>)}</tbody></table></div> }] : []),
      { key: 'notes', label: 'یادداشت\u200cها', children: <>    <div>
      <form action={addNoteAction} className="flex gap-2 mb-3"><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="back" value={here} /><input name="text" className="inp" placeholder="یادداشت جدید" required /><button className="btn-ghost">ثبت</button></form>
      <ul className="text-sm space-y-1">{d.notes.map((n) => <li key={n.id} className="border-b border-slate-100 pb-1">{n.text}</li>)}</ul></div>
</> },
      ...(dash && dash.projects.length > 0 ? [{ key: 'dash', label: 'داشبورد مشتری', children: <><DashboardView d={dash.combined} /></> }] : []),
    ]} /></>);
});
