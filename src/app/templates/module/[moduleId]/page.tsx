import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { AttachEditor, AttachLinks, parseAtt } from '@/components/guide';
import { getModule } from '@/lib/dal/templates';
import { LEGAL_NOTE, SECTION_KIND_LABELS } from '@/lib/labels';
import { canDo } from '@/lib/dal/core';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { TemplateItemsTable } from './items-table';
import { addCustomItemAction, addGuideFileAction, removeGuideFileAction, updateCustomModuleAction } from '../../../actions';

export default guarded(async function ModulePage({ params, searchParams }: { params: Promise<{ moduleId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { moduleId } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const g = await getModule(ctx, moduleId, sp.q);
  const custom = g.set.params.custom === true; const edit = custom && canDo(ctx, 'template.manage');
  const IDS = ['code', 'title', 'kind', 'legalRef'];
  const query = parseTableQuery({ ...sp, q: undefined }, { sortable: IDS, filterable: IDS, defaultPageSize: 50 });
  const wpCount = (x: string | unknown) => { try { return fa(JSON.parse(String(x ?? '[]')).length || '—'); } catch { return '—'; } };
  const res = runTableQuery(g.items, query, { code: { get: (i) => i.code }, title: { get: (i) => i.title }, kind: { get: (i) => SECTION_KIND_LABELS[i.sectionKind] ?? i.sectionKind }, legalRef: { get: (i) => i.legalRef } });
  const rows = res.rows.map((i) => ({ id: i.id, code: i.code ?? '', title: i.title, kind: SECTION_KIND_LABELS[i.sectionKind] ?? i.sectionKind, level: fa(i.controlLevel), legalRef: i.legalRef ?? '',
    ins: `${i.extra._ins ? '✔' : '—'}${parseAtt(i.extra._att).length ? ` 📎${fa(parseAtt(i.extra._att).length)}` : ''}`, wp: wpCount(i.extra._wp) }));
  const here = `/templates/module/${moduleId}`;
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">{g.module.code} — {g.module.title}</h1><Link href={`/templates/${g.set.id}`} className="btn-ghost">بازگشت</Link></div><Flash sp={sp} />
    {!custom && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">{LEGAL_NOTE}</div>}
    {!custom && g.module.purpose && <p className="text-sm mb-2"><b>هدف:</b> {g.module.purpose}</p>}{!custom && g.module.legalBasis && <p className="text-sm mb-4"><b>مبنای قانونی (عین فایل مرجع):</b> {g.module.legalBasis}</p>}
    {custom && !edit && <div className="card mb-4 text-sm">{g.module.procedure ? <p className="whitespace-pre-line"><b>دستورالعمل بخش:</b> {g.module.procedure}</p> : <span className="text-slate-500">دستورالعمل بخش ثبت نشده است.</span>}<AttachLinks list={parseAtt(g.module.sources)} /></div>}
    {edit && <div className="card mb-4 space-y-4"><form action={updateCustomModuleAction} className="grid gap-3"><input type="hidden" name="id" value={g.module.id} /><h2 className="font-semibold">مشخصات و دستورالعمل بخش</h2>
      <label className="text-sm">عنوان بخش<input name="title" required defaultValue={g.module.title} className="inp mt-1" /></label>
      <label className="text-sm">دستورالعمل کلی بخش (برای همه‌ی آیتم‌های این بخش نمایش داده می‌شود)<textarea name="instructions" rows={4} defaultValue={g.module.procedure ?? ''} className="inp mt-1" /></label>
      <div><button className="btn">ذخیره</button></div></form>
      <AttachEditor list={parseAtt(g.module.sources)} kind="module" id={g.module.id} back={here} add={addGuideFileAction} remove={removeGuideFileAction} /></div>}
    <form className="mb-4 flex gap-2"><input name="q" defaultValue={sp.q} placeholder="جستجو در این ماژول" className="inp max-w-md" /><button className="btn-ghost">جستجو</button></form>
    <div className="mb-4"><TemplateItemsTable rows={rows} total={res.total} query={{ ...query, page: res.page }} custom={custom} edit={edit} extraParams={{ q: sp.q }} /></div>
    {edit && <form action={addCustomItemAction} className="card grid gap-3 md:grid-cols-2"><input type="hidden" name="moduleId" value={g.module.id} /><h2 className="font-semibold md:col-span-2">افزودن آیتم</h2>
      <label className="text-sm md:col-span-2">عنوان آیتم (شرح کار)<input name="title" required maxLength={500} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">توضیح (اختیاری)<textarea name="subtitle" rows={2} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">دستورالعمل برای کارمند: چطور این آیتم انجام شود؟<textarea name="instruction" rows={4} className="inp mt-1" /></label>
      <label className="text-sm">نقش مسئول (اختیاری)<input name="role" maxLength={80} className="inp mt-1" /></label>
      <label className="text-sm">اولویت (اختیاری)<input name="priority" maxLength={40} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">مرجع (اختیاری)<input name="legalRef" maxLength={500} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">ستون‌های ورودی دلخواه (هر خط یک ستون؛ برای فهرست انتخابی: <code>نتیجه | قبول، رد، نامربوط</code>)<textarea name="columns" rows={3} className="inp mt-1" placeholder={'پاسخ\nشماره مدرک\nنتیجه | قبول، رد'} /></label>
      <div className="md:col-span-2 text-xs text-slate-500">پس از ساخت آیتم، می‌توانید از «ویرایش» برایش فایل پیوست هم بگذارید.</div>
      <div className="md:col-span-2"><button className="btn">افزودن آیتم</button></div></form>}</>);
});
