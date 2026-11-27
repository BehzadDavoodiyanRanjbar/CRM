import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { canDo } from '@/lib/dal/core';
import { taxBalanceResult } from '@/lib/dal/tax-balance';
import { ACC_TYPES, ACC_TYPE_LABELS } from '@/lib/tax/engine';
import { addManualAction, removeManualAction, saveAdjustmentsAction, saveClassificationAction, updateTaxParamsAction } from '../../../../tax-actions';

const SHOW = 400;
const TABS: [string, string][] = [['pl', 'درآمد، هزینه و نامشخص'], ['unknown', 'فقط نامشخص'], ['all', 'همه‌ی حساب‌ها']];

const Row = ({ n, label, v, bold, note }: { n?: number; label: string; v: string; bold?: boolean; note?: string }) => (
  <tr className={bold ? 'font-semibold bg-slate-50' : ''}><td className="td w-10 text-slate-400">{n ? fa(n) : ''}</td><td className="td">{label}{note && <div className="text-xs font-normal text-slate-500">{note}</div>}</td><td className="td" dir="ltr" style={{ textAlign: 'left' }}>{v}</td></tr>
);

export default guarded(async function TaxBalance({ params, searchParams }: { params: Promise<{ id: string; rid: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id, rid } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const d = await taxBalanceResult(ctx, id, rid); const r = d.result; const edit = canDo(ctx, 'fs.manage');
  const tab = TABS.some((t) => t[0] === sp.tab) ? sp.tab! : 'pl';
  const shown = r.lines.filter((l) => tab === 'all' || (tab === 'unknown' ? l.type === 'UNKNOWN' : ['INCOME', 'EXPENSE', 'UNKNOWN'].includes(l.type)));
  const auto = r.adjustments.filter((a) => !a.manual), manual = r.adjustments.filter((a) => a.manual);
  const hid = (<><input type="hidden" name="projectId" value={id} /><input type="hidden" name="id" value={rid} /></>);
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">{d.title}</h1>
      <div className="text-sm text-slate-600">{d.customer} — {fa(d.projectName)} — سال {fa(d.year)}{d.statement ? ` — تراز آزمایشی ${fa(d.statement.periodEnd)}` : ''}</div></div>
      <div className="flex gap-2"><a className="btn" href={`/api/projects/${id}/tax-balance/${rid}/export`}>دانلود گزارش اکسل</a><Link className="btn-ghost" href={`/projects/${id}/tax-balance`}>بازگشت</Link></div></div>
    <Flash sp={sp} />
    {r.warnings.length > 0 && <div className="card mb-4 border-amber-300 bg-amber-50 text-sm"><b>هشدارها</b><ul className="list-disc pr-5 mt-1">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}

    <div className="card mb-6 overflow-x-auto"><h2 className="font-semibold mb-2">محاسبه‌ی مالیات (ریال)</h2>
      <table className="w-full"><tbody>
        <Row n={1} label="جمع درآمدها" v={rial(r.totalIncome)} />
        <Row n={2} label="جمع هزینه‌ها و بهای تمام‌شده" v={rial(r.totalExpense)} />
        <Row n={3} label="سود (زیان) قبل از مالیات طبق تراز آزمایشی" v={rial(r.profit)} bold note="= ردیف ۱ − ردیف ۲" />
        <Row n={4} label="(+) تعدیلات افزایشی" v={rial(r.addTotal)} />
        <Row n={5} label="(−) تعدیلات کاهشی (به‌جز استهلاک مالیاتی)" v={rial(r.subTotal - r.taxDepreciation)} />
        <Row n={6} label="(−) استهلاک مالیاتی قابل قبول" v={rial(r.taxDepreciation)} />
        <Row n={7} label="سود (زیان) قبل از کسر زیان سنواتی" v={rial(r.beforeLoss)} bold />
        <Row n={8} label="(−) زیان سنواتی استفاده‌شده" v={rial(r.lossUsed)} />
        <Row n={9} label="درآمد مشمول مالیات" v={rial(r.taxable)} bold />
        <Row n={10} label={`مالیات متعلقه (نرخ ${fa(r.params.rateBp / 100)}٪)`} v={rial(r.tax)} />
        <Row n={11} label="(−) علی‌الحساب و مالیات‌های کسرشده" v={rial(Math.max(r.params.withheld, 0))} />
        <Row n={12} label={r.payable >= 0 ? 'مالیات قابل پرداخت' : 'مازاد پرداختی'} v={rial(Math.abs(r.payable))} bold />
        {r.yearLoss > 0 && <Row label="زیان سال جاری قابل انتقال" v={rial(r.yearLoss)} />}
      </tbody></table>
      <p className="text-xs text-slate-500 mt-2">نتیجه‌ی کمکی است و جایگزین اظهارنامه نیست. نرخ، سقف‌ها و معافیت‌ها را با آخرین مقررات کنترل کنید؛ در موارد حساس به حسابدار رسمی یا وکیل مالیاتی مراجعه شود.</p></div>

    {edit && <form action={updateTaxParamsAction} className="card mb-6 grid gap-3 md:grid-cols-4">{hid}
      <h2 className="font-semibold md:col-span-4">تنظیمات محاسبه</h2>
      <label className="text-sm md:col-span-4">عنوان<input name="title" defaultValue={d.title} maxLength={200} className="inp mt-1" /></label>
      <label className="text-sm">نرخ مالیات (٪)<input name="ratePct" dir="ltr" defaultValue={r.params.rateBp / 100} className="inp mt-1" /></label>
      <label className="text-sm">زیان سنواتی قابل انتقال<input name="lossCarried" dir="ltr" defaultValue={r.params.lossCarried} className="inp mt-1" /></label>
      <label className="text-sm">کسورات و علی‌الحساب<input name="withheld" dir="ltr" defaultValue={r.params.withheld} className="inp mt-1" /></label>
      <label className="text-sm">استهلاک مالیاتی قابل قبول<input name="taxDepreciation" dir="ltr" defaultValue={d.result.params.taxDepreciation ?? ''} className="inp mt-1" /></label>
      <div className="md:col-span-4"><button className="btn">ذخیره‌ی تنظیمات</button></div></form>}

    <div className="card mb-6 overflow-x-auto"><h2 className="font-semibold mb-1">تعدیلات مالیاتی</h2>
      <p className="text-sm text-slate-600 mb-2">موارد پیشنهادی از روی نام حساب‌ها ساخته شده‌اند. «نیازمند بررسی» یعنی پیش‌فرض غیرفعال است و باید خودتان تأیید و درصد را تعیین کنید.</p>
      {auto.length === 0 ? <p className="text-sm text-slate-500">حسابی با الگوی تعدیل شناخته‌شده پیدا نشد؛ در صورت نیاز تعدیل دستی اضافه کنید.</p> :
      <form action={saveAdjustmentsAction}>{hid}
        <table className="w-full text-sm"><thead><tr><th className="th">اعمال</th><th className="th">شرح</th><th className="th">حساب</th><th className="th">نوع</th><th className="th">مبنا</th><th className="th">درصد</th><th className="th">مبلغ</th><th className="th">مرجع / راهنما</th></tr></thead><tbody>
          {auto.map((a) => <tr key={a.key} className={a.enabled ? '' : 'text-slate-500'}><td className="td"><input type="hidden" name="key" value={a.key} /><input type="checkbox" name="on" value={a.key} defaultChecked={a.enabled} disabled={!edit} /></td>
            <td className="td">{a.label}</td><td className="td">{a.code ? `${a.code} - ` : ''}{a.name}</td><td className="td">{a.dir === 'ADD' ? 'افزایش' : 'کاهش'}</td><td className="td">{rial(a.base)}</td>
            <td className="td"><input name={`pct_${a.key}`} dir="ltr" defaultValue={a.pct} disabled={!edit} className="inp" style={{ width: 70 }} /></td><td className="td">{rial(a.amount)}</td>
            <td className="td text-xs">{a.ref}<div className="text-slate-500">{a.hint}</div></td></tr>)}
        </tbody></table>
        {edit && <button className="btn mt-3">ذخیره‌ی تعدیلات</button>}</form>}
      <h3 className="font-semibold mt-5 mb-2">تعدیل‌های دستی</h3>
      {manual.length > 0 && <table className="w-full text-sm mb-3"><tbody>{manual.map((m) => <tr key={m.key}><td className="td">{m.label}</td><td className="td">{m.dir === 'ADD' ? 'افزایش' : 'کاهش'}</td><td className="td">{rial(m.amount)}</td><td className="td text-xs">{m.ref}</td>
        <td className="td">{edit && <form action={removeManualAction}>{hid}<input type="hidden" name="manualId" value={m.key.slice(2)} /><ConfirmButton msg="این تعدیل حذف شود؟" className="btn-danger">حذف</ConfirmButton></form>}</td></tr>)}</tbody></table>}
      {edit && <form action={addManualAction} className="grid gap-2 md:grid-cols-5">{hid}
        <input name="label" required maxLength={200} placeholder="شرح (مثلاً درآمد معاف)" className="inp md:col-span-2" />
        <select name="dir" className="inp" defaultValue="ADD"><option value="ADD">افزایش درآمد مشمول</option><option value="SUB">کاهش درآمد مشمول</option></select>
        <input name="amount" required dir="ltr" placeholder="مبلغ (ریال)" className="inp" />
        <input name="note" maxLength={300} placeholder="مرجع یا یادداشت" className="inp" />
        <div className="md:col-span-5"><button className="btn-ghost">افزودن تعدیل دستی</button></div></form>}
    </div>

    <div className="card overflow-x-auto"><h2 className="font-semibold mb-1">طبقه‌بندی حساب‌ها</h2>
      <p className="text-sm text-slate-600 mb-2">سود از روی حساب‌های «درآمد» و «هزینه» حساب می‌شود. نوع هر حساب از نام آن حدس زده شده؛ اگر اشتباه است اصلاح کنید.</p>
      <div className="flex flex-wrap gap-2 mb-3">{TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={tab === k ? 'btn' : 'btn-ghost'}>{l}</Link>)}</div>
      <form action={saveClassificationAction}>{hid}
        <table className="w-full text-sm"><thead><tr><th className="th">کد</th><th className="th">نام حساب</th><th className="th">بدهکار</th><th className="th">بستانکار</th><th className="th">نوع حساب</th></tr></thead><tbody>
          {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>موردی نیست.</td></tr>}
          {shown.slice(0, SHOW).map((l) => <tr key={l.id}><td className="td" dir="ltr">{l.code ?? ''}</td><td className="td">{l.name}</td><td className="td">{rial(l.debit)}</td><td className="td">{rial(l.credit)}</td>
            <td className="td"><select name={`t_${l.id}`} defaultValue={l.type} disabled={!edit} className={`inp ${l.type !== l.auto ? 'border-amber-500' : ''}`}>{ACC_TYPES.map((t) => <option key={t} value={t}>{ACC_TYPE_LABELS[t]}</option>)}</select></td></tr>)}
        </tbody></table>
        {shown.length > SHOW && <p className="text-xs text-slate-500 mt-2">{fa(SHOW)} حساب اول نمایش داده شد؛ برای بقیه فیلتر «فقط نامشخص» را بزنید.</p>}
        {edit && shown.length > 0 && <button className="btn mt-3">ذخیره‌ی طبقه‌بندی</button>}</form></div>
  </>);
});
