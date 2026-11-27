import { JalaliDateInput } from '@/components/jalali-date-input';
import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, QcBadge, StatusBadge, fa, rial } from '@/components/ui';
import { DashboardView } from '@/components/dash';
import { loadProject } from '@/lib/dal/crm';
import { listTeams } from '@/lib/dal/admin';
import { projectDashboard } from '@/lib/dal/execution';
import { DOSSIER_LABELS, type DossierType } from '@/lib/labels';
import { registerSummary } from '@/lib/engine/register';
import { canDo } from '@/lib/dal/core';
import { QC_LABELS, STATUS_LABELS } from '@/lib/rules/constants';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { ItemsTable } from './items-table';
import { projectFinance } from '@/lib/dal/finance';
import { addPaymentAction, addMeetingAction, deleteMeetingAction, deletePaymentAction, saveConclusionAction, setFeeAction, updateProjectAction } from '../../actions';
import { conclusionForForm, listMeetings } from '@/lib/dal/project-report';
import { ConfirmButton } from '@/components/confirm-button';
import { projectTime } from '@/lib/dal/time';
import { suggestDocRequests } from '@/lib/dal/assistant';
import { createSuggestedRequestsAction } from '../../actions';
import { listSignatureRequests } from '@/lib/dal/signature';
import { SignPanel } from '@/components/sign-panel';
import { requestReportSignAction } from '../../actions';
import { compareWithPrevious } from '@/lib/dal/rollforward';
import { rollForwardAction } from '../../actions';
import { listUsers } from '@/lib/dal/admin';
import { hm } from '@/components/ui';
import { setAllocationAction, setBudgetAction } from '../../actions';

export default guarded(async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const info = await loadProject(ctx, id); const here = `/projects/${id}`;
  const signs = canDo(ctx, 'sign.request') && canDo(ctx, 'report.project') ? await listSignatureRequests(ctx, 'REPORT', id) : null;
  const sugg = canDo(ctx, 'ticket.manage') ? await suggestDocRequests(ctx, id) : null;
  const cmp = canDo(ctx, 'dashboard.view') ? await compareWithPrevious(ctx, id) : null;
  const tm = canDo(ctx, 'time.manage') ? await projectTime(ctx, id) : null;
  const staffList = tm ? (await listUsers(ctx)).filter((u) => u.active) : [];
  const dash = canDo(ctx, 'dashboard.view') ? (await projectDashboard(ctx, id)) : null;
  const teams = ctx.role === 'FIRM_MANAGER' ? (await listTeams(ctx)).filter((t) => t.active) : [];
  const reg = dash ? registerSummary(dash.items.map((i) => i.extra)) : null;
  const hasReg = !!reg && reg.risks + reg.findings + reg.actions > 0;
  const names: Record<string, string> = Object.fromEntries((dash?.workload ?? []).map((w) => [w.assigneeId ?? '', w.name]));
  const IDS = ['code', 'title', 'assignee', 'status', 'planned'];
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultPageSize: 50 });
  const itemRes = dash ? runTableQuery(dash.items, query, { code: { get: (i) => i.code }, title: { get: (i) => i.title }, assignee: { get: (i) => i.assigneeId ?? '', type: 'multiselect' }, status: { get: (i) => i.finalStatus, type: 'multiselect' }, planned: { get: (i) => i.plannedDate } }, (i) => `${i.code ?? ''} ${i.title}`) : null;
  const itemRows = (itemRes?.rows ?? []).map((i) => ({ id: i.id, code: i.code ?? '', title: i.title, published: !!i.published, assignee: i.assigneeId ? names[i.assigneeId] ?? '' : '', status: i.finalStatus ?? '', statusLabel: i.finalStatus ? STATUS_LABELS[i.finalStatus] : '—', qcLabel: i.qc ? QC_LABELS[i.qc] : '—', plannedText: i.plannedDate ? fa(i.plannedDate) : '—' }));
  const reportOk = canDo(ctx, 'report.project');
  const meetings = reportOk ? await listMeetings(ctx, id) : [];
  const concl = reportOk ? await conclusionForForm(ctx, id, sp.draft === '1') : null;
  const money = canDo(ctx, 'finance.manage') ? (await projectFinance(ctx, id)) : null;
  const { project: p, customer, dossier, team } = info;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">{fa(p.title)}</h1>
      <div className="text-sm text-slate-600">{customer.name} — {DOSSIER_LABELS[dossier.type as DossierType]} — سال {fa(p.year)} — شروع {p.startDate ? fa(p.startDate) : '—'} — تیم: {team?.name ?? 'تعیین نشده'}</div></div>
      <div className="flex gap-2">{canDo(ctx, 'fs.view') && <Link className="btn" href={`${here}/financials`}>صورت‌های مالی مشتری</Link>}
        {canDo(ctx, 'fs.view') && <Link className="btn" href={`${here}/reconcile`}>مغایرت‌گیری مودیان</Link>}
        {canDo(ctx, 'fs.view') && <Link className="btn" href={`${here}/tax-balance`}>تراز مالیاتی</Link>}
        {canDo(ctx, 'checklist.build') && <Link className="btn" href={`${here}/builder`}>چک‌لیست‌ساز</Link>}
        {canDo(ctx, 'checklist.export') && <a className="btn-ghost" href={`/api/export/${id}`}>خروجی اکسل</a>}
        {reportOk && <a className="btn-ghost" href="#report">گزارش رسیدگی (Word)</a>}</div></div><Flash sp={sp} />
    {ctx.role === 'FIRM_MANAGER' && <form action={updateProjectAction} className="card mb-6 flex flex-wrap items-end gap-3"><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} />
      <div className="flex-1 min-w-48"><label className="lbl">عنوان</label><input name="title" defaultValue={p.title} className="inp" /></div>
      <div><label className="lbl">تاریخ شروع (شمسی)</label><JalaliDateInput name="startDate" defaultValue={p.startDate ? fa(p.startDate) : ''} className="inp w-36" /></div>
      <div><label className="lbl">تیم پروژه</label><select name="teamId" defaultValue={p.teamId ?? ''} className="inp w-44"><option value="">— بدون تیم —</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <button className="btn">ذخیره</button></form>}
    {money && <div className="card mb-6"><h2 className="font-semibold mb-3">مالی پروژه <span className="text-xs font-normal text-slate-500">(فقط مدیر موسسه)</span></h2>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4 text-sm mb-4">
        <div><div className="text-slate-500">حق‌الزحمه‌ی قرارداد</div><b className="text-lg">{money.fee === null ? '—' : `${rial(money.fee)} ریال`}</b></div>
        <div><div className="text-slate-500">دریافتی تاکنون</div><b className="text-lg">{rial(money.received)} ریال</b></div>
        <div><div className="text-slate-500">مانده (مطالبات)</div><b className={`text-lg ${money.balance !== null && money.balance > 0 ? 'text-red-700' : ''}`}>{money.balance === null ? '—' : `${rial(money.balance)} ریال`}</b></div>
        <div><div className="text-slate-500">درصد وصول</div><b className="text-lg">{money.fee ? `${fa(Math.round((money.received / money.fee) * 100))}٪` : '—'}</b></div></div>
      <div className="grid gap-4 md:grid-cols-2">
        {money.feeFromContracts ? <div className="text-sm text-slate-600 self-end">حق‌الزحمه از جمع قراردادهای این پروژه محاسبه شده است — <Link className="text-brand hover:underline" href="/contracts">قراردادها</Link></div> : <form action={setFeeAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} />
          <div className="flex-1 min-w-40"><label className="lbl">حق‌الزحمه (ریال)</label><input name="fee" defaultValue={money.fee ?? ''} className="inp" inputMode="numeric" placeholder="مثلاً ۱۵۰۰۰۰۰۰۰" /></div><button className="btn-ghost">ذخیره</button></form>}
        <form action={addPaymentAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} />
          <div className="w-40"><label className="lbl">مبلغ دریافتی (ریال)</label><input name="amount" className="inp" inputMode="numeric" required /></div>
          <div className="w-32"><label className="lbl">تاریخ</label><JalaliDateInput name="date" className="inp" placeholder="1405/08/15" required /></div>
          <div className="w-32"><label className="lbl">روش</label><input name="method" className="inp" placeholder="کارت/چک/حواله" /></div>
          <div className="flex-1 min-w-32"><label className="lbl">توضیح</label><input name="note" className="inp" /></div><button className="btn">ثبت دریافتی</button></form></div>
      {money.payments.length > 0 && <div className="overflow-x-auto mt-4"><table className="w-full"><thead><tr><th className="th">تاریخ</th><th className="th">مبلغ (ریال)</th><th className="th">روش</th><th className="th">توضیح</th><th className="th"></th></tr></thead><tbody>
        {money.payments.map((x) => <tr key={x.id}><td className="td">{fa(x.paidDate)}</td><td className="td">{rial(x.amountRial)}</td><td className="td">{x.method ?? '—'}</td><td className="td">{x.note ?? '—'}</td>
          <td className="td"><form action={deletePaymentAction}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={here} /><button className="btn-danger" style={{ minHeight: 28 }}>حذف</button></form></td></tr>)}</tbody></table></div>}</div>}
    {dash ? <><DashboardView d={dash.dashboard} names={names} />
      {hasReg && reg && <div className="card mt-6"><h3 className="font-semibold mb-3">گزارش مدیریتی کاربرگ‌های ثبتی</h3>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-5 text-sm">
          <div><div className="text-slate-500">ریسک بحرانی</div><b className="text-lg">{fa(reg.criticalRisks)}</b></div>
          <div><div className="text-slate-500">یافته بحرانی</div><b className="text-lg">{fa(reg.criticalFindings)}</b></div>
          <div><div className="text-slate-500">یافته باز</div><b className="text-lg">{fa(reg.openFindings)}</b></div>
          <div><div className="text-slate-500">اقدام معوق</div><b className="text-lg">{fa(reg.overdueActions)}</b></div>
          <div><div className="text-slate-500">اقدامات تکمیل‌شده</div><b className="text-lg">{reg.actionsDonePct === null ? '—' : `${fa(reg.actionsDonePct)}٪`}</b></div></div>
        {reg.byDomain.length > 0 && <table className="w-full mt-4 text-sm"><thead><tr><th className="th">حوزه</th><th className="th">ریسک بحرانی</th><th className="th">یافته بحرانی</th><th className="th">یافته باز</th></tr></thead>
          <tbody>{reg.byDomain.map((d) => <tr key={d.domain}><td className="td">{d.domain}</td><td className="td">{fa(d.criticalRisks)}</td><td className="td">{fa(d.criticalFindings)}</td><td className="td">{fa(d.openFindings)}</td></tr>)}</tbody></table>}</div>}
      <h3 className="font-semibold mt-6 mb-2">آیتم‌های چک‌لیست</h3>
      {itemRes && <ItemsTable rows={itemRows} total={itemRes.total} query={{ ...query, page: itemRes.page }} statusOptions={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))} assigneeOptions={Object.entries(names).filter(([k]) => k).map(([value, label]) => ({ value, label }))} />}</>
      : <div className="card text-sm">برای کارهای خود از «کارتابل من» استفاده کنید.</div>}
    {sugg && <div id="assistant" className="card mt-8">
      <h2 className="font-semibold text-lg mb-1">دستیار: مدارک پیشنهادی برای درخواست از مشتری</h2>
      <p className="text-sm text-slate-600 mb-3">بر پایه‌ی نوع پرونده ({DOSSIER_LABELS[sugg.dossierType]}) فهرستی عمومی از مدارک رایج پیشنهاد شده است. موارد لازم را نگه دارید؛ با «ساخت درخواست‌ها» برای مشتری درخواست مدرک ساخته و به او اعلان داده می‌شود. این فهرست قاعده‌محور است و جای قضاوت حرفه‌ای شما را نمی‌گیرد.</p>
      <form action={createSuggestedRequestsAction}><input type="hidden" name="projectId" value={id} />
        <div className="grid gap-2 md:grid-cols-2 mb-3">{sugg.items.map((i) => <label key={i.key} className="text-sm flex items-start gap-2 border rounded-lg p-2"><input type="checkbox" name="key" value={i.key} defaultChecked={!i.requested} disabled={i.requested} className="mt-1" />
          <span><b>{i.title}</b>{i.requested && <span className="text-green-700 text-xs"> — قبلاً خواسته شده</span>}{i.description && <span className="block text-xs text-slate-500">{i.description}</span>}</span></label>)}</div>
        <div className="flex flex-wrap items-end gap-3"><div><label className="lbl">مهلت ارسال (اختیاری)</label><JalaliDateInput name="dueDate" className="inp w-36" /></div><button className="btn">ساخت درخواست‌ها برای مشتری</button></div></form></div>}
    {signs && <div id="sign" className="card mt-8">
      <h2 className="font-semibold text-lg mb-1">تأیید گزارش توسط مشتری (کد یکبارمصرف)</h2>
      <p className="text-sm text-slate-600 mb-3">نسخه‌ی مشتریِ گزارش همین لحظه ثابت می‌شود و برای تأیید به امضاکننده فرستاده می‌شود؛ هر تغییر بعدی گزارش، همان نسخه‌ی تأییدشده را عوض نمی‌کند.</p>
      <SignPanel action={requestReportSignAction} hidden={{ projectId: id }} back={`${here}`} rows={signs} token={sp.sign} emailed={sp.emailed === '1'} base={(process.env.APP_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, '')} />
    </div>}
    {cmp && <div id="compare" className="card mt-8">
      <h2 className="font-semibold text-lg mb-2">مقایسه با سال {fa(cmp.prevYear)}</h2>
      <div className="grid gap-3 sm:grid-cols-4 mb-3 text-sm">
        <div><div className="text-slate-500">مغایرت تکراری</div><b className={cmp.repeated ? 'text-red-700' : ''}>{fa(cmp.repeated)}</b></div>
        <div><div className="text-slate-500">مغایرت تازه</div><b>{fa(cmp.fresh)}</b></div>
        <div><div className="text-slate-500">رفع‌شده نسبت به سال قبل</div><b className="text-green-700">{fa(cmp.resolved)}</b></div>
        <div><div className="text-slate-500">آیتم انجام‌شده (امسال / پارسال)</div><b>{fa(cmp.doneNow)} از {fa(cmp.totalNow)} / {fa(cmp.doneBefore)} از {fa(cmp.totalBefore)}</b></div></div>
      {cmp.rows.length === 0 ? <p className="text-sm text-slate-500">مورد قابل مقایسه‌ای (مغایرت یا رفع مغایرت) نیست.</p> :
      <table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">آیتم</th><th className="p-2">وضعیت</th><th className="p-2">سال قبل</th><th className="p-2">امسال</th></tr></thead><tbody>
        {cmp.rows.map((r) => <tr key={r.key} className="border-t"><td className="p-2">{r.code ? `${fa(r.code)} — ` : ''}{r.title}</td>
          <td className="p-2">{r.change === 'REPEATED' ? <span className="text-red-700">تکراری</span> : r.change === 'NEW' ? <span className="text-amber-700">تازه</span> : <span className="text-green-700">رفع شد</span>}</td>
          <td className="p-2">{r.prev.mismatch !== 'NONE' ? `مغایرت ${r.prev.mismatch === 'MAJOR' ? 'مهم' : 'جزئی'}` : '—'}{r.prev.amountRial ? ` (${rial(r.prev.amountRial)})` : ''}</td>
          <td className="p-2">{r.cur.mismatch !== 'NONE' ? `مغایرت ${r.cur.mismatch === 'MAJOR' ? 'مهم' : 'جزئی'}` : '—'}{r.cur.amountRial ? ` (${rial(r.cur.amountRial)})` : ''}</td></tr>)}</tbody></table>}
    </div>}
    {canDo(ctx, 'project.write') && <div id="rollforward" className="card mt-8">
      <h2 className="font-semibold text-lg mb-1">انتقال به سال بعد</h2>
      <p className="text-sm text-slate-600 mb-3">پروژه‌ی سال بعدِ همین پرونده را با همان تیم می‌سازد و چک‌لیست را با وضعیت صفر کپی می‌کند (مدارک، مبلغ‌ها، یادداشت‌ها و تأییدها منتقل نمی‌شود). بودجه‌ی ساعت و برنامه‌ریزی نیروها کپی می‌شود؛ حق‌الزحمه نه (قرارداد جدید).</p>
      <form action={rollForwardAction} className="flex flex-wrap gap-3 items-end"><input type="hidden" name="projectId" value={id} />
        <div><label className="lbl">سال جدید</label><input name="year" dir="ltr" className="inp w-24" defaultValue={String(p.year + 1)} /></div>
        <div><label className="lbl">تاریخ شروع</label><JalaliDateInput name="startDate" defaultValue={fa(`${p.year + 1}/01/01`)} className="inp w-36" /></div>
        <label className="text-sm flex items-center gap-1 pb-2"><input type="checkbox" name="keepAssignees" value="1" defaultChecked /> مسئول‌ها حفظ شوند</label>
        <button className="btn">ساخت پروژه‌ی سال بعد</button></form></div>}
    {tm && <div id="time" className="card mt-8">
      <h2 className="font-semibold text-lg mb-2">زمان و بودجه</h2>
      <div className="grid gap-3 sm:grid-cols-3 mb-4 text-sm">
        <div><div className="text-slate-500">بودجه‌ی ساعت</div><b>{hm(tm.budgetMinutes)}</b></div>
        <div><div className="text-slate-500">ساعت ثبت‌شده تا امروز</div><b className={tm.overBudget ? 'text-red-700' : ''}>{hm(tm.actualMinutes)}{tm.overBudget ? ' (بیش از بودجه)' : ''}</b></div>
        <div><div className="text-slate-500">جمع ساعت برنامه‌ریزی‌شده برای نیروها</div><b>{hm(tm.plannedMinutes)}</b></div></div>
      <form action={setBudgetAction} className="flex flex-wrap gap-2 items-end mb-4"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={`${here}#time`} />
        <div><label className="lbl">بودجه‌ی ساعت پروژه</label><input name="hours" dir="ltr" className="inp w-28" defaultValue={tm.budgetMinutes ? String(tm.budgetMinutes / 60) : ''} /></div><button className="btn-ghost">ذخیره‌ی بودجه</button></form>
      <h3 className="font-semibold mb-2">سهم هر نفر</h3>
      <table className="w-full text-sm mb-3"><thead><tr className="text-right text-slate-500"><th className="p-2">نام</th><th className="p-2">برنامه‌ریزی‌شده</th><th className="p-2">ثبت‌شده</th>{tm.people.some((x) => x.costRial !== null) && <th className="p-2">هزینه (ریال)</th>}</tr></thead><tbody>
        {tm.people.length === 0 && <tr><td colSpan={4} className="p-2 text-slate-500">هنوز برنامه‌ریزی یا ثبتی نیست.</td></tr>}
        {tm.people.map((x) => <tr key={x.userId} className="border-t"><td className="p-2">{x.name}</td><td className="p-2">{hm(x.plannedMinutes)}</td><td className={`p-2 ${x.plannedMinutes > 0 && x.actualMinutes > x.plannedMinutes ? 'text-red-700' : ''}`}>{hm(x.actualMinutes)}</td>{x.costRial !== null && <td className="p-2">{rial(x.costRial)}</td>}</tr>)}</tbody></table>
      <form action={setAllocationAction} className="flex flex-wrap gap-2 items-end"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={`${here}#time`} />
        <div><label className="lbl">برنامه‌ریزی ساعت برای</label><select name="userId" className="inp">{staffList.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></div>
        <div><label className="lbl">ساعت (خالی = حذف)</label><input name="hours" dir="ltr" className="inp w-28" /></div><button className="btn-ghost">ذخیره</button></form>
      <p className="mt-3 text-sm"><Link className="text-brand hover:underline" href={`/time?project=${id}`}>ثبت ساعت کار خودم روی این پروژه ←</Link></p>
    </div>}
    {reportOk && concl && <div id="report" className="card mt-8">
      <h2 className="font-semibold text-lg mb-1">گزارش رسیدگی (Word)</h2>
      <p className="text-sm text-slate-600 mb-3">گزارش کامل رسیدگی همین پروژه: خلاصه‌ی مدیریتی، نتایج چک‌لیست، مغایرت‌ها و اقدام اصلاحی، تراز و صورت‌های مالی، نتیجه‌گیری و جای امضا. <b>نسخه‌ی مشتری</b> بدون یادداشت‌ها و جلسات داخلی است؛ <b>نسخه‌ی داخلی</b> نظر رسیدگی‌کنندگان، وضعیت تأییدها، ایرادهای صورت مالی، ریسک‌ها و خلاصه‌ی جلسات را هم دارد.</p>
      <div className="flex flex-wrap gap-2 mb-5"><a className="btn" href={`/api/projects/${id}/report?type=client`}>دانلود نسخه‌ی مشتری</a><a className="btn-ghost" href={`/api/projects/${id}/report?type=internal`}>دانلود نسخه‌ی داخلی</a></div>
      <form action={saveConclusionAction} className="mb-6"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={`${here}#report`} />
        <label className="lbl">نتیجه‌گیری گزارش</label>
        <textarea name="conclusion" rows={9} className="inp" defaultValue={concl.text} />
        <p className="text-xs text-slate-500 mt-1">{concl.saved ? 'این متن ذخیره شده و در هر دو نسخه‌ی گزارش می‌آید.' : 'این متن پیش‌نویس خودکار از روی یافته‌هاست و هنوز ذخیره نشده. آن را بازبینی و ویرایش کنید، سپس «ذخیره» بزنید؛ اظهارنظر حرفه‌ای نهایی با شماست.'}</p>
        <div className="flex gap-2 mt-2"><button className="btn">ذخیره‌ی نتیجه‌گیری</button><a className="btn-ghost" href={`${here}?draft=1#report`}>ساخت دوباره‌ی پیش‌نویس از یافته‌ها</a></div></form>
      <h3 className="font-semibold mb-2">خلاصه‌ی جلسات پرونده <span className="text-xs font-normal text-slate-500">(فقط در نسخه‌ی داخلی می‌آید)</span></h3>
      {meetings.length === 0 ? <p className="text-sm text-slate-500 mb-3">جلسه‌ای ثبت نشده است.</p> : <div className="grid gap-3 mb-4">{meetings.map((m) => <div key={m.id} className="border rounded-lg p-3 text-sm">
        <div className="flex justify-between gap-2"><b>{fa(m.date)} — {m.title}</b>{(ctx.role === 'FIRM_MANAGER' || m.authorId === ctx.userId) && <form action={deleteMeetingAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={`${here}#report`} /><ConfirmButton msg="این جلسه حذف شود؟">حذف</ConfirmButton></form>}</div>
        {m.attendees && <div className="text-slate-500">حاضران: {m.attendees}</div>}
        <div className="whitespace-pre-wrap mt-1">{m.summary}</div>
        {m.decisions && <div className="mt-1"><b>تصمیم‌ها:</b> <span className="whitespace-pre-wrap">{m.decisions}</span></div>}
        <div className="text-xs text-slate-400 mt-1">ثبت‌کننده: {m.author}</div></div>)}</div>}
      {canDo(ctx, 'meeting.write') && <form action={addMeetingAction} className="grid gap-3 md:grid-cols-3"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={`${here}#report`} />
        <div><label className="lbl">تاریخ جلسه (شمسی)</label><JalaliDateInput name="date" className="inp" placeholder="1405/08/28" required /></div>
        <div><label className="lbl">عنوان جلسه</label><input name="title" className="inp" required placeholder="مثلاً جلسه‌ی بررسی مغایرت‌های مالیاتی" /></div>
        <div><label className="lbl">حاضران</label><input name="attendees" className="inp" placeholder="اسامی حاضران" /></div>
        <div className="md:col-span-3"><label className="lbl">خلاصه‌ی جلسه</label><textarea name="summary" rows={4} className="inp" required /></div>
        <div className="md:col-span-3"><label className="lbl">تصمیم‌ها و اقدامات (اختیاری)</label><textarea name="decisions" rows={2} className="inp" /></div>
        <div><button className="btn">ثبت جلسه</button></div></form>}
    </div>}
</>);
});
