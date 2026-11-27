import { fa, faDate } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { cancelSignAction, renewSignAction } from '@/app/actions';

export interface SignRowView { id: string; title: string; signer: string; status: 'PENDING' | 'SIGNED' | 'CANCELLED' | 'EXPIRED'; signedAt: Date | null; signedChannel: string | null; signedIp: string | null; hash: string; createdAt: Date }
const LABEL = { PENDING: 'منتظر تأیید', SIGNED: 'تأیید شد', CANCELLED: 'لغو شد', EXPIRED: 'منقضی' } as const;
const COLOR = { PENDING: 'text-amber-700', SIGNED: 'text-green-700', CANCELLED: 'text-slate-500', EXPIRED: 'text-red-700' } as const;

/** فرم درخواست تأیید + فهرست درخواست‌ها (مشترک بین گزارش و قرارداد). `fields` = فیلد hidden خاص هر نوع (projectId / contractId). */
export function SignPanel({ action, hidden, back, rows, token, emailed, base, children }: {
  action: (fd: FormData) => Promise<void>; hidden: Record<string, string>; back: string; rows: SignRowView[]; token?: string; emailed?: boolean; base: string; children?: React.ReactNode;
}) {
  return <div>
    {token && <div className="rounded-lg border border-green-400 bg-green-50 p-3 mb-4 text-sm"><b>درخواست ساخته شد.</b> {emailed ? 'پیوند به ایمیل امضاکننده هم فرستاده شد. ' : 'ایمیلی فرستاده نشد؛ '}پیوند زیر را برای او بفرستید (فقط همین حالا نمایش داده می‌شود؛ بعداً «پیوند تازه» بگیرید):
      <div className="mt-2 break-all select-all bg-white border rounded p-2" dir="ltr">{base}/sign/{token}</div></div>}
    <form action={action} className="flex flex-wrap gap-3 items-end mb-4">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div><label className="lbl">نام امضاکننده</label><input name="signerName" className="inp" required /></div>
      <div><label className="lbl">ایمیل</label><input name="signerEmail" dir="ltr" className="inp" /></div>
      <div><label className="lbl">موبایل (برای کد پیامکی)</label><input name="signerMobile" dir="ltr" className="inp" placeholder="09121234567" /></div>
      <button className="btn">ساخت درخواست تأیید</button></form>
    {rows.length > 0 && <table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">سند</th><th className="p-2">امضاکننده</th><th className="p-2">وضعیت</th><th className="p-2">جزئیات تأیید</th><th /></tr></thead><tbody>
      {rows.map((r) => <tr key={r.id} className="border-t align-top"><td className="p-2">{r.title}<div className="text-xs text-slate-400">{faDate(r.createdAt)}</div></td><td className="p-2">{r.signer}</td><td className={`p-2 font-semibold ${COLOR[r.status]}`}>{LABEL[r.status]}</td>
        <td className="p-2 text-xs text-slate-600">{r.status === 'SIGNED' ? <>{faDate(r.signedAt)} — {r.signedChannel === 'SMS' ? 'کد پیامکی' : 'کد ایمیلی'}<div dir="ltr">IP {r.signedIp}</div><div dir="ltr" className="break-all">{r.hash.slice(0, 24)}…</div></> : '—'}</td>
        <td className="p-2 whitespace-nowrap">{(r.status === 'PENDING' || r.status === 'EXPIRED') && <><form action={renewSignAction} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} /><button className="text-brand text-xs hover:underline">پیوند تازه</button></form> </>}
          {r.status !== 'SIGNED' && r.status !== 'CANCELLED' && <form action={cancelSignAction} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} /><ConfirmButton msg="این درخواست لغو شود؟" className="text-red-700 text-xs">لغو</ConfirmButton></form>}</td></tr>)}</tbody></table>}
    <p className="text-xs text-slate-500 mt-3">امضاکننده بدون ورود به سامانه، سند را می‌بیند و با کد یکبارمصرف (ایمیل یا پیامک) تأیید می‌کند. نام، زمان، IP و اثر انگشت (هش) سند ثبت می‌شود. این روش، امضای دیجیتال با گواهی رسمی نیست.</p>
  </div>;
}
