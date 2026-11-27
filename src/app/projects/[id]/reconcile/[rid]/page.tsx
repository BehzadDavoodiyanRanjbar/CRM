import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa, rial } from '@/components/ui';
import { reconRunResult } from '@/lib/dal/recon';
import { FLAG_LABELS, MATCH_LABELS, sideCounts, type Pair, type SideResult } from '@/lib/recon/engine';
import { DATASET_LABELS, QUARTER_LABELS, type InvRow } from '@/lib/recon/types';

const SHOW = 300;
const TABS = [['diff', 'دارای مغایرت'], ['onlyA', 'فقط در مودیان'], ['onlyB', 'فقط در حسابداری'], ['matched', 'مطابق'], ['other', 'ابطال / تکراری / خارج از فصل'], ['cp', 'به تفکیک طرف حساب']] as const;
const kindFa: Record<string, string> = { NORMAL: 'عادی', CORRECTION: 'اصلاحی', RETURN: 'برگشتی', CANCELLED: 'ابطال‌شده', REJECTED: 'رد شده', PENDING: 'در انتظار' };

const Sum = ({ label, a, b, bold }: { label: string; a: number; b: number; bold?: boolean }) => (
  <tr className={bold ? 'font-semibold' : ''}><td className="td">{label}</td><td className="td">{rial(a)}</td><td className="td">{rial(b)}</td><td className={`td ${a - b !== 0 ? 'text-red-700' : 'text-green-700'}`}>{rial(a - b)}</td></tr>
);

function PairTable({ list }: { list: Pair[] }) {
  return (<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="th">شماره (مودیان / حسابداری)</th><th className="th">تاریخ</th><th className="th">طرف حساب</th><th className="th">جمع مودیان</th><th className="th">جمع حسابداری</th><th className="th">اختلاف</th><th className="th">مالیات: اختلاف</th><th className="th">مغایرت</th><th className="th">روش تطابق</th></tr></thead><tbody>
    {list.length === 0 && <tr><td className="td text-slate-500" colSpan={9}>موردی نیست.</td></tr>}
    {list.slice(0, SHOW).map((p, i) => <tr key={i}><td className="td">{p.a.invoiceNo ?? '—'} / {p.b.invoiceNo ?? '—'}</td><td className="td">{fa(p.a.date ?? '—')}{p.b.date && p.b.date !== p.a.date ? ` / ${fa(p.b.date)}` : ''}</td>
      <td className="td">{p.a.cpName ?? p.b.cpName ?? '—'}<div className="text-xs text-slate-500" dir="ltr">{p.a.cpId ?? p.b.cpId ?? ''}</div></td><td className="td">{rial(p.a.total)}</td><td className="td">{rial(p.b.total)}</td>
      <td className={`td ${p.diffTotal ? 'text-red-700' : ''}`}>{rial(p.diffTotal)}</td><td className={`td ${p.diffVat ? 'text-red-700' : ''}`}>{rial(p.diffVat)}</td>
      <td className="td text-xs">{p.flags.map((f) => FLAG_LABELS[f]).join('؛ ') || '—'}</td><td className="td text-xs">{MATCH_LABELS[p.by]}</td></tr>)}
  </tbody></table>{list.length > SHOW && <p className="text-xs text-slate-500 mt-2">{fa(SHOW)} ردیف اول نمایش داده شد؛ همه‌ی ردیف‌ها در گزارش اکسل هست.</p>}</div>);
}
function SingleTable({ list, note }: { list: (InvRow & { why?: string })[]; note?: string }) {
  return (<div className="overflow-x-auto">{note && <p className="text-sm text-slate-600 mb-2">{note}</p>}<table className="w-full text-sm"><thead><tr><th className="th">منبع</th><th className="th">شماره</th><th className="th">تاریخ</th><th className="th">طرف حساب</th><th className="th">مبلغ قبل از مالیات</th><th className="th">مالیات</th><th className="th">جمع</th><th className="th">نوع</th></tr></thead><tbody>
    {list.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>موردی نیست.</td></tr>}
    {list.slice(0, SHOW).map((r, i) => <tr key={i}><td className="td">{DATASET_LABELS[r.dataset]}</td><td className="td">{r.invoiceNo ?? '—'}</td><td className="td">{fa(r.date ?? '—')}</td>
      <td className="td">{r.cpName ?? '—'}<div className="text-xs text-slate-500" dir="ltr">{r.cpId ?? ''}</div></td><td className="td">{rial(r.net)}</td><td className="td">{rial(r.vat)}</td><td className="td">{rial(r.total)}</td><td className="td">{r.why ?? kindFa[r.kind] ?? r.kind}</td></tr>)}
  </tbody></table>{list.length > SHOW && <p className="text-xs text-slate-500 mt-2">{fa(SHOW)} ردیف اول نمایش داده شد؛ همه‌ی ردیف‌ها در گزارش اکسل هست.</p>}</div>);
}

function SideView({ s, tab }: { s: SideResult; tab: string }) {
  if (tab === 'diff') return <PairTable list={s.diff} />;
  if (tab === 'matched') return <PairTable list={s.matched} />;
  if (tab === 'onlyA') return <SingleTable list={s.onlyA} note="در سامانه مودیان ثبت شده ولی در گزارش حسابداری پیدا نشد: یا در دفاتر ثبت نشده (و باید ثبت شود) یا شماره/شناسه با هم نمی‌خواند." />;
  if (tab === 'onlyB') return <SingleTable list={s.onlyB} note="در حسابداری ثبت شده ولی در سامانه مودیان پیدا نشد: صورتحساب صادر/دریافت نشده، یا شماره/شناسه متفاوت است. مالیات خرید این موارد ممکن است قابل کسر نباشد." />;
  if (tab === 'cp') return (<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="th">شناسه</th><th className="th">نام</th><th className="th">تعداد مودیان</th><th className="th">تعداد حسابداری</th><th className="th">جمع مودیان</th><th className="th">جمع حسابداری</th><th className="th">اختلاف</th></tr></thead><tbody>
    {s.byCp.length === 0 && <tr><td className="td text-slate-500" colSpan={7}>اختلافی به تفکیک طرف حساب نیست.</td></tr>}
    {s.byCp.slice(0, SHOW).map((c) => <tr key={c.key}><td className="td" dir="ltr">{c.cpId ?? '—'}</td><td className="td">{c.name ?? '—'}</td><td className="td">{fa(c.countA)}</td><td className="td">{fa(c.countB)}</td><td className="td">{rial(c.a)}</td><td className="td">{rial(c.b)}</td><td className="td text-red-700">{rial(c.diff)}</td></tr>)}</tbody></table></div>);
  const other = [...s.excluded.map((r) => ({ ...r, why: 'ابطال/رد در مودیان' })), ...s.duplicates.map((r) => ({ ...r, why: 'تکراری' })), ...s.outOfPeriod.map((r) => ({ ...r, why: 'خارج از فصل' }))];
  return <SingleTable list={other} note="این موارد مغایرت حساب نمی‌شوند ولی باید بدانید: ابطال‌شده‌ها در جمع‌ها نیامده‌اند، تکراری‌ها از تطبیق کنار گذاشته شده‌اند و تاریخ‌های خارج از فصل ممکن است به اظهارنامه‌ی دوره‌ی دیگر تعلق داشته باشند." />;
}

export default guarded(async function ReconResultPage({ params, searchParams }: { params: Promise<{ id: string; rid: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id, rid } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const d = await reconRunResult(ctx, id, rid); const r = d.result;
  const sideKey = sp.side === 'purchases' ? 'purchases' : 'sales'; const tab = TABS.some((t) => t[0] === sp.tab) ? sp.tab! : 'diff';
  const s = r[sideKey]; const c = sideCounts(s); const here = `/projects/${id}/reconcile/${rid}`;
  const cnt: Record<string, number> = { diff: c.diff, onlyA: c.onlyA, onlyB: c.onlyB, matched: c.matched, other: c.excluded + c.duplicates + c.outOfPeriod, cp: s.byCp.length };
  const issues = r.sales.diff.length + r.sales.onlyA.length + r.sales.onlyB.length + r.purchases.diff.length + r.purchases.onlyA.length + r.purchases.onlyB.length;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><div><h1 className="text-xl font-bold">{d.title}</h1>
      <div className="text-sm text-slate-600">{d.customer} — {QUARTER_LABELS[r.params.quarter]} {fa(r.params.year)} — حد مجاز مبلغ {rial(r.params.toleranceRial)} ریال، تاریخ {fa(r.params.dateDays)} روز</div></div>
      <div className="flex gap-2"><a className="btn" href={`/api/projects/${id}/reconcile/${rid}/export`}>دانلود گزارش اکسل</a><Link className="btn-ghost" href={`/projects/${id}/reconcile`}>بازگشت</Link></div></div>
    {r.notes.map((n, i) => <div key={i} className="card text-sm mb-2" style={{ background: '#fffbeb' }}>{n}</div>)}
    <div className="grid gap-3 md:grid-cols-3 my-4">
      <div className="card"><div className="text-xs text-slate-500">مجموع موارد نیازمند بررسی</div><div className={`text-2xl font-bold ${issues ? 'text-red-700' : 'text-green-700'}`}>{fa(issues)}</div></div>
      <div className="card"><div className="text-xs text-slate-500">مالیات قابل پرداخت — بر پایه‌ی مودیان</div><div className="text-2xl font-bold">{rial(r.vat.payableA)}</div></div>
      <div className="card"><div className="text-xs text-slate-500">مالیات قابل پرداخت — بر پایه‌ی حسابداری</div><div className="text-2xl font-bold">{rial(r.vat.payableB)}</div><div className="text-xs text-slate-500">اختلاف: {rial(r.vat.payableDiff)}</div></div>
    </div>
    <div className="grid gap-4 md:grid-cols-2 mb-4">
      {([['فروش', r.sales], ['خرید و هزینه', r.purchases]] as const).map(([t, x]) => <div key={t} className="card overflow-x-auto"><h2 className="font-semibold mb-2">{t}</h2>
        <table className="w-full text-sm"><thead><tr><th className="th" /><th className="th">مودیان</th><th className="th">حسابداری</th><th className="th">اختلاف</th></tr></thead><tbody>
          <Sum label="تعداد" a={x.totalsA.count} b={x.totalsB.count} /><Sum label="قبل از مالیات" a={x.totalsA.net} b={x.totalsB.net} /><Sum label="مالیات بر ارزش افزوده" a={x.totalsA.vat} b={x.totalsB.vat} bold /><Sum label="جمع کل" a={x.totalsA.total} b={x.totalsB.total} />
          {x.byMonth.map((m) => <Sum key={m.month} label={`ماه ${fa(m.month)} (جمع کل)`} a={m.a.total} b={m.b.total} />)}</tbody></table></div>)}
    </div>
    <div className="card mb-4 text-sm"><h2 className="font-semibold mb-2">مالیات خرید و تأثیر بر اظهارنامه</h2>
      مالیات خریدِ ثبت‌شده <b>فقط در حسابداری</b>: <b>{rial(r.vat.purchVatOnlyB)}</b> ریال (ممکن است قابل کسر نباشد) — مالیات خریدِ ثبت‌شده <b>فقط در مودیان</b>: <b>{rial(r.vat.purchVatOnlyA)}</b> ریال (در دفاتر ثبت نشده؛ احتمال از دست رفتن اعتبار). مالیات فروشِ فقط در مودیان: <b>{rial(r.vat.salesVatOnlyA)}</b>، فقط در حسابداری: <b>{rial(r.vat.salesVatOnlyB)}</b> ریال.</div>
    <div className="flex gap-2 mb-3">{([['sales', 'فروش'], ['purchases', 'خرید و هزینه']] as const).map(([k, l]) => <Link key={k} href={`${here}?side=${k}&tab=${tab}`} className={k === sideKey ? 'btn' : 'btn-ghost'}>{l}</Link>)}</div>
    <div className="flex flex-wrap gap-2 mb-3">{TABS.map(([k, l]) => <Link key={k} href={`${here}?side=${sideKey}&tab=${k}`} className={k === tab ? 'btn' : 'btn-ghost'}>{l} ({fa(cnt[k])})</Link>)}</div>
    <div className="card"><SideView s={s} tab={tab} /></div>
    <div className="card mt-4 text-sm"><h2 className="font-semibold mb-1">ستون‌هایی که از فایل‌ها خوانده شد</h2>
      {d.files.map((f) => <div key={f.dataset} className="mb-2"><b>{DATASET_LABELS[f.dataset]}</b> — {f.fileName} ({fa(f.rows)} ردیف)
        <div className="text-xs text-slate-600">{Object.entries(f.columns).map(([k, v]) => `${({ taxId: 'شماره مالیاتی', invoiceNo: 'شماره', date: 'تاریخ', cpId: 'شناسه طرف حساب', cpName: 'نام طرف حساب', net: 'قبل از مالیات', vat: 'مالیات', total: 'جمع', status: 'وضعیت', subject: 'موضوع', note: 'شرح', debit: 'بدهکار', credit: 'بستانکار' } as Record<string, string>)[k] ?? k} ← «${v}»`).join(' | ')}</div>
        {f.warnings.map((w, i) => <div key={i} className="text-xs text-amber-800">⚠ {w}</div>)}</div>)}</div>
  </>);
});
