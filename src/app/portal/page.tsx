import Link from 'next/link';
import { guarded } from '@/components/page';
import { portalCtx } from '@/components/portal';
import { Flash, fa, pct } from '@/components/ui';
import { portalHome } from '@/lib/dal/portal';
import { clientListRequests, clientListTickets, REQUEST_STATUS_LABELS, TICKET_STATUS_LABELS } from '@/lib/dal/support';
import { DOSSIER_LABELS, type DossierType } from '@/lib/labels';
import { clientUploadRequestAction } from '../portal-actions';
import './portal.css';

export default guarded(async function Portal({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams; const { ctx, name, wrap } = await portalCtx();
  const h = await portalHome(ctx); const reqs = (await clientListRequests(ctx)).filter((r) => r.status !== 'CLOSED'); const tks = (await clientListTickets(ctx)).slice(0, 5);
  const withPlan = h.projects.filter((p) => p.hasChecklist);
  const avg = withPlan.length ? withPlan.reduce((n, p) => n + p.progress, 0) / withPlan.length : null;
  return wrap(
    <div className="pt">
      <div className="pt-head"><h1>سلام، {name.split(' ')[0] || 'همکار گرامی'}</h1>
        <p>{h.customer.name} — {h.openRequests > 0 ? `${fa(h.openRequests)} مدرک را باید برای موسسه ارسال کنید` : 'مدرکی از شما درخواست نشده است'}{h.openTickets > 0 ? ` · ${fa(h.openTickets)} تیکت باز دارید` : ''}.</p></div>
      <Flash sp={sp} />
      <div className="pt-grid">
        <section className="pt-card pt-span"><h2>درخواست‌های من <span className="pt-pill">{fa(reqs.length)} مورد</span></h2>
          {reqs.length === 0 && <p className="pt-empty">درخواست بازی وجود ندارد.</p>}
          {reqs.map((r) => <div key={r.id} className="pt-req"><b>{r.title}</b>
            {r.description && <p>{r.description}</p>}
            <div className="meta"><span className={`pt-pill ${r.status === 'OPEN' ? 'amber' : 'green'}`}>{REQUEST_STATUS_LABELS[r.status]}</span>{r.dueDate && <span className="pt-pill red">مهلت {fa(r.dueDate)}</span>}</div>
            {r.files.length > 0 && <ul style={{ fontSize: '.84rem', marginTop: '.5rem' }}>{r.files.map((f) => <li key={f.id}>📎 <a style={{ color: '#1a6ee6' }} href={`/api/client-files/${f.id}`}>{f.name}</a></li>)}</ul>}
            <form action={clientUploadRequestAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/portal" /><input type="file" name="file" required /><button className="pt-btn">ارسال فایل</button></form></div>)}
        </section>

        <section className="pt-card"><h2>وضعیت پروژه‌ها</h2>
          <div className="pt-gray"><div className="pt-big">{fa(h.projects.length)}<small>پروژه</small></div></div>
          <div style={{ marginTop: '.6rem' }}>{h.projects.length === 0 && <p className="pt-empty">هنوز پروژه‌ای برای شما ثبت نشده است.</p>}
            {h.projects.map((p) => <Link key={p.id} href={`/portal/projects/${p.id}`} className="pt-proj"><div className="t"><span>{fa(p.title)}<small>{DOSSIER_LABELS[p.dossierType as DossierType] ?? ''} · سال {fa(p.year)}</small></span>{p.hasChecklist && <span>{pct(p.progress)}</span>}</div>
              {p.hasChecklist ? <div className="pt-track"><i style={{ width: `${p.progress * 100}%` }} /></div> : <small>هنوز برنامه‌ی کار منتشر نشده است.</small>}</Link>)}</div>
        </section>

        <section className="pt-card pt-blue"><h2>پیشرفت کلی کار</h2>
          <div className="pt-big">{avg === null ? '—' : pct(avg)}<small>میانگین پروژه‌ها</small></div>
          {avg !== null && <div className="pt-track" style={{ marginTop: '.8rem' }}><i style={{ width: `${avg * 100}%` }} /></div>}
          <p style={{ fontSize: '.84rem', color: '#cfe0fb', marginTop: '.8rem' }}>{avg === null ? 'پس از انتشار برنامه‌ی کار توسط موسسه، پیشرفت اینجا دیده می‌شود.' : 'بر پایه‌ی آیتم‌های انجام‌شده‌ی پروژه‌هایی که برنامه‌ی کار دارند.'}</p>
        </section>

        <section className="pt-card"><h2>آخرین تیکت‌ها <Link href="/portal/tickets" className="pt-pill blue">تیکت جدید و همه ›</Link></h2>
          {tks.length === 0 ? <p className="pt-empty">تیکتی ثبت نشده است.</p> : <div className="pt-list">{tks.map((t) => <Link key={t.id} href={`/portal/tickets/${t.id}`}><span>{t.subject}</span><span className="pt-pill">{TICKET_STATUS_LABELS[t.status]}</span></Link>)}</div>}
        </section>
      </div>
    </div>);
});
