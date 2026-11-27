import { fa, faDate } from '@/components/ui';
import type { getInvoiceForPrint } from '@/lib/dal/invoices';
import { numberToWords } from '@/lib/fa-words';
import { INVOICE_SUBJECTS, INVOICE_TYPES, PERSON_TYPES, SETTLEMENT } from '@/lib/invoice/types';
import { EXTRA_LABELS, FLIGHT_TYPE, MU_TITLES, PATTERN_TITLE, SUBJECT_SUFFIX } from '@/lib/invoice/print-labels';

export const PRINT_CSS = `
@page{size:A4 landscape;margin:6mm;@bottom-center{content:none}}
@media print{.noprint{display:none!important} html,body{background:#fff!important;min-height:0!important;height:auto!important;margin:0!important;padding:0!important} .pvwrap{padding:0!important}}
.pvwrap{padding:12px;background:#e5e7eb}
.pv{color:#000;font:11.5px Vazirmatn,Tahoma,sans-serif;direction:rtl;width:285mm;margin:0 auto;position:relative}
.pv .pg{position:relative;height:735px;overflow:hidden;background:#fff;break-after:page;margin-bottom:14px;box-shadow:0 0 4px rgba(0,0,0,.25)}
.pv .pg:last-child{break-after:auto;margin-bottom:0}
.pv .pn{position:absolute;bottom:4px;left:0;right:0;text-align:center;font-size:11px}
@media print{.pvwrap>.pv:not(:last-child){break-after:page;page-break-after:always}.pv{width:100%!important}.pv .pg{break-after:page;page-break-after:always}.pv .pg:last-child{break-after:auto;page-break-after:auto}.pv .pg{margin-bottom:0;box-shadow:none}}
.pv *{box-sizing:border-box;color:#000}
.pv .wm{position:absolute;top:40%;left:0;right:0;text-align:center;font-size:64px;font-weight:bold;color:rgba(120,120,120,.22)!important;transform:rotate(-18deg);pointer-events:none;z-index:5;white-space:nowrap}
.pv .top{display:grid;grid-template-columns:1fr 2fr 1fr;align-items:start;margin:2px 0 6px;font-weight:normal;line-height:1.75}
.pv .top .lb{color:#555!important}.pv .top .vl{font-weight:bold}
.pv .top .ti{text-align:center}.pv .top .ti b{display:block;font-size:17px;margin-top:2px}
.pv .pt{display:flex;border:1.2px solid #444;border-radius:9px;margin-bottom:5px;overflow:hidden;break-inside:avoid;font-weight:normal;text-align:right}
.pv .pt .sd{width:26px;background:#6b6b6b;color:#fff!important;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:11px;writing-mode:vertical-rl;transform:rotate(180deg)}
.pv .pt .bd{flex:1;padding:2px 12px;display:grid;grid-template-columns:repeat(4,1fr);gap:0 12px;line-height:1.4;font-size:11px;text-align:right}
.pv .pt .bd b{font-weight:bold}
.pv .pt .bd .w{grid-column:1/5}
.pv table{width:100%;border-collapse:collapse;margin-bottom:8px;font-size:11px}
.pv th,.pv td{border:1px solid #444;padding:4px 5px;text-align:center;vertical-align:middle}
.pv th{background:#e4e4e4;font-weight:bold}
.pv table.it{table-layout:fixed}.pv table.it td{height:26px;overflow-wrap:anywhere}
.pv table.it td.nm{text-align:right;unicode-bidi:plaintext;line-height:1.6}
.pv table.it tr{break-inside:avoid}
.pv .bt2{direction:ltr;display:grid;grid-template-columns:1fr 2fr;gap:10px;align-items:start;margin-top:4px;break-inside:avoid}
.pv .bt2>*{direction:rtl}
.pv .tt td{border:0;border-bottom:1px solid #999;padding:4px 6px;font-size:12px;white-space:nowrap}
.pv .tt td{text-align:right}.pv .tt td:last-child{text-align:left}.pv .tt tr.g td{font-weight:bold;font-size:14px;border-bottom:2.5px solid #000}
.pv .wd{font-weight:bold;font-size:12px;line-height:1.9}
.pv .sg{display:flex;justify-content:space-between;margin-top:16px;padding:0 60px;font-size:12px;break-inside:avoid}
.pv .sg div{padding:0}
.pv .note{font-size:11px;margin-top:6px}.pv .note b{font-weight:bold}
`;
const money = (n: number | bigint | null | undefined) => (n === null || n === undefined ? '—' : fa(Number(n).toLocaleString('en-US')));
type PartyData = { label: string; nameLabel: string; name?: string | null; eco?: string | null; reg?: string | null; nid?: string | null; zip?: string | null; phone?: string | null; city?: string | null; prov?: string | null; addr?: string | null };
const Party = ({ p }: { p: PartyData }) => {
  const cell = (k: string, v?: string | null, w = false) => <div key={k} className={w ? 'w' : undefined}><b>{k}:</b> {v ? fa(v) : ''}</div>;
  const blank = (k: string) => <div key={k} />;
  return (<div className="pt"><div className="sd">{p.label}</div><div className="bd">
    {cell(p.nameLabel, p.name)}{cell('کد اقتصادی', p.eco)}{cell('شماره ثبت', p.reg)}{blank('b1')}
    {cell('شناسه ملی', p.nid)}{cell('کدپستی', p.zip)}{cell('تلفن', p.phone)}{blank('b2')}
    {cell('شهر', p.city)}{cell('استان', p.prov)}{blank('b3')}{blank('b4')}
    {cell('نشانی', p.addr, true)}
  </div></div>);
};
const TYPE_FA = { 1: 'نوع یک', 2: 'نوع دو', 3: 'نوع سه' } as Record<number, string>;
const natLabel = (t?: number | null, nid?: string | null) => (t === 1 ? 'نام شخص حقیقی' : t === 2 ? 'نام شخص حقوقی' : t === 4 ? 'نام' : nid && /^\d{10}$/.test(nid) ? 'نام شخص حقیقی' : 'نام شخص حقوقی');

type PrintData = Awaited<ReturnType<typeof getInvoiceForPrint>>;

/** یک فاکتور چاپی (چند صفحه‌ای). هم صفحه‌ی چاپ تکی و هم «چاپ از شماره تا شماره» از آن استفاده می‌کنند. */
export function InvoiceSheet({ g, units = MU_TITLES }: { g: PrintData; units?: Record<string, string> }) {
  const r = g.invoice; const c = g.customer; const s = g.seller; const sent = r.sendStatus === 'SENT' || r.sendStatus === 'CONFIRMED';
  const title = (PATTERN_TITLE[r.inp] ?? 'صورتحساب') + (SUBJECT_SUFFIX[r.ins] ?? '');
  const wm = r.ins === 3 ? 'ابطال شده' : r.sendStatus === 'REJECTED' ? 'ردشده' : (r.sendStatus === 'DRAFT' || r.sendStatus === 'READY') ? 'پیش‌نویس — فاقد اعتبار' : sent && g.sendEnv === 'sandbox' ? 'نمونه — آزمایشی' : '';
  const showBuyer = r.inty === 1 && r.ins === 1 && r.inp !== 11;
  const ex = g.extra as Record<string, unknown>;
  const extras = Object.keys(EXTRA_LABELS).map((k) => [k, ex[k]] as const).filter(([, v]) => v !== undefined && v !== null && v !== '' && !Array.isArray(v));
  const sg = Array.isArray(ex.sg) ? (ex.sg as { sgid?: string; sgt?: string }[]) : [];
  const setm = SETTLEMENT[r.setm as 1] + (r.setm === 3 ? ` (نقدی ${money(r.cap)} - نسیه ${money(r.insp)})` : '');
  const created = r.createdAt ? `${faDate(r.createdAt)} - ${fa(new Date(r.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }))}` : '—';
  // صفحه‌بندی دستی: سرتیتر و سرستون در هر صفحه تکرار می‌شود و پای صفحه فقط در آخرین صفحه می‌آید.
  // ارتفاع هر ردیف از طول شرح تخمین زده می‌شود (محتاطانه)؛ ردیف نیمه‌شکسته هرگز چاپ نمی‌شود.
  const CAP = 447, FOOT = 142;
  const rowH = (t: string) => Math.max(27, 10 + Math.ceil((t.length || 1) / 56) * 17);
  const pages: (typeof g.items)[] = []; let cur: typeof g.items = []; let used = 0;
  for (const x of g.items) { const h = rowH(x.sstt); if (used + h > CAP && cur.length) { pages.push(cur); cur = []; used = 0; } cur.push(x); used += h; }
  if (used + FOOT > CAP && cur.length) { pages.push(cur); cur = []; }
  pages.push(cur);
  const Header = () => (<>
    <div className="top">
      <div style={{ textAlign: 'right' }}><div><span className="lb">شماره مالیاتی: </span><span className="vl" dir="ltr">{sent && g.taxNo ? g.taxNo : '—'}</span></div><div><span className="lb">تاریخ ثبت: </span><span className="vl">{created}</span></div></div>
      <div className="ti"><b>{title}</b></div>
      <div style={{ textAlign: 'left' }}><div><span className="lb">شماره: </span><span className="vl">{fa(r.serialNo)}</span></div><div><span className="lb">تاریخ: </span><span className="vl">{fa(r.dateJalali)}</span></div></div>
    </div>
    <Party p={{ label: 'فروشنده', nameLabel: natLabel(undefined, s.nationalId), name: s.name, eco: s.economicCode, reg: s.regNo, nid: s.nationalId, zip: s.postalCode, phone: s.phone, city: s.city, prov: s.province, addr: s.address }} />
    {showBuyer && <Party p={{ label: 'خریدار', nameLabel: natLabel(c.personType as number | null, c.nationalId), name: c.name, eco: c.economicCode, reg: c.regNo, nid: c.nationalId ?? c.passportNo, zip: c.postalCode, phone: c.phone, city: c.city, prov: c.province, addr: c.address }} />}
  </>);
  const Cols = () => (<><colgroup>{[4, 30, 9, 10, 11, 9, 11, 8, 8].map((w, i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
    <thead><tr>{['ردیف', 'شرح کالا یا خدمات', 'تعداد', 'مبلغ واحد (ریال)', 'مبلغ قبل از تخفیف (ریال)', 'مبلغ تخفیف (ریال)', 'مبلغ پس از تخفیف (ریال)', 'جمع مالیات و عوارض (ریال)', 'جمع مبلغ پس از تخفیف و مالیات (ریال)'].map((h) => <th key={h}>{h}</th>)}</tr></thead></>);
  let rowNo = 0;
  return (
    <div className="pv" id="pr">
      {pages.map((rows, pi) => { const last = pi === pages.length - 1; return (
        <section key={pi} className="pg">
          {wm && <div className="wm">{wm}</div>}
          <Header />
          {rows.length > 0 && <table className="it"><Cols /><tbody>{rows.map((x) => { rowNo++; let xe: Record<string, unknown> = {}; try { xe = JSON.parse(x.extraJson ?? '{}'); } catch { /* خالی */ }
            return <tr key={x.id}><td>{fa(rowNo)}</td><td className="nm">{x.sstt}</td><td>{fa(x.am)} {x.mu ? (units[x.mu] ?? `(کد ${fa(x.mu)})`) : ''}</td><td>{money(r.inp === 2 && xe.cfee ? Number(xe.cfee) : x.fee)}</td><td>{money(x.prdis)}</td><td>{money(x.dis ?? 0)}</td><td>{money(x.adis)}</td><td>{money(Number(x.vam) + Number(x.odam ?? 0) + Number(x.olam ?? 0))}</td><td>{money(x.tsstam)}</td></tr>; })}</tbody></table>}
          {last && (<>
            <div className="bt2">
              <table className="tt" style={{ width: '100%' }}><tbody>
                <tr><td>جمع پس از تخفیف</td><td>{money(r.tadis)} ریال</td></tr>
                <tr><td>مالیات و عوارض</td><td>{money(Number(r.tvam) + Number(r.todam))} ریال</td></tr>
                <tr className="g"><td>مبلغ قابل پرداخت</td><td>{money(r.tbill)} ریال</td></tr></tbody></table>
              <div>
                <div className="wd">{numberToWords(Number(r.tbill))} ریال</div>
                <div className="note"><b>نوع صورتحساب:</b> {TYPE_FA[r.inty] ?? INVOICE_TYPES[r.inty as 1]} &nbsp;|&nbsp; <b>موضوع:</b> {INVOICE_SUBJECTS[r.ins as 1]} &nbsp;|&nbsp; <b>روش تسویه:</b> {setm}</div>
                {extras.length > 0 && <div className="note">{extras.map(([k, v]) => `${EXTRA_LABELS[k]}: ${k === 'ft' ? (FLIGHT_TYPE[String(v)] ?? v) : v}`).join(' | ')}</div>}
                {sg.length > 0 && <div className="note">کالاهای حمل‌شده: {sg.map((q) => `${q.sgid ?? ''} ${q.sgt ?? ''}`.trim()).join('، ')}</div>}
                {r.superseded && <div className="note">این صورتحساب با صورتحساب دیگری جایگزین شده است.</div>}
              </div>
            </div>
            <div className="sg"><div>مهر و امضاء فروشنده</div><div>مهر و امضاء خریدار</div></div></>)}
          <div className="pn">صفحه {fa(pi + 1)} از {fa(pages.length)}</div>
        </section>); })}
    </div>
  );
}
