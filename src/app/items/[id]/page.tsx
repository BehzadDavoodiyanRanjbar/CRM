import { JalaliDateInput } from '@/components/jalali-date-input';
import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial } from '@/components/ui';
import { PageTabs, QcText, StatusTag } from '@/components/blocks';
import { getItem } from '@/lib/dal/execution';
import { DOCS_LABELS, INPUT_STATUSES, MISMATCH_LABELS, STATUS_LABELS } from '@/lib/rules/constants';
import { wpDefsOf } from '@/lib/engine/execute';
import { calcText, computedRows, regDefOf, regRowsOf } from '@/lib/engine/register';
import { approveAction, executeAction, saveRegisterAction, uploadEvidenceAction } from '../../actions';
import { GuideBox } from '@/components/guide';

export default guarded(async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const { item: i, files, events, projectId } = await getItem(ctx, id); const here = `/items/${id}`;
  const wp = wpDefsOf(i.extra);
  const reg = regDefOf(i.extra);
  const info: { l: string; v: string }[] = (() => { try { const v = JSON.parse(String(i.extra._info ?? '[]')); return Array.isArray(v) ? v : []; } catch { return []; } })();
  const regRows = reg ? computedRows(reg, regRowsOf(i.extra)) : [];
  const locked = i.status === 'OUT_OF_CONTRACT' && ctx.role === 'STAFF';
  const sup = ctx.role === 'SUPERVISOR' || ctx.role === 'FIRM_MANAGER'; const mgr = ctx.role === 'FIRM_MANAGER';
  const ap = (level: 'SUPERVISOR' | 'MANAGER', on: boolean, label: string, danger?: boolean) => (
    <form action={approveAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="level" value={level} /><input type="hidden" name="on" value={on ? '1' : '0'} /><button className={danger ? 'btn-danger' : 'btn'}>{label}</button></form>);
  return wrap(<>
    <div className="flex items-center justify-between mb-4"><h1 className="text-xl font-bold">{i.code ? `${i.code} — ` : ''}{i.title}</h1><Link className="btn-ghost" href={ctx.role === 'STAFF' ? '/inbox' : `/projects/${projectId}`}>بازگشت</Link></div><Flash sp={sp} />
    <GuideBox extra={i.extra} />
    <div className="grid gap-4 md:grid-cols-3 mb-6">
      <div className="card md:col-span-2 space-y-2 text-sm"><div className="flex flex-wrap gap-4"><span>نقش: {i.role ?? '—'}</span><span>اولویت: {i.priority ?? '—'}</span><span>سطح کنترل: {fa(i.controlLevel)}</span><span>گروه: {i.weightGroup ?? '—'}</span>{info.map((x) => <span key={x.l}>{x.l}: {x.v}</span>)}</div>
        {i.subtitle && <p className="whitespace-pre-line">{i.subtitle}</p>}{i.legalRef && <p className="text-slate-700"><b>مرجع قانونی:</b> {i.legalRef}<span className="block text-xs text-slate-500">مراجع قانونی باید با آخرین مقررات تطبیق داده شود</span></p>}</div>
      <div className="card space-y-2 text-sm"><div>وضعیت: <StatusTag s={i.finalStatus} /></div><div>کنترل کیفیت: <QcText q={i.qc} /></div><div>تاریخ برنامه: {i.plannedDate ? fa(i.plannedDate) : '—'}</div><div>تأخیر: {i.lateDays ? `${fa(i.lateDays)} روز` : '—'}</div>
        <div>تأیید سرپرست: {i.supervisorApproval === 'APPROVED' ? '✔' : '—'} / تأیید مدیر: {i.managerApproval === 'APPROVED' ? '✔' : '—'}</div></div></div>

    <PageTabs items={[
      { key: 'run', label: 'اجرا و ثبت', children: <>    <form action={executeAction} className="card mb-6 grid gap-3 md:grid-cols-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} />
      <div><label className="lbl">وضعیت</label><select name="status" defaultValue={i.status} className="inp" disabled={locked}>{INPUT_STATUSES.filter((s) => s !== 'OUT_OF_CONTRACT' || sup).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></div>
      <div><label className="lbl">درصد پیشرفت</label><input name="progress" defaultValue={i.progress} className="inp" /></div>
      <div><label className="lbl">تاریخ انجام (شمسی)</label><JalaliDateInput name="doneDate" defaultValue={i.doneDate ?? ''} className="inp" placeholder="1403/02/05" /></div>
      <div><label className="lbl">مستندات</label><select name="docs" defaultValue={i.docs ?? ''} className="inp"><option value="">—</option>{(['COMPLETE', 'INCOMPLETE'] as const).map((d) => <option key={d} value={d}>{DOCS_LABELS[d]}</option>)}</select></div>
      <div><label className="lbl">مغایرت</label><select name="mismatch" defaultValue={i.mismatch} className="inp">{(['NONE', 'MINOR', 'MAJOR'] as const).map((m) => <option key={m} value={m}>{MISMATCH_LABELS[m]}</option>)}</select></div>
      <div><label className="lbl">مبلغ مرتبط (ریال){i.amountRial ? ` — ${rial(i.amountRial)}` : ''}</label><input name="amountRial" defaultValue={i.amountRial ?? ''} className="inp" /></div>
      <div className="md:col-span-2"><label className="lbl">اقدام اصلاحی</label><input name="correctiveAction" defaultValue={i.correctiveAction ?? ''} className="inp" /></div>
      {wp.length > 0 && <div className="md:col-span-4 border-t pt-3"><h2 className="font-semibold mb-2">کاربرگ (ثبت پاسخ و نتیجه آزمون)</h2>
        <div className="grid gap-3 md:grid-cols-3">{wp.map((d) => { const v = String(i.extra[`wp:${d.k}`] ?? ''); return (
          <div key={d.k}><label className="lbl">{d.l}</label>
            {d.o ? <select name={`wp:${d.k}`} defaultValue={v} className="inp" disabled={locked}><option value="">—</option>{d.o.map((o) => <option key={o} value={o}>{o}</option>)}</select>
              : <input name={`wp:${d.k}`} defaultValue={v} className="inp" disabled={locked} placeholder={/مأخذ/.test(d.l) ? '[نیازمند تکمیل]' : ''} />}</div>); })}</div></div>}
      <div className="md:col-span-4"><label className="lbl">توضیحات</label><textarea name="notes" defaultValue={i.notes ?? ''} className="inp" rows={2} /></div>
      <div className="md:col-span-4"><button className="btn" disabled={locked}>ذخیره</button><span className="ms-3 text-xs text-slate-500">با تغییر اطلاعات یک آیتم تأییدشده، تأییدها دوباره صفر می‌شود.</span></div></form>


    {reg && <form action={saveRegisterAction} className="card mb-6"><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} />
      <h2 className="font-semibold mb-1">جدول ثبت ({fa(regRows.length)} ردیف)</h2>
      <p className="text-xs text-slate-500 mb-3">ستون‌های خاکستری خودکار محاسبه می‌شوند. ردیف‌های خالی ذخیره نمی‌شوند. برای حذف یک ردیف همه‌ی خانه‌هایش را پاک کنید. بعد از هر ذخیره، سه ردیف خالی تازه اضافه می‌شود.{reg.score ? ` امتیاز ریسک = احتمال × اثر؛ تا ${fa(reg.score.low)} «کم»، تا ${fa(reg.score.medium)} «متوسط»، بیشتر «بحرانی».` : ''}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>
        <th className="th">#</th>{reg.codePrefix && <th className="th">{reg.codeLabel ?? 'کد'}</th>}{reg.cols.map((c) => <th key={c.k} className="th whitespace-nowrap">{c.l}</th>)}{reg.score && <><th className="th">{reg.score.label}</th><th className="th">{reg.score.levelLabel}</th></>}</tr></thead>
        <tbody>{[...regRows, ...Array.from({ length: 3 }, () => null)].map((r, n) => (<tr key={n}>
          <td className="td">{fa(n + 1)}</td>{reg.codePrefix && <td className="td whitespace-nowrap">{r?.code ?? ''}</td>}
          {reg.cols.map((c) => { const v = r?.values[c.k] ?? ''; const nm = `reg:${n}:${c.k}`; if (c.t === 'calc') return <td key={c.k} className="td whitespace-nowrap bg-slate-50 text-slate-700">{fa(calcText(c, r?.calc[c.k]))}</td>; return (<td key={c.k} className="td">
            {c.t === 'select' ? <select name={nm} defaultValue={v} className="inp min-w-28"><option value="">—</option>{(c.o ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
              : c.t === 'date' ? <JalaliDateInput name={nm} defaultValue={v} className="inp min-w-36" placeholder="1403/02/05" /> : <input name={nm} defaultValue={v} className={`inp ${c.t === 'text' ? 'min-w-48' : 'min-w-24'}`} placeholder={c.t === 'n15' ? '۱ تا ۵' : c.t === 'pct' ? '۰ تا ۱۰۰' : c.t === 'dec' ? 'عدد' : ''} />}</td>); })}
          {reg.score && <><td className="td">{r?.score ? fa(Number(r.score)) : ''}</td><td className="td">{r?.level ?? ''}</td></>}</tr>))}</tbody></table></div>
      <div className="mt-3"><button className="btn" disabled={locked}>ذخیره‌ی جدول</button></div></form>}

    {(sup) && i.status === 'DONE' && <div className="card mb-6 flex flex-wrap gap-2 items-center"><b className="text-sm">تأیید کنترل کیفیت:</b>
      {i.controlLevel >= 2 && (i.supervisorApproval === 'APPROVED' ? ap('SUPERVISOR', false, 'لغو تأیید سرپرست', true) : ap('SUPERVISOR', true, 'تأیید سرپرست'))}
      {mgr && i.controlLevel >= 3 && (i.managerApproval === 'APPROVED' ? ap('MANAGER', false, 'لغو تأیید مدیر', true) : ap('MANAGER', true, 'تأیید مدیر'))}
      {i.controlLevel < 2 && <span className="text-sm text-slate-600">این آیتم سطح ۱ است و نیاز به تأیید ندارد.</span>}</div>}

</> },
      { key: 'files', label: `مدارک و سوابق (${fa(files.length)})`, children: <>    <div className="grid gap-4 md:grid-cols-2">
      <div className="card"><h2 className="font-semibold mb-3">مدارک و پیوست‌ها</h2><ul className="text-sm space-y-1 mb-3">{files.length === 0 && <li className="text-slate-500">فایلی ثبت نشده است.</li>}{files.map((f) => <li key={f.id}><a className="text-brand hover:underline" href={`/api/evidence/${f.id}`}>{f.name}</a> <span className="text-slate-500">({fa(Math.ceil(f.size / 1024))} کیلوبایت)</span></li>)}</ul>
        <form action={uploadEvidenceAction} className="flex gap-2 items-end"><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} /><input type="file" name="file" className="inp" required /><button className="btn-ghost whitespace-nowrap">بارگذاری</button></form><p className="text-xs text-slate-500 mt-1">حداکثر ۱۰ مگابایت</p></div>
      <div className="card"><h2 className="font-semibold mb-3">سوابق</h2><ul className="text-sm space-y-1">{events.length === 0 && <li className="text-slate-500">—</li>}{[...events].reverse().map((e) => <li key={e.id}>{e.by ?? '—'} — {e.action}{e.detail ? ` (${e.detail})` : ''}</li>)}</ul></div></div></> },
    ]} /></>);
});
