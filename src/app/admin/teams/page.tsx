import { guarded, pageCtx } from '@/components/page';
import { need } from '@/lib/dal/core';
import { Flash } from '@/components/ui';
import { listTeams, listUsers } from '@/lib/dal/admin';
import { createTeamAction, removeMemberAction, renameTeamAction, setMemberAction, setTeamActiveAction } from '../../actions';

export default guarded(async function Teams({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  need(ctx, 'team.manage');
  const teams = await listTeams(ctx); const users = (await listUsers(ctx)).filter((u) => u.active && u.role !== 'FIRM_MANAGER');
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">تیم‌ها</h1>
    <p className="text-sm text-slate-600 mb-4">هر پروژه یک تیم دارد؛ هر تیم یک یا چند سرپرست و چند کارشناس. تیم پروژه را می‌توان بعداً عوض کرد.</p><Flash sp={sp} />
    <form action={createTeamAction} className="card mb-6 flex gap-2 items-end"><div className="flex-1"><label className="lbl">نام تیم جدید</label><input name="name" className="inp" placeholder="مثلاً تیم الف" required /></div><button className="btn">ساخت تیم</button></form>
    <div className="grid gap-4 md:grid-cols-2">{teams.map((t) => (
      <div key={t.id} className="card"><div className="flex items-center justify-between gap-2 mb-3">
        <form action={renameTeamAction} className="flex gap-2 flex-1"><input type="hidden" name="id" value={t.id} /><input name="name" defaultValue={t.name} className="inp" /><button className="btn-ghost">ذخیره</button></form>
        <form action={setTeamActiveAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="active" value={t.active ? '0' : '1'} /><button className="btn-ghost">{t.active ? 'غیرفعال' : 'فعال‌سازی'}</button></form></div>
        <ul className="text-sm space-y-1 mb-3">{t.members.length === 0 && <li className="text-slate-500">عضوی ندارد</li>}{t.members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between"><span>{m.fullName} {m.isSupervisor ? '— سرپرست تیم' : ''} <span className="text-slate-500">{m.jobRole ?? ''}</span></span>
            <form action={removeMemberAction}><input type="hidden" name="teamId" value={t.id} /><input type="hidden" name="userId" value={m.userId} /><button className="btn-danger">حذف</button></form></li>))}</ul>
        <form action={setMemberAction} className="flex flex-wrap gap-2 items-end"><input type="hidden" name="teamId" value={t.id} />
          <div className="flex-1 min-w-32"><label className="lbl">افزودن عضو</label><select name="userId" className="inp">{users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></div>
          <label className="text-sm flex items-center gap-1"><input type="checkbox" name="supervisor" value="1" /> سرپرست تیم</label><button className="btn-ghost">افزودن</button></form></div>))}</div></>);
});
