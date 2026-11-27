import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { listUsers } from '@/lib/dal/admin';
import { ROLE_LABELS } from '@/lib/labels';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { UsersTable } from './users-table';
import { createUserAction, setPasswordAction, twofaResetAction, updateUserAction } from '../../actions';

export default guarded(async function Users({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  need(ctx, 'user.manage'); // فقط مدیر موسسه؛ سرپرست نه فهرست را می‌بیند نه فرم‌ها را
  const users = await listUsers(ctx);
  const IDS = ['fullName', 'username', 'role', 'jobRole', 'active'];
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultSort: [{ id: 'fullName', desc: false }] });
  const res = runTableQuery(users, query, { fullName: { get: (u) => u.fullName }, username: { get: (u) => u.username }, role: { get: (u) => u.role, type: 'multiselect' }, jobRole: { get: (u) => u.jobRole }, active: { get: (u) => (u.active ? '1' : '0'), type: 'multiselect' } }, (u) => `${u.fullName} ${u.username} ${u.jobRole ?? ''} ${u.email ?? ''}`);
  const rows = res.rows.map((u) => ({ id: u.id, fullName: u.fullName, username: u.username, role: u.role, roleLabel: ROLE_LABELS[u.role as keyof typeof ROLE_LABELS] ?? u.role, jobRole: u.jobRole ?? '', email: u.email ?? '', active: !!u.active }));
  const editing = sp.edit ? users.find((u) => u.id === sp.edit) : undefined;
  const roles = ['FIRM_MANAGER', 'SUPERVISOR', 'STAFF'] as const;
  return wrap(<>
    <h1 className="text-xl font-bold mb-4">کاربران موسسه</h1><Flash sp={sp} />
    <div className="card mb-6"><h2 className="font-semibold mb-3">کاربر جدید</h2>
      <form action={createUserAction} className="grid gap-3 md:grid-cols-5">
        <div><label className="lbl">نام و نام خانوادگی</label><input name="fullName" className="inp" required /></div>
        <div><label className="lbl">نام کاربری</label><input name="username" className="inp" dir="ltr" required /></div>
        <div><label className="lbl">گذرواژه</label><input name="password" type="password" className="inp" dir="ltr" required /></div>
        <div><label className="lbl">نقش</label><select name="role" className="inp">{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
        <div><label className="lbl">سمت کاری (برای ارجاع)</label><input name="jobRole" className="inp" placeholder="مثلاً کارشناس مالیاتی" /></div>
        <div><label className="lbl">ایمیل (برای اعلان‌ها)</label><input name="email" className="inp" dir="ltr" /></div>
        <div className="md:col-span-5"><button className="btn">افزودن</button></div></form></div>
    <div id="edit" />{editing && (() => { const u = editing; return (
      <div className="card mb-6 border-blue-200"><div className="flex justify-between mb-3"><h2 className="font-semibold">ویرایش «{u.fullName}»</h2><a className="text-sm" href="/admin/users">بستن</a></div><form action={updateUserAction} className="grid gap-3 md:grid-cols-7 items-end">
        <input type="hidden" name="id" value={u.id} />
        <div><label className="lbl">نام</label><input name="fullName" defaultValue={u.fullName} className="inp" /></div>
        <div><label className="lbl">نام کاربری</label><div className="py-2 text-sm" dir="ltr">{u.username}</div></div>
        <div><label className="lbl">نقش</label><select name="role" defaultValue={u.role} className="inp">{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
        <div><label className="lbl">سمت کاری</label><input name="jobRole" defaultValue={u.jobRole ?? ''} className="inp" /></div>
        <div><label className="lbl">ایمیل</label><input name="email" defaultValue={u.email ?? ''} className="inp" dir="ltr" /></div>
        <div><label className="lbl">موبایل (برای پیامک)</label><input name="mobile" defaultValue={u.mobile ?? ''} className="inp" dir="ltr" placeholder="09121234567" /></div>
        <div><label className="lbl">نرخ ساعتی (ریال)</label><input name="hourlyRate" defaultValue={u.hourlyRateRial ?? ''} className="inp" dir="ltr" /></div>
        <div><label className="lbl">ساعت کار هفتگی</label><input name="weeklyHours" defaultValue={u.weeklyMinutes ? String(u.weeklyMinutes / 60) : ''} className="inp" dir="ltr" placeholder="44" /></div>
        <div><label className="lbl">وضعیت</label><select name="active" defaultValue={u.active ? '1' : '0'} className="inp"><option value="1">فعال</option><option value="0">غیرفعال</option></select></div>
        <div><button className="btn-ghost">ذخیره</button></div></form>
      {u.role !== 'FIRM_MANAGER' && <a className="btn mt-3 inline-block" href={`/admin/users/${u.id}/access`}>تعیین سطح دسترسی «{u.fullName}»</a>}
        <form action={setPasswordAction} className="mt-2 flex gap-2 items-end"><input type="hidden" name="id" value={u.id} />
          <div><label className="lbl">گذرواژه‌ی جدید</label><input name="password" type="password" dir="ltr" className="inp" /></div><button className="btn-ghost">تغییر گذرواژه</button></form>
        {u.totpEnabled && <form action={twofaResetAction} className="mt-2 flex gap-2 items-center"><input type="hidden" name="id" value={u.id} /><span className="text-sm text-green-700">ورود دومرحله‌ای فعال است</span><button className="btn-ghost">بازنشانی ورود دومرحله‌ای (گوشی گم شده)</button></form>}</div>); })()}
    <UsersTable rows={rows} total={res.total} query={{ ...query, page: res.page }} roleOptions={roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} />
  </>);
});
