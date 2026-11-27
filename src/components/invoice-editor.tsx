'use client';
import { useMemo, useState } from 'react';
import { JalaliDateInput } from '@/components/jalali-date-input';
import { calcItem, calcTotals } from '@/lib/invoice/calc';
import { validateInvoice, EXTRA_REQUIRED } from '@/lib/invoice/validate';
import type { RefInvoice } from '@/lib/invoice/types';
import { INVOICE_PATTERNS, INVOICE_SUBJECTS, INVOICE_TYPES, PERSON_TYPES, SETTLEMENT, type Party } from '@/lib/invoice/types';
import { emptyItem, emptyPayment, type EditorItem, type EditorPayment, type EditorState } from '@/lib/invoice/editor-state';
import { jalaliToIso } from '@/lib/jalali';
import { paymentsFromForm } from '@/lib/invoice/payments';
import { toEnDigits, toFaDigits } from '@/lib/text';

type Opt = { id: string; name: string };

const nf = (n: number) => toFaDigits(n.toLocaleString('en-US'));
const num = (v: string) => { const n = Number(toEnDigits(v).replace(/[,٬،\s]/g, '')); return Number.isFinite(n) ? n : 0; };

export function InvoiceEditor({ initial, customers, parties, products, refs, seller, todayGregorian, action, back, id, locked, defaultVat }: {
  initial: EditorState; customers: Opt[]; parties: Record<string, Party>; products: { sstid: string; title: string; mu: string; vatRate: number | null }[]; refs: { id: string; label: string; ref?: RefInvoice }[];
  seller: { economicCode: string; taxMemoryId: string; branchCode: string | null }; todayGregorian: string; action: (fd: FormData) => Promise<void>; back: string; id?: string; locked?: boolean; defaultVat: string;
}) {
  const [s, setS] = useState<EditorState>(initial);
  const set = <K extends keyof EditorState>(k: K, v: EditorState[K]) => setS((p) => ({ ...p, [k]: v }));
  const setItem = (i: number, patch: Partial<EditorItem>) => setS((p) => ({ ...p, items: p.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  /** انتخاب فاکتور مرجع: شماره مالیاتی مرجع خودکار از همان فاکتور پر می‌شود */
  const pickRef = (id: string) => setS((p) => ({ ...p, refInvoiceId: id, refTaxId: id ? (refs.find((x) => x.id === id)?.ref?.taxId ?? '') : p.refTaxId }));
  const setPay = (i: number, patch: Partial<EditorPayment>) => setS((p) => ({ ...p, payments: p.payments.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const prefill = (i: number, sstid: string) => { const p = products.find((x) => x.sstid === sstid); setItem(i, p ? { sstid, sstt: p.title, mu: p.mu, vra: p.vatRate !== null ? String(p.vatRate) : defaultVat } : { sstid }); };

  const inv = useMemo(() => ({
    inty: s.inty, inp: s.inp, ins: s.ins, serialNo: num(s.serialNo) || 1, dateGregorian: jalaliToIso(toEnDigits(s.dateJalali)) || '', timeHM: toEnDigits(s.timeHM || '12:00'), setm: s.setm, cap: s.cap ? num(s.cap) : null, insp: s.insp ? num(s.insp) : null,
    extra: { ...s.extra, ...(s.refTaxId ? { refTaxId: s.refTaxId.toUpperCase() } : {}) },
    payments: paymentsFromForm(s.payments as unknown as Record<string, unknown>[]),
    items: s.items.map((x) => ({ sstid: toEnDigits(x.sstid), sstt: x.sstt, mu: x.mu, am: num(x.am), fee: num(x.fee), dis: x.dis ? num(x.dis) : null, vra: num(x.vra), odr: x.odr ? num(x.odr) : null, olr: x.olr ? num(x.olr) : null, refSstid: x.refSstid || null })),
  }), [s]);
  const calcs = inv.items.map((it) => calcItem(inv.inp, it)); const tot = calcTotals(calcs);
  const issues = useMemo(() => validateInvoice(inv, { seller, buyer: parties[s.customerId] ?? null, todayGregorian, ref: s.refInvoiceId ? refs.find((x) => x.id === s.refInvoiceId)?.ref ?? null : null }), [inv, seller, parties, s.customerId, todayGregorian, refs, s.refInvoiceId]);
  const errs = issues.filter((x) => x.level === 'error'); const warns = issues.filter((x) => x.level === 'warning');
  const payload = JSON.stringify({ customerId: s.customerId, projectId: s.projectId || null, contractId: s.contractId || null, dateJalali: s.dateJalali, timeHM: s.timeHM, serialNo: s.serialNo || null, inty: s.inty, inp: s.inp, ins: s.ins, setm: s.setm, cap: s.cap, insp: s.insp, refInvoiceId: s.refInvoiceId || null, refTaxId: s.refTaxId, extra: s.extra, notes: s.notes, items: s.items, payments: s.payments });
  const ro = !!locked;
  const extraFields = EXTRA_REQUIRED[s.inp] ?? [];
  const rowErr = (r: number) => issues.filter((x) => x.row === r);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="back" value={back} />{id && <input type="hidden" name="id" value={id} />}<input type="hidden" name="payload" value={payload} />
      <div className="card grid gap-3 md:grid-cols-4">
        <div className="md:col-span-2"><label className="lbl">مشتری (خریدار)</label><select className="inp" value={s.customerId} disabled={ro} onChange={(e) => set('customerId', e.target.value)}><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="lbl">تاریخ صدور (شمسی)</label><JalaliDateInput value={s.dateJalali} onChange={(v) => set('dateJalali', v)} disabled={ro} className="inp" /></div>
        <div><label className="lbl">ساعت (HH:mm)</label><input className="inp" dir="ltr" value={s.timeHM} disabled={ro} onChange={(e) => set('timeHM', e.target.value)} placeholder="10:30" /></div>
        <div><label className="lbl">سریال (خالی = خودکار)</label><input className="inp" dir="ltr" value={s.serialNo} disabled={ro} onChange={(e) => set('serialNo', e.target.value)} inputMode="numeric" /></div>
        <div><label className="lbl">نوع صورتحساب</label><select className="inp" value={s.inty} disabled={ro} onChange={(e) => set('inty', Number(e.target.value))}>{Object.entries(INVOICE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="lbl">الگو</label><select className="inp" value={s.inp} disabled={ro} onChange={(e) => set('inp', Number(e.target.value))}>{Object.entries(INVOICE_PATTERNS).map(([k, v]) => <option key={k} value={k}>{toFaDigits(k)} — {v}</option>)}</select></div>
        <div><label className="lbl">موضوع</label><select className="inp" value={s.ins} disabled={ro} onChange={(e) => set('ins', Number(e.target.value))}>{Object.entries(INVOICE_SUBJECTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="lbl">روش تسویه</label><select className="inp" value={s.setm} disabled={ro} onChange={(e) => set('setm', Number(e.target.value))}>{Object.entries(SETTLEMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {s.setm === 3 && <><div><label className="lbl">مبلغ نقدی (ریال)</label><input className="inp" value={s.cap} disabled={ro} onChange={(e) => set('cap', e.target.value)} inputMode="numeric" /></div><div><label className="lbl">مبلغ نسیه (ریال)</label><input className="inp" value={s.insp} disabled={ro} onChange={(e) => set('insp', e.target.value)} inputMode="numeric" /></div></>}
        {s.ins >= 2 && <>
          <div className="md:col-span-2"><label className="lbl">فاکتور مرجع (ثبت‌شده در این سامانه)</label><select className="inp" value={s.refInvoiceId} disabled={ro} onChange={(e) => pickRef(e.target.value)}><option value="">— (یا شماره مالیاتی را دستی بنویسید)</option>{refs.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div>
          <div className="md:col-span-2"><label className="lbl">شماره مالیاتی مرجع (۲۲ کاراکتر){s.refInvoiceId ? ' — خودکار' : ''}</label><input className="inp" dir="ltr" value={s.refTaxId} disabled={ro} readOnly={!!s.refInvoiceId} style={s.refInvoiceId ? { background: '#f1f5f9' } : undefined} placeholder={s.refInvoiceId ? 'از فاکتور مرجع پر می‌شود' : 'یا اینجا بنویسید'} onChange={(e) => set('refTaxId', e.target.value)} maxLength={22} /></div></>}
        {extraFields.map((f) => <div key={f.key}><label className="lbl">{f.label}</label><input className="inp" dir="ltr" value={s.extra[f.key] ?? ''} disabled={ro} onChange={(e) => set('extra', { ...s.extra, [f.key]: e.target.value })} /></div>)}
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold mb-2">ردیف‌ها</h2>
        <datalist id="sstids">{products.map((p) => <option key={p.sstid} value={p.sstid}>{p.title}</option>)}</datalist>
        <table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">#</th><th className="th">شناسه کالا/خدمت (۱۳ رقم)</th><th className="th">شرح</th><th className="th">تعداد</th><th className="th">مبلغ واحد</th><th className="th">تخفیف</th><th className="th">نرخ مالیات %</th><th className="th">مبلغ پس از تخفیف</th><th className="th">مالیات</th><th className="th">جمع ردیف</th>{s.ins >= 2 && <th className="th">کالای مرجع</th>}<th /></tr></thead>
          <tbody>{s.items.map((it, i) => <tr key={i} className={rowErr(i + 1).some((x) => x.level === 'error') ? 'bg-red-50' : ''}>
            <td className="td">{toFaDigits(i + 1)}</td>
            <td className="td"><input className="inp" style={{ minWidth: 150 }} dir="ltr" list="sstids" value={it.sstid} disabled={ro} onChange={(e) => prefill(i, e.target.value)} maxLength={13} /></td>
            <td className="td"><input className="inp" style={{ minWidth: 180 }} value={it.sstt} disabled={ro} onChange={(e) => setItem(i, { sstt: e.target.value })} /></td>
            <td className="td"><input className="inp" style={{ width: 80 }} dir="ltr" value={it.am} disabled={ro} onChange={(e) => setItem(i, { am: e.target.value })} inputMode="decimal" /></td>
            <td className="td"><input className="inp" style={{ width: 130 }} dir="ltr" value={it.fee} disabled={ro} onChange={(e) => setItem(i, { fee: e.target.value })} inputMode="decimal" /></td>
            <td className="td"><input className="inp" style={{ width: 110 }} dir="ltr" value={it.dis} disabled={ro} onChange={(e) => setItem(i, { dis: e.target.value })} inputMode="numeric" /></td>
            <td className="td"><input className="inp" style={{ width: 70 }} dir="ltr" value={it.vra} disabled={ro} onChange={(e) => setItem(i, { vra: e.target.value })} inputMode="decimal" /></td>
            <td className="td">{nf(calcs[i].adis)}</td><td className="td">{nf(calcs[i].vam)}</td><td className="td font-semibold">{nf(calcs[i].tsstam)}</td>
            {s.ins >= 2 && <td className="td"><input className="inp" style={{ width: 130 }} dir="ltr" value={it.refSstid} disabled={ro} onChange={(e) => setItem(i, { refSstid: e.target.value })} /></td>}
            <td className="td">{!ro && s.items.length > 1 && <button type="button" className="btn-ghost" onClick={() => setS((p) => ({ ...p, items: p.items.filter((_, j) => j !== i) }))}>حذف</button>}</td></tr>)}</tbody></table>
        {!ro && <button type="button" className="btn-ghost mt-2" onClick={() => setS((p) => ({ ...p, items: [...p.items, emptyItem(defaultVat, products[0]?.sstid ?? '')] }))}>+ ردیف جدید</button>}
        <div className="grid gap-2 grid-cols-2 md:grid-cols-6 mt-4 text-sm">
          {([['جمع قبل از تخفیف', tot.tprdis], ['تخفیف', tot.tdis], ['پس از تخفیف', tot.tadis], ['مالیات ارزش‌افزوده', tot.tvam], ['سایر مالیات و عوارض', tot.todam], ['مبلغ کل فاکتور', tot.tbill]] as [string, number][]).map(([l, v]) => <div key={l} className="rounded border p-2"><div className="text-xs text-slate-500">{l}</div><div className="font-bold">{nf(v)}</div></div>)}
        </div>
        <p className="text-xs text-slate-500 mt-2">مبالغ ریالی با قطع اعشار محاسبه می‌شوند. نرخ ارزش‌افزوده هر ردیف از تنظیمات یا فهرست کالا/خدمت می‌آید و قابل تغییر است (نیازمند تأیید با آخرین قانون).</p>
      </div>

      <div className="card">
        <h2 className="font-semibold mb-1">پرداخت‌ها (اختیاری)</h2>
        <p className="text-xs text-slate-500 mb-2">فقط وقتی پرداخت با کارتخوان/درگاه انجام شده و بخواهید اطلاعاتش همراه فاکتور به مؤدیان برود. برای فاکتور معمولی خالی بگذارید. روش پرداخت (عدد) و طول فیلدها را با راهنمای کارپوشه تطبیق دهید.</p>
        {s.payments.length > 0 && <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">تاریخ پرداخت</th><th className="th">ساعت</th><th className="th">مبلغ (ریال)</th><th className="th">روش (عدد)</th><th className="th">سوئیچ</th><th className="th">پذیرنده</th><th className="th">پایانه</th><th className="th">پیگیری</th><th className="th">کارت (ماسک)</th><th className="th">شناسه پرداخت‌کننده</th><th className="th"></th></tr></thead>
          <tbody>{s.payments.map((p, i) => <tr key={i}>
            <td className="td"><JalaliDateInput value={p.dateJalali} onChange={(v) => setPay(i, { dateJalali: v })} disabled={ro} className="inp" /></td>
            <td className="td"><input className="inp" style={{ width: 70 }} dir="ltr" value={p.timeHM} disabled={ro} onChange={(e) => setPay(i, { timeHM: e.target.value })} /></td>
            <td className="td"><input className="inp" style={{ width: 120 }} dir="ltr" value={p.pv} disabled={ro} onChange={(e) => setPay(i, { pv: e.target.value })} inputMode="numeric" /></td>
            <td className="td"><input className="inp" style={{ width: 60 }} dir="ltr" value={p.pmt} disabled={ro} onChange={(e) => setPay(i, { pmt: e.target.value })} inputMode="numeric" /></td>
            {(['iinn', 'acn', 'trmn', 'trn', 'pcn', 'pid'] as const).map((k) => <td className="td" key={k}><input className="inp" style={{ width: k === 'pcn' ? 150 : 100 }} dir="ltr" value={p[k]} disabled={ro} onChange={(e) => setPay(i, { [k]: e.target.value })} /></td>)}
            <td className="td">{!ro && <button type="button" className="btn-ghost" onClick={() => setS((q) => ({ ...q, payments: q.payments.filter((_, j) => j !== i) }))}>حذف</button>}</td></tr>)}</tbody></table></div>}
        {!ro && <button type="button" className="btn-ghost mt-2" onClick={() => setS((p) => ({ ...p, payments: [...p.payments, emptyPayment(p.dateJalali)] }))}>+ پرداخت</button>}
      </div>

      <div className="card"><label className="lbl">یادداشت داخلی</label><input className="inp" value={s.notes} disabled={ro} onChange={(e) => set('notes', e.target.value)} maxLength={1000} /></div>

      <div className="card">
        <h2 className="font-semibold mb-2">بررسی فاکتور</h2>
        {!errs.length && !warns.length && <p className="text-green-700 text-sm">✔ مشکلی پیدا نشد؛ با ذخیره، وضعیت «آماده ارسال» می‌شود.</p>}
        {errs.length > 0 && <><p className="text-red-700 text-sm font-semibold mb-1">خطا (مانع ارسال؛ فاکتور به‌صورت «پیش‌نویس» ذخیره می‌شود):</p><ul className="list-disc ps-5 text-sm text-red-700">{errs.map((x, i) => <li key={i}>{x.row ? `ردیف ${toFaDigits(x.row)}: ` : ''}{x.message}</li>)}</ul></>}
        {warns.length > 0 && <><p className="text-amber-700 text-sm font-semibold mt-2 mb-1">هشدار:</p><ul className="list-disc ps-5 text-sm text-amber-700">{warns.map((x, i) => <li key={i}>{x.row ? `ردیف ${toFaDigits(x.row)}: ` : ''}{x.message}</li>)}</ul></>}
        {!ro && <div className="mt-3"><button className="btn">{id ? 'ذخیره تغییرات' : 'ثبت فاکتور'}</button></div>}
        {ro && <p className="text-sm text-slate-600">این فاکتور ارسال شده و قفل است. برای تغییر، فاکتور اصلاحی، ابطالی یا برگشت از فروش صادر کنید.</p>}
        <p className="text-xs text-slate-500 mt-2">خریدار: {s.customerId && parties[s.customerId] ? `${PERSON_TYPES[(parties[s.customerId].personType ?? 0) as 1] ?? 'نوع شخص نامشخص'}` : '—'}</p>
      </div>
    </form>
  );
}
