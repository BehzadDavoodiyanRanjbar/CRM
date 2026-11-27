import { JalaliDateInput } from '@/components/jalali-date-input';
import Link from 'next/link';
import { Panels, Pill } from '@/components/blocks';
import { SelectAllModules } from '@/components/select-all';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { getChecklist } from '@/lib/dal/checklists';
import { listTeams } from '@/lib/dal/admin';
import { getSet, listSets, suggestedSet } from '@/lib/dal/templates';
import { DOSSIER_LABELS, LEGAL_NOTE, SECTION_KIND_LABELS, type DossierType } from '@/lib/labels';
import { PRIORITIES } from '@/lib/engine/validation';
import { RISK_LEVEL_LABELS, scoreItem } from '@/lib/rules/risk';
import * as A from '../../../actions';
import { clientVisibleIds } from '@/lib/dal/portal';
import { setClientVisibleAction } from '../../../portal-actions';

export default guarded(async function Builder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const info = await getChecklist(ctx, id); const here = `/projects/${id}/builder`;
  const members = info.team ? (await listTeams(ctx)).find((t) => t.id === info.team!.id)?.members ?? [] : [];
  const nameOf = (uid: string | null) => members.find((m) => m.userId === uid)?.fullName ?? '—';
  const sug = await suggestedSet(ctx, info.dossier.type as DossierType);
  const sets = await listSets(ctx);
  const setDetails = await Promise.all(sets.filter((s) => s.moduleCount > 0).map(async (s) => ({ s, g: await getSet(ctx, s.id) })));
  const picker = (formAction: (fd: FormData) => Promise<void>, btn: string, withMode?: boolean) => (
    <form action={formAction} className="space-y-3"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} />{withMode && <input type="hidden" name="mode" value="templates" />}
      {setDetails.map(({ s, g }) => { return (
        <details key={s.id} open={sug?.id === s.id} className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer font-medium">{s.name} {s.tenantId ? '(قالب موسسه)' : ''} — {fa(s.moduleCount)} ماژول، {fa(s.itemCount)} آیتم{sug?.id === s.id && <span className="ms-2 text-xs text-green-700">پیشنهادی برای این نوع پرونده</span>}</summary>
          <SelectAllModules setId={s.id} /><div className="mt-2 grid gap-1 md:grid-cols-2">{g.modules.map((m) => <label key={m.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="mod" data-set={s.id} value={`${s.id}|${m.code}`} className="mt-1" /><span><b>{m.code}</b> {m.title} <span className="text-slate-500">({fa(m.itemCount)})</span></span></label>)}</div></details>); })}
      <p className="text-xs text-slate-500">{LEGAL_NOTE}</p><button className="btn">{btn}</button></form>);

  if (!info.checklistId) return wrap(<>
    <h1 className="text-xl font-bold mb-1">چک‌لیست‌ساز — {fa(info.project.title)}</h1><p className="text-sm text-slate-600 mb-4">{info.customer.name} — {DOSSIER_LABELS[info.dossier.type as DossierType]}</p><Flash sp={sp} />
    {!info.canEdit ? <div className="card">فقط مدیر موسسه یا سرپرست تیم این پروژه می‌تواند چک‌لیست بسازد.</div> : <div className="space-y-6">
      <div className="card"><h2 className="font-semibold mb-3">۱) ساخت از ماژول‌های قالب</h2>{picker(A.createChecklistAction, 'ساخت چک‌لیست از ماژول‌های انتخاب‌شده', true)}</div>
      <div className="card"><h2 className="font-semibold mb-3">۲) کپی از سال قبل</h2><form action={A.createChecklistAction}><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="mode" value="clone" /><p className="text-sm text-slate-600 mb-2">ساختار و تنظیمات پروژه‌ی سال قبلی همین پرونده کپی می‌شود؛ وضعیت‌ها و تأییدها صفر می‌شود.</p><button className="btn-ghost">کپی چک‌لیست سال قبل</button></form></div>
      <div className="card"><h2 className="font-semibold mb-3">۳) از صفر</h2><form action={A.createChecklistAction}><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="mode" value="scratch" /><button className="btn-ghost">چک‌لیست خالی</button></form></div></div>}</>);

  const visibleSet = new Set(info.checklistId ? (await clientVisibleIds(ctx, id)) : []);
  const roles = [...new Set(info.items.map((i) => i.role).filter(Boolean))] as string[];
  const hidden = (extra?: Record<string, string>) => (<><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} />{Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>);
  const published = info.items.filter((i) => i.published).length;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h1 className="text-xl font-bold">چک‌لیست‌ساز — {fa(info.project.title)}</h1><Link className="btn-ghost" href={`/projects/${id}`}>بازگشت به پروژه</Link></div>
    <p className="text-sm text-slate-600 mb-4">{info.customer.name} — تیم: {info.team?.name ?? 'تعیین نشده (مدیر موسسه باید تیم را در صفحه‌ی پروژه تعیین کند)'} — {fa(info.items.length)} آیتم، {fa(published)} منتشرشده — وضعیت: {info.status === 'PUBLISHED' ? 'منتشرشده' : 'پیش‌نویس'}</p><Flash sp={sp} />
    <div className="card mb-6 space-y-4"><h2 className="font-semibold">ابزارهای گروهی</h2>
      <div className="flex flex-wrap gap-2 items-end">
        <form action={A.suggestAssignAction}>{hidden()}<button className="btn-ghost">ارجاع خودکار بر اساس سمت کاری اعضا</button></form>
        <form action={A.assignAction} className="flex flex-wrap items-end gap-2">{hidden()}
          <div><label className="lbl">نقش</label><select name="role" className="inp w-44"><option value="">همه</option>{roles.map((r) => <option key={r}>{r}</option>)}</select></div>
          <div><label className="lbl">بخش</label><select name="sectionId" className="inp w-44"><option value="">همه</option>{info.sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></div>
          <div><label className="lbl">مجری</label><select name="assigneeId" className="inp w-40"><option value="">— بدون مجری —</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</select></div>
          <label className="text-sm flex items-center gap-1"><input type="checkbox" name="onlyUnassigned" value="1" defaultChecked /> فقط بدون مجری</label><button className="btn-ghost">ارجاع گروهی</button></form></div>
      <div className="flex flex-wrap gap-2"><form action={A.publishAction}>{hidden()}<button className="btn">انتشار همه برای مجریان</button></form><form action={A.unpublishAction}>{hidden()}<button className="btn-ghost">لغو انتشار همه</button></form></div>
      <form action={A.saveTemplateAction} className="flex flex-wrap items-end gap-2">{hidden()}<div><label className="lbl">ذخیره‌ی این چک‌لیست به عنوان قالب</label><input name="name" className="inp w-56" placeholder="نام قالب" required /></div>
        <div><label className="lbl">دسترسی</label><select name="visibility" className="inp w-40"><option value="FIRM">کل موسسه</option><option value="PRIVATE">فقط من</option></select></div><button className="btn-ghost">ذخیره قالب</button></form>
      <details><summary className="cursor-pointer text-sm text-brand">افزودن ماژول‌های دیگر از قالب‌ها</summary><div className="mt-3">{picker(A.addFromTemplatesAction, 'افزودن به چک‌لیست')}</div></details>
      <p className="text-xs text-slate-500">{LEGAL_NOTE}</p></div>

    <div className="space-y-6">{info.sections.map((sec, si) => { const its = info.items.filter((i) => i.sectionId === sec.id).sort((a, b) => a.sortOrder - b.sortOrder); return (
      <section key={sec.id} className="card">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <form action={A.renameSectionAction} className="flex gap-2 flex-1 min-w-60">{hidden({ id: sec.id })}<input name="title" defaultValue={sec.title} className="inp font-semibold" /><button className="btn-ghost">ذخیره</button></form>
          <span className="text-xs text-slate-500">{SECTION_KIND_LABELS[sec.kind] ?? sec.kind} — {fa(its.length)} آیتم</span>
          <form action={A.reorderSectionAction}>{hidden({ id: sec.id, dir: 'up' })}<button className="btn-ghost" disabled={si === 0} aria-label="بالا">▲</button></form>
          <form action={A.reorderSectionAction}>{hidden({ id: sec.id, dir: 'down' })}<button className="btn-ghost" disabled={si === info.sections.length - 1} aria-label="پایین">▼</button></form>
          <form action={A.deleteSectionAction}>{hidden({ id: sec.id })}<button className="btn-danger">حذف بخش</button></form></div>
        <Panels items={its.map((it, ii) => { const rs = it.riskMethod ? scoreItem(it.riskMethod, it.riskP, it.riskI, it.riskL) : null; const r = rs?.level ? `${RISK_LEVEL_LABELS[rs.level]} (${fa(rs.score)})` : null; return {
          key: it.id, label: (<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"><span className="font-medium flex-1 min-w-60">{it.code ? `${it.code} — ` : ''}{it.title}</span>
              <span className="text-slate-600">{it.role ?? 'بدون نقش'}</span><span className="text-slate-600">سطح {fa(it.controlLevel)}</span><span className="text-slate-600">روز {it.plannedDay ? fa(it.plannedDay) : '—'}</span>
              <span className="text-slate-600">مجری: {nameOf(it.assigneeId)}</span>{it.status === 'OUT_OF_CONTRACT' && <Pill>خارج از قرارداد</Pill>}{it.published ? <Pill color="green">منتشرشده</Pill> : <Pill>پیش‌نویس</Pill>}{visibleSet.has(it.id) && <Pill color="blue">دیده‌شدنی برای مشتری</Pill>}{r && <Pill color="red">ریسک: {r}</Pill>}</div>),
            children: (<div className="space-y-3">
              <form action={A.updateItemAction} className="grid gap-3 md:grid-cols-4">{hidden({ id: it.id })}
                <div className="md:col-span-4"><label className="lbl">شرح</label><input name="title" defaultValue={it.title} className="inp" /></div>
                <div><label className="lbl">نقش مسئول</label><input name="role" defaultValue={it.role ?? ''} className="inp" /></div>
                <div><label className="lbl">اولویت</label><select name="priority" defaultValue={it.priority ?? ''} className="inp"><option value="">—</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
                <div><label className="lbl">سطح کنترل (۱ تا ۳)</label><select name="controlLevel" defaultValue={String(it.controlLevel)} className="inp"><option value="1">۱ — بدون تأیید</option><option value="2">۲ — تأیید سرپرست</option><option value="3">۳ — تأیید سرپرست و مدیر</option></select></div>
                <div><label className="lbl">روز برنامه</label><input name="plannedDay" defaultValue={it.plannedDay ?? ''} className="inp" /></div>
                <div><label className="lbl">تاریخ دستی (جایگزین روز برنامه)</label><JalaliDateInput name="plannedDateOverride" defaultValue={it.plannedDateOverride ?? ''} className="inp" placeholder="1403/02/05" /></div>
                <div><label className="lbl">گروه وزنی</label><input name="weightGroup" defaultValue={it.weightGroup ?? ''} className="inp" /></div>
                <div className="md:col-span-2"><label className="lbl">مرجع قانونی (متن قالب بدون تغییر؛ در صورت نیاز ویرایش کنید)</label><input name="legalRef" defaultValue={it.legalRef ?? ''} className="inp" /></div>
                <div className="md:col-span-4"><button className="btn">ذخیره‌ی آیتم</button></div></form>
              <div className="flex flex-wrap gap-2 items-end">
                <form action={A.assignAction} className="flex gap-2 items-end">{hidden({ itemId: it.id })}<div><label className="lbl">مجری</label><select name="assigneeId" defaultValue={it.assigneeId ?? ''} className="inp w-44"><option value="">— بدون مجری —</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</select></div><button className="btn-ghost">ارجاع</button></form>
                <form action={A.outOfContractAction}>{hidden({ id: it.id, value: it.status === 'OUT_OF_CONTRACT' ? '0' : '1' })}<button className="btn-ghost">{it.status === 'OUT_OF_CONTRACT' ? 'بازگرداندن به قرارداد' : 'خارج از قرارداد'}</button></form>
                <form action={A.reorderItemAction}>{hidden({ id: it.id, dir: 'up' })}<button className="btn-ghost" disabled={ii === 0}>▲</button></form>
                <form action={A.reorderItemAction}>{hidden({ id: it.id, dir: 'down' })}<button className="btn-ghost" disabled={ii === its.length - 1}>▼</button></form>
                <form action={A.moveItemAction} className="flex gap-2 items-end">{hidden({ id: it.id })}<select name="toSectionId" className="inp w-40">{info.sections.filter((s) => s.id !== sec.id).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select><button className="btn-ghost">انتقال</button></form>
                <form action={setClientVisibleAction}>{hidden({ itemId: it.id, value: visibleSet.has(it.id) ? '0' : '1' })}<button className="btn-ghost">{visibleSet.has(it.id) ? 'پنهان‌کردن از مشتری' : 'نمایش برای مشتری'}</button></form>
                <form action={A.deleteItemAction}>{hidden({ id: it.id })}<button className="btn-danger">حذف آیتم</button></form></div>
              <form action={A.riskAction} className="flex flex-wrap gap-2 items-end border-t border-slate-100 pt-3">{hidden({ id: it.id })}
                <div><label className="lbl">روش امتیاز ریسک</label><select name="riskMethod" defaultValue={it.riskMethod ?? ''} className="inp w-56"><option value="">بدون ریسک</option><option value="SS125">احتمال×اثر×قابلیت کشف (حداکثر ۱۲۵)</option><option value="TAX100">احتمال×اثر×قابلیت کشف (مقیاس ۱۰۰)</option></select></div>
                {(['riskP', 'riskI', 'riskL'] as const).map((k, n) => <div key={k}><label className="lbl">{['احتمال', 'اثر', 'کشف'][n]} (۱–۵)</label><input name={k} defaultValue={it[k] ?? ''} className="inp w-20" /></div>)}<button className="btn-ghost">ثبت ریسک</button></form></div>) }; })} />
        <form action={A.addItemAction} className="mt-3 flex gap-2">{hidden({ sectionId: sec.id })}<input name="title" className="inp" placeholder="شرح آیتم جدید" required /><button className="btn-ghost whitespace-nowrap">افزودن آیتم</button></form></section>); })}
      <form action={A.addSectionAction} className="card flex gap-2">{hidden()}<input name="title" className="inp" placeholder="عنوان بخش جدید" required /><button className="btn-ghost whitespace-nowrap">افزودن بخش</button></form></div></>);
});
