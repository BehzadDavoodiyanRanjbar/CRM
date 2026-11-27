import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa, pct } from '@/components/ui';
import { managerDashboard } from '@/lib/dal/reports';
import { financeSummary } from '@/lib/dal/finance';
import { onboardingStatus } from '@/lib/dal/onboarding';
import './dashboard.css';

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const money = (n: number) => (n >= 1e9 ? `${fa((n / 1e9).toFixed(1).replace(/\.0$/, ''))} میلیارد` : n >= 1e6 ? `${fa(Math.round(n / 1e5) / 10)} میلیون` : fa(n.toLocaleString('en-US')));
const Ring = ({ v }: { v: number }) => {
  const r = 62, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, v));
  return (<div className="dg-ring" dir="rtl"><svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true">
    <circle cx="75" cy="75" r={r} fill="none" stroke="#ffffff1c" strokeWidth="12" />
    <circle cx="75" cy="75" r={r} fill="none" stroke="url(#dgr)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
    <defs><linearGradient id="dgr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2f6bff" /><stop offset="1" stopColor="#34d399" /></linearGradient></defs></svg>
    <b>{pct(p)}</b><em>پیشرفت کلی</em></div>);
};

export default guarded(async function Dashboard() {
  const { ctx, name, wrap } = await pageCtx();
  const d = await managerDashboard(ctx);
  const k = d.kpi;
  const f = ctx.role === 'FIRM_MANAGER' ? (await financeSummary(ctx)) : null;
  const ob = ctx.role === 'FIRM_MANAGER' ? await onboardingStatus(ctx) : null;
  const obNext = ob?.steps.find((x) => !x.done && !x.optional);
  const maxM = f ? Math.max(1, ...f.monthly) : 1;
  let i = 0; const st = () => ({ ['--i' as string]: i++ }) as React.CSSProperties;
  const maxItems = Math.max(1, ...d.staff.map((s) => s.total));
  return wrap(
    <div className="dg">
      <span className="orb" aria-hidden="true" />
      <div className="dg-head"><div><h1><i />سلام، {name.split(' ')[0] || 'مدیر'}</h1><small>امروز {fa(d.today)} · داشبورد مدیریتی</small></div>
        <Link href="/reports" className="dg-chip b" style={{ padding: '.2rem .9rem' }}>همه‌ی گزارش‌ها ←</Link></div>

      {ob && !ob.complete && obNext && <section className="dg-card" style={{ marginBottom: '1rem', ...st() }}>
        <h2>راه‌اندازی موسسه: {fa(ob.done)} از {fa(ob.total)} مرحله <Link href="/start">همه‌ی مراحل</Link></h2>
        <div className="dg-track" style={{ marginBottom: '.7rem' }}><i style={{ width: `${(ob.done / ob.total) * 100}%` }} /></div>
        <p style={{ margin: 0 }}>قدم بعدی: <b>{obNext.title}</b> — <Link href={obNext.href} style={{ color: 'var(--gold2)' }}>شروع ←</Link></p>
      </section>}

      <section className="dg-card dg-kpis" style={st()}>
        <div className="dg-kpi"><span>پروژه‌های فعال</span><b>{fa(k.projects)}</b></div>
        <div className="dg-kpi"><span>پیشرفت کلی (آیتم‌های انجام‌شده)</span><b>{pct(k.progress)}</b></div>
        <div className="dg-kpi"><span>عقب‌افتاده و بحرانی</span><b>{fa(k.overdue + k.critical)}</b>{k.critical > 0 && <span className="dg-chip r">{fa(k.critical)} بحرانی</span>}</div>
        <div className="dg-kpi"><span>در انتظار تأیید</span><b>{fa(k.waiting)}</b>{k.needsDocs > 0 && <span className="dg-chip a">{fa(k.needsDocs)} نیازمند مدرک</span>}</div>
      </section>

      {f && <div className="dg-grid" style={{ marginBottom: '1rem' }}>
        <section className="dg-card" style={st()}><h2>درآمد ماهانه‌ی سال {fa(f.year)} <Link href="/finance">درآمد و مطالبات</Link></h2>
          {f.thisYear === 0 ? <p className="dg-empty">هنوز دریافتی‌ای برای این سال ثبت نشده است. از صفحه‌ی هر پروژه «ثبت دریافتی» را بزنید.</p> :
            <div className="dg-cols">{f.monthly.map((v, m) => <div key={m} className="dg-col" title={`${MONTHS[m]}: ${fa(v.toLocaleString('en-US'))} ریال`}><i className={m + 1 === f.month ? '' : 'hot'} style={{ height: `${Math.max(v ? 8 : 2, Math.round((v / maxM) * 96))}px`, opacity: m + 1 === f.month ? 1 : .55 }} /><span>{fa(m + 1)}</span></div>)}</div>}
          <div className="dg-kv" style={{ marginTop: '.8rem' }}><div>دریافتی امسال<b>{money(f.thisYear)} ریال</b></div><div>دریافتی این ماه<b>{money(f.thisMonth)} ریال</b></div><div>جمع قراردادها<b>{money(f.contracted)} ریال</b></div></div>
        </section>
        <section className="dg-card" style={st()}><h2>مطالبات <Link href="/finance">همه</Link></h2>
          <div style={{ marginBottom: '.8rem' }}><div style={{ color: 'var(--mut)', fontSize: '.8rem' }}>جمع مانده از مشتریان</div><b style={{ fontSize: '1.5rem', fontWeight: 800 }}>{money(f.receivable)} ریال</b></div>
          {f.debtors.length === 0 ? <p className="dg-empty">{f.configured === 0 ? 'حق‌الزحمه‌ای برای پروژه‌ها ثبت نشده است.' : 'مطالبه‌ی معوقی نیست.'}</p> : <div className="dg-list">{f.debtors.map((x) => <div key={x.customer}><span>{x.customer}<small>{fa(x.projects)} پروژه</small></span><span className="dg-chip r">{money(x.balance)}</span></div>)}</div>}
        </section></div>}

      <div className="dg-grid">
        <section className="dg-card" style={st()}><h2>پروژه‌ها (نیازمند توجه‌ترین‌ها) <Link href="/projects">همه‌ی پروژه‌ها</Link></h2>
          {d.projects.length === 0 ? <p className="dg-empty">پروژه‌ای ثبت نشده است.</p> : <div className="dg-bars">{d.projects.map((p) => (
            <div key={p.project + p.customer} className="dg-bar"><div className="row"><span>{fa(p.project)} <small>— {p.customer}</small></span>
              <span>{pct(p.physical)}{p.overdue > 0 && <span className="dg-chip r">{fa(p.overdue)} عقب‌افتاده</span>}</span></div>
              <div className="dg-track"><i style={{ width: `${p.physical * 100}%` }} /><u style={{ width: `${p.approved * 100}%` }} /></div></div>))}</div>}
          <p className="dg-empty" style={{ marginBottom: 0 }}>نوار آبی: پیشرفت فیزیکی · نوار سبز: بخش تأییدشده</p>
        </section>
        <section className="dg-card" style={st()}><h2>وضعیت کلی</h2>
          <Ring v={k.progress} />
          <div className="dg-kv"><div>کل آیتم‌ها<b>{fa(k.items)}</b></div><div>انجام‌شده<b>{fa(k.done)}</b></div><div>تیکت و درخواست باز مشتریان<b>{fa(k.openSupport)}</b></div></div>
        </section>
      </div>

      <div className="dg-grid three">
        <section className="dg-card" style={st()}><h2>عملکرد تیم‌ها <Link href="/reports/teams">جزئیات</Link></h2>
          {d.teams.length === 0 ? <p className="dg-empty">تیمی نیست.</p> : <div className="dg-cols">{d.teams.slice(0, 7).map((t) => (
            <div key={t.team} className="dg-col" title={`${t.team}: ${pct(t.progress)}`}><i className={t.overdue > 0 ? 'hot' : ''} style={{ height: `${Math.max(6, t.progress * 100)}%` }} /><span>{fa(Math.round(t.progress * 100))}٪</span><span>{t.team}</span></div>))}</div>}
        </section>
        <section className="dg-card" style={st()}><h2>بار کاری کارکنان <Link href="/reports/staff">جزئیات</Link></h2>
          {d.staff.length === 0 ? <p className="dg-empty">آیتمی محول نشده است.</p> : <div className="dg-bars">{d.staff.slice(0, 6).map((s) => (
            <div key={s.name} className="dg-bar"><div className="row"><span>{s.name}</span><small>{fa(s.done)} از {fa(s.total)}</small></div>
              <div className="dg-track"><i style={{ width: `${(s.total / maxItems) * 100}%`, opacity: .45 }} /><u style={{ width: `${(s.done / maxItems) * 100}%`, background: '#34d399' }} /></div></div>))}</div>}
        </section>
        <section className="dg-card" style={st()}><h2>تأییدهای در انتظار <Link href="/reports/approvals">همه</Link></h2>
          {d.approvalItems.length === 0 ? <p className="dg-empty">مورد منتظر تأییدی نیست.</p> : <div className="dg-list">{d.approvalItems.map((a, j) => <div key={j}><span>{a.item}<small>{a.customer}</small></span><span className="dg-chip b">{a.waiting}</span></div>)}</div>}
        </section>
      </div>

      <div className="dg-grid" style={{ marginTop: '1rem', gridTemplateColumns: undefined }}>
        <section className="dg-card" style={st()}><h2>آیتم‌های عقب‌افتاده و بحرانی <Link href="/reports/overdue">همه</Link></h2>
          {d.overdueItems.length === 0 ? <p className="dg-empty">مورد عقب‌افتاده‌ای نیست.</p> : <div className="dg-list">{d.overdueItems.map((o, j) => <div key={j}><span>{o.item}<small>{o.customer} · {o.assignee}</small></span><span className={`dg-chip ${o.status.includes('بحران') ? 'r' : 'a'}`}>{fa(o.late)} روز</span></div>)}</div>}
        </section>
        <section className="dg-card" style={st()}><h2>پشتیبانی مشتریان <Link href="/tickets">تیکت‌ها</Link></h2>
          {d.support.length === 0 ? <p className="dg-empty">تیکت یا درخواست بازی نیست.</p> : <div className="dg-list">{d.support.map((s, j) => <div key={j}><span>{s.title}<small>{s.type} · {s.customer}</small></span><span className={`dg-chip ${s.age > 3 ? 'a' : 'g'}`}>{fa(s.age)} روز</span></div>)}</div>}
        </section>
      </div>
    </div>);
});
