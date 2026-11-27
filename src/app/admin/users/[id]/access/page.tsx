import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { getUserAccess } from '@/lib/dal/admin';
import { DELEGABLE, can } from '@/lib/permissions';
import { ROLE_LABELS } from '@/lib/labels';
import { setUserAccessAction } from '../../../../actions';

export default guarded(async function UserAccess({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx(); need(ctx, 'user.manage');
  const u = await getUserAccess(ctx, id); const groups = [...new Set(DELEGABLE.map((d) => d.group))];
  const mode = (a: string) => (u.perms.grant.includes(a as never) ? 'grant' : u.perms.deny.includes(a as never) ? 'deny' : 'inherit');
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">سطح دسترسی «{u.fullName}» <span className="text-sm font-normal text-slate-500">({ROLE_LABELS[u.role]})</span></h1><Link href="/admin/users" className="btn-ghost">بازگشت</Link></div>
    <Flash sp={sp} />
    <p className="text-sm text-slate-600 mb-3">«طبق نقش» یعنی همان دسترسی پیش‌فرض نقش. «مجاز» دسترسی را اضافه می‌کند و «ممنوع» آن را می‌گیرد. تغییرات از همین لحظه اعمال می‌شود. مدیریت کاربران، تیم‌ها، ایمیل و تأیید سطح مدیر قابل واگذاری نیست.</p>
    <form action={setUserAccessAction} className="grid gap-4"><input type="hidden" name="id" value={u.id} />
      {groups.map((g) => (
        <div key={g} className="card"><h2 className="font-semibold mb-2">{g}</h2>
          <table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">دسترسی</th><th className="th">پیش‌فرض نقش</th><th className="th">برای این کارمند</th></tr></thead><tbody>
            {DELEGABLE.filter((d) => d.group === g).map((d) => { const base = can(u.role, d.action); return (
              <tr key={d.action} className="border-t"><td className="td">{d.label}</td>
                <td className="td">{base ? <span className="text-green-700">دارد</span> : <span className="text-slate-400">ندارد</span>}</td>
                <td className="td"><select name={`m_${d.action}`} defaultValue={mode(d.action)} className="inp">
                  <option value="inherit">طبق نقش</option>{!base && <option value="grant">مجاز</option>}{base && <option value="deny">ممنوع</option>}</select></td></tr>); })}
          </tbody></table></div>))}
      <div><button className="btn">ذخیره سطح دسترسی</button></div></form>
  </>);
});
