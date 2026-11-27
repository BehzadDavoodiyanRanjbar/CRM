import { JalaliDateInput } from '@/components/jalali-date-input';
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUSES } from '@/lib/dal/contracts';

type Opt = { id: string; name: string };
export interface ContractDefaults { id?: string; number?: string; title?: string; customerId?: string; projectId?: string | null; startDate?: string; endDate?: string | null; amount?: number | null; status?: string; notes?: string | null; fileName?: string | null }

/** فرم مشترک ثبت/ویرایش قرارداد (سرور-کامپوننت؛ action از صفحه می‌آید). */
export function ContractForm({ action, back, customers, projects, d = {}, submit, fa }: { action: (fd: FormData) => Promise<void>; back: string; customers: Opt[]; projects: Opt[]; d?: ContractDefaults; submit: string; fa: (v: string | number | null | undefined) => string }) {
  return (
    <form action={action} className="grid gap-3 md:grid-cols-4"><input type="hidden" name="back" value={back} />{d.id && <input type="hidden" name="id" value={d.id} />}
      <div><label className="lbl">شماره قرارداد</label><div className="inp" style={{ background: '#f1f5f9', color: '#475569' }} dir="ltr">{d.number ? fa(d.number) : 'خودکار پس از ثبت'}</div></div>
      <div className="md:col-span-3"><label className="lbl">موضوع قرارداد</label><input name="title" defaultValue={d.title} className="inp" required maxLength={300} placeholder="مثلاً حسابرسی صورت‌های مالی سال ۱۴۰۴" /></div>
      <div><label className="lbl">مشتری</label><select name="customerId" defaultValue={d.customerId ?? ''} className="inp"><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="md:col-span-2"><label className="lbl">پروژه‌ی مرتبط (اختیاری؛ مشتری از روی پروژه تعیین می‌شود)</label><select name="projectId" defaultValue={d.projectId ?? ''} className="inp"><option value="">— بدون پروژه —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div><label className="lbl">وضعیت</label><select name="status" defaultValue={d.status ?? 'ACTIVE'} className="inp">{CONTRACT_STATUSES.map((s) => <option key={s} value={s}>{CONTRACT_STATUS_LABELS[s]}</option>)}</select></div>
      <div><label className="lbl">تاریخ شروع (شمسی)</label><JalaliDateInput name="startDate" defaultValue={d.startDate ? fa(d.startDate) : ''} className="inp" required placeholder="1405/01/01" /></div>
      <div><label className="lbl">تاریخ پایان (اختیاری)</label><JalaliDateInput name="endDate" defaultValue={d.endDate ? fa(d.endDate) : ''} className="inp" placeholder="1405/12/29" /></div>
      <div><label className="lbl">مبلغ قرارداد (ریال)</label><input name="amount" defaultValue={d.amount ?? ''} className="inp" inputMode="numeric" /></div>
      <div><label className="lbl">فایل قرارداد (اختیاری، حداکثر ۱۰ مگابایت){d.fileName ? ` — فعلی: ${d.fileName}` : ''}</label><input type="file" name="file" className="inp" /></div>
      <div className="md:col-span-4"><label className="lbl">توضیحات</label><input name="notes" defaultValue={d.notes ?? ''} className="inp" maxLength={1000} /></div>
      <div className="md:col-span-4"><button className="btn">{submit}</button></div></form>);
}
