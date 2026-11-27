import { JalaliDateInput } from '@/components/jalali-date-input';
import { CaptchaField } from '@/components/captcha-field';
import { FIN_KINDS, FIN_KIND_LABELS, FIN_SOFTWARES } from '@/lib/dal/fin-statements';

/** فرم بارگذاری صورت مالی؛ برای کاربر موسسه و برای مشتری (پورتال) مشترک است. */
export function FinUploadForm({ action, projectId, back, extra, captcha }: { captcha?: boolean; action: (fd: FormData) => Promise<void>; projectId?: string; back: string; extra?: Record<string, string> }) {
  return <form action={action} encType="multipart/form-data" className="grid gap-3 md:grid-cols-3">
    {projectId && <input type="hidden" name="projectId" value={projectId} />}{Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<input type="hidden" name="back" value={back} />
    <div><label className="lbl">نوع صورت مالی</label><select name="kind" className="inp" defaultValue="TRIAL_BALANCE">{FIN_KINDS.map((k) => <option key={k} value={k}>{FIN_KIND_LABELS[k]}</option>)}</select></div>
    <div><label className="lbl">پایان دوره (شمسی)</label><JalaliDateInput name="periodEnd" className="inp" placeholder="1404/12/29" required /></div>
    <div><label className="lbl">عنوان دوره (اختیاری)</label><input name="periodLabel" className="inp" placeholder="مثلاً سال مالی ۱۴۰۴" /></div>
    <div><label className="lbl">نرم‌افزار حسابداری</label><select name="software" className="inp" defaultValue=""><option value="">— نامشخص —</option>{FIN_SOFTWARES.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
    <div className="md:col-span-2"><label className="lbl">فایل اکسل (xlsx) یا CSV</label><input type="file" name="file" accept=".xlsx,.xlsm,.csv,.txt" className="inp" required /></div>
    <div className="md:col-span-3"><label className="lbl">توضیح (اختیاری)</label><input name="note" className="inp" /></div>
    {captcha && <div className="md:col-span-3 max-w-sm"><CaptchaField /></div>}
    <div className="md:col-span-3 flex items-center gap-3"><button className="btn">بارگذاری</button>
      <span className="text-xs text-slate-500">خروجی «تراز آزمایشی» یا صورت مالی را از نرم‌افزار حسابداری به اکسل/CSV بگیرید. ستون‌های «نام/عنوان حساب» و «بدهکار/بستانکار» (یا «مبلغ/مانده») خودکار تشخیص داده می‌شوند.</span></div>
  </form>;
}
