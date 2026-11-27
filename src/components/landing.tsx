import Link from 'next/link';
import { BRAND } from '@/lib/brand';
import './landing.css';

const P: Record<string, string> = {
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  build: '<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6M9 11h.01M15 11h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3 3 0 010 5.6M18 14.8c1.8.7 3 2.4 3 5.2"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
};
const Icon = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] }} />;

const PAINS = [
  ['فایل‌های اکسل پراکنده', 'هر کارمند چک‌لیست خودش را دارد', 'نسخه‌ها گم می‌شوند و کسی نمی‌داند آخرین وضعیت پرونده چیست.', 'یک چک‌لیست زنده برای هر پروژه، با درصد پیشرفت وزنی و گزارش آماده.'],
  ['کار بی‌صاحب', 'معلوم نیست چه کسی چه کاری را کی تحویل می‌دهد', 'پیگیری با تماس و پیام‌رسان انجام می‌شود و تأخیرها دیر دیده می‌شوند.', 'ارجاع هر آیتم به کارمند با تاریخ برنامه، کارتابل شخصی و فهرست آیتم‌های عقب‌افتاده.'],
  ['تأیید شفاهی و بی‌سند', 'کنترل کیفیت به حافظه‌ی افراد وابسته است', 'بعداً نمی‌شود نشان داد چه کسی، چه چیزی را تأیید کرده است.', 'تأیید دو مرحله‌ای (سرپرست، سپس مدیر) با ثبت زمان؛ با تغییر داده، تأییدها صفر می‌شود.'],
] as const;

const FEATURES: Array<[string, string, string, boolean?]> = [
  ['list', 'چک‌لیست‌ساز از قالب آماده', 'ماژول‌ها و آیتم‌ها را انتخاب کنید (با «انتخاب همه»)، آیتم اضافه یا حذف کنید، و سال بعد با یک کلیک از چک‌لیست سال قبل کپی بگیرید.', true],
  ['build', 'چک‌لیست اختصاصی موسسه', 'چک‌لیست‌های خودتان را با نام و دسته‌بندی دلخواه بسازید؛ برای هر بخش و آیتم دستورالعمل و فایل راهنما بگذارید. سرپرست‌ها از مدیر «درخواست» می‌دهند.'],
  ['shield', 'تأیید دو مرحله‌ای', 'هر آیتم پس از اجرا باید ابتدا توسط سرپرست و سپس مدیر موسسه تأیید شود.'],
  ['table', 'کاربرگ و جدول‌های ثبت', 'کاربرگ ثبت پاسخ و نتیجه‌ی آزمون و جدول‌های ثبتی مثل ثبت ریسک، با کد، امتیاز و سطح ریسک خودکار و خروجی اکسل.', true],
  ['chart', 'نه گزارش استاندارد', 'پیشرفت پروژه‌ها، عملکرد تیم‌ها و کارمندان، عقب‌افتاده‌ها، صف تأیید، مغایرت‌ها، ریسک و مشتریان؛ با چاپ و خروجی اکسل.'],
  ['users', 'تیم، نقش و پورتال مشتری', 'چهار نقش (مدیر، سرپرست، کارمند، مشتری)؛ مشتری با ورود جداگانه پیشرفت را می‌بیند، فایل می‌فرستد و تیکت ثبت می‌کند.'],
  ['cal', 'ساخته‌شده برای ایران', 'راست‌به‌چپ، تقویم شمسی و ارقام فارسی؛ نه ترجمه‌ی یک نرم‌افزار خارجی.'],
];

const STEPS = [
  ['۱', 'ثبت‌نام رایگان', 'با ایمیل و کد امنیتی در یک دقیقه موسسه‌ی خود را بسازید؛ بدون کارت بانکی.'],
  ['۲', 'تیم و مشتریان', 'تیم‌ها، کارمندان، مشتریان و پرونده‌های سالانه را تعریف کنید.'],
  ['۳', 'ساخت چک‌لیست', 'از قالب آماده، قالب اختصاصی موسسه یا چک‌لیست سال قبل شروع کنید.'],
  ['۴', 'اجرا، تأیید، گزارش', 'ارجاع، تأیید سرپرست و مدیر، و گزارش و خروجی اکسل.'],
] as const;

const SETS = [
  ['چک‌لیست حسابداری', '۳۵ ماژول · ۱۶۷ آیتم'],
  ['حسابرسی مالیاتی', '۴۳ ماژول · ۶۶۷ آیتم'],
  ['حسابرسی تأمین اجتماعی (بیمه)', '۴۷ ماژول · ۳۵۴ آیتم'],
  ['حسابرسی داخلی (با کاربرگ‌ها)', '۲۷ ماژول · ۲۱۶ آیتم'],
  ['حسابرسی عملیاتی (با کاربرگ‌ها)', '۳۲ ماژول · ۱۹۲ آیتم'],
] as const;

const FAQ = [
  ['آیا برای ۱۵ روز آزمایشی کارت بانکی لازم است؟', 'خیر. فقط اطلاعات موسسه، موبایل و ایمیل لازم است. ایمیل شما با لینک تأیید بررسی می‌شود و همه‌ی امکانات سامانه ۱۵ روز در دسترس است.'],
  ['بعد از ۱۵ روز چه می‌شود؟', 'ورود بسته می‌شود ولی اطلاعات شما نگهداری می‌شود. با پشتیبانی تماس بگیرید تا حساب شما فعال شود و کار را از همان‌جا ادامه دهید.'],
  ['داده‌های موسسه‌ی من چقدر محفوظ است؟', 'هر موسسه فقط داده‌ی خودش را می‌بیند؛ گذرواژه‌ها رمزنگاری‌شده (bcrypt) ذخیره می‌شوند، ورود با کد امنیتی و محدودیت تلاش محافظت شده و از اطلاعات هر شب نسخه‌ی پشتیبان گرفته می‌شود.'],
  ['آیا قالب‌ها جای قضاوت حرفه‌ای حسابرس را می‌گیرند؟', 'خیر. قالب‌ها بر پایه‌ی فایل‌های مرجع تهیه شده‌اند و ابزار کمکی‌اند. مراجع قانونی داخل آن‌ها باید با آخرین مقررات تطبیق داده شود.'],
  ['می‌توانم چک‌لیست خودم را بسازم؟', 'بله. مدیر موسسه چک‌لیست اختصاصی با بخش، آیتم، دستورالعمل، فایل راهنما و ستون‌های ورودی دلخواه می‌سازد؛ سرپرست‌ها درخواست می‌دهند.'],
] as const;

function ProductMock() {
  const groups: Array<[string, number]> = [['حسابداری', 92], ['مالیات', 78], ['بیمه و حقوق', 64], ['کنترل داخلی', 51], ['صورت‌های مالی', 33]];
  const rows: Array<[string, string, string, string, string]> = [
    ['بررسی اظهارنامه‌ی عملکرد و تراز آزمایشی', 'انجام شد', 'g', 'تأیید مدیر', 'علی رضایی'],
    ['تطبیق دفاتر قانونی با اسناد پشتیبان', 'انجام شد', 'g', 'تأیید سرپرست', 'مریم احمدی'],
    ['کنترل ارزش افزوده‌ی فصل سوم', 'در حال انجام', 'b', '—', 'سارا کریمی'],
    ['تطبیق لیست بیمه با حقوق و دستمزد', 'نیازمند مدرک', 'y', '—', 'علی رضایی'],
    ['مغایرت موجودی انبار با دفاتر', 'عقب‌افتاده', 'r', '—', 'رضا موسوی'],
  ];
  return (
    <div className="lp-stagewrap">
      <div className="lp-wrap">
        <div className="lp-win" role="img" aria-label="نمای نمونه از داشبورد پروژه‌ی حسابرسی در سامانه">
          <div className="lp-bar"><i /><i /><i /><span>crm.mointaraz</span></div>
          <div className="lp-app">
            <div className="lp-apphead">
              <div><b>پروژه‌ی حسابرسی مالیاتی ۱۴۰۴</b><small>شرکت نمونه‌ی صنعتی · تیم الف · شروع ۱۴۰۴/۰۱/۰۱</small></div>
              <span className="lp-chip b">در حال اجرا</span>
            </div>
            <div className="lp-kpis">
              <div className="lp-kpi"><span>پیشرفت وزنی</span><b className="t">۶۸٪</b></div>
              <div className="lp-kpi"><span>تأییدشده</span><b>۵۴٪</b></div>
              <div className="lp-kpi"><span>در انتظار تأیید</span><b className="o">۱۲</b></div>
              <div className="lp-kpi"><span>عقب‌افتاده</span><b className="rr">۳</b></div>
            </div>
            <div className="lp-cols">
              <div className="lp-card"><h4>پیشرفت به تفکیک گروه</h4>
                <div className="lp-prog">{groups.map(([n, v]) => <div key={n}><div className="row"><span>{n}</span><span>{String(v).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])}٪</span></div><div className="tr"><i style={{ width: `${v}%` }} /></div></div>)}</div>
              </div>
              <div className="lp-card"><h4>آیتم‌های چک‌لیست</h4>
                <div className="lp-rows">{rows.map(([t, s, c, a, who]) => <div key={t}><span>{t}<br /><em>{who}</em></span><span className={`lp-chip ${c}`}>{s}</span><span className="lp-chip n">{a}</span></div>)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="lp-demo">نمایی از محیط سامانه با داده‌ی نمونه</p>
    </div>
  );
}

export function Landing() {
  const c = BRAND.contact;
  const hasContact = !!(c.website || c.phone || c.whatsapp || c.mobile || c.email || c.address);
  return (
    <div className="lp">
      <header className="lp-nav"><div className="lp-wrap">
        <Link href="/" className="lp-brand"><img src="/logo-white.png" alt="" width={58} height={38} /><span>{BRAND.company}</span></Link>
        <nav className="lp-links" aria-label="بخش‌های صفحه"><a href="#features">امکانات</a><a href="#how">چطور کار می‌کند</a><a href="#library">قالب‌ها</a><a href="#faq">پرسش‌ها</a>{hasContact && <a href="#contact">تماس</a>}</nav>
        <div className="lp-navcta"><Link href="/login" className="lp-btn lp-ghost">ورود</Link><Link href="/signup" className="lp-btn lp-gold">ثبت‌نام رایگان</Link></div>
      </div></header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-up">
            <span className="lp-pill"><i />۱۵ روز آزمایشی رایگان، بدون کارت بانکی</span>
            <h1>سامانه مدیریت موسسات حسابداری و حسابرسی</h1>
            <div className="lp-actions"><Link href="/signup" className="lp-btn lp-gold lp-lg">شروع ۱۵ روز رایگان</Link><a href="#features" className="lp-btn lp-ghost lp-lg">دیدن امکانات</a></div>
            <div className="lp-assure"><span>ثبت‌نام در یک دقیقه</span><span>تأیید با ایمیل</span><span>بدون نیاز به نصب</span></div>
          </div>
          <ProductMock />
        </section>

        <section className="lp-metrics"><div className="lp-wrap">
          {[['۵', 'مجموعه قالب آماده'], ['+۱٬۵۰۰', 'آیتم چک‌لیست آماده'], ['۹', 'گزارش استاندارد'], ['۴', 'نقش کاربری']].map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
        </div></section>

        <section className="lp-sec"><div className="lp-wrap">
          <div className="lp-center"><span className="lp-eyebrow">چرا یک سامانه‌ی اختصاصی؟</span><h2>مشکلات همیشگی پرونده‌های حسابرسی، یک‌بار برای همیشه</h2></div>
          <div className="lp-pain">{PAINS.map(([k, t, d, ok]) => <article key={k} className="lp-pc"><div className="x">{k}</div><h3>{t}</h3><p>{d}</p><div className="ok">{ok}</div></article>)}</div>
        </div></section>

        <section id="features" className="lp-sec"><div className="lp-wrap">
          <div className="lp-center"><span className="lp-eyebrow">امکانات</span><h2>هرچه برای کنترل کار موسسه لازم دارید</h2><p className="lp-sub">فقط امکاناتی که همین حالا در سامانه کار می‌کنند.</p></div>
          <div className="lp-bento">{FEATURES.map(([ic, t, d, wide]) => <article key={t} className={`lp-ft${wide ? ' wide' : ''}`}><div className="lp-ico"><Icon n={ic} /></div><h3>{t}</h3><p>{d}</p></article>)}</div>
        </div></section>

        <section id="how" className="lp-sec"><div className="lp-wrap">
          <div className="lp-center"><span className="lp-eyebrow">شروع کار</span><h2>چهار قدم تا کار منظم</h2></div>
          <div className="lp-steps">{STEPS.map(([n, t, d]) => <div key={n} className="lp-step"><i>{n}</i><h3>{t}</h3><p>{d}</p></div>)}</div>
        </div></section>

        <section id="library" className="lp-sec"><div className="lp-wrap">
          <span className="lp-eyebrow">کتابخانه‌ی قالب‌ها</span><h2>پنج مجموعه‌ی آماده، همین امروز</h2>
          <div className="lp-libs">{SETS.map(([n, s]) => <div key={n} className="lp-lib"><b>{n}</b><span>{s}</span></div>)}</div>
          <p className="lp-note">قالب‌ها بر پایه‌ی فایل‌های مرجع تهیه شده‌اند و ابزار کمکی‌اند؛ مراجع قانونی داخل آن‌ها باید با آخرین مقررات تطبیق داده شود و جای قضاوت حرفه‌ای حسابرس را نمی‌گیرند.</p>
        </div></section>

        <section id="faq" className="lp-sec"><div className="lp-wrap">
          <div className="lp-center"><span className="lp-eyebrow">پرسش‌های پرتکرار</span><h2>پیش از شروع بدانید</h2></div>
          <div className="lp-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div></section>

        <div className="lp-wrap"><section className="lp-final">
          <h2>۱۵ روز همه‌ی امکانات، رایگان</h2>
          <p>حساب موسسه‌ی شما بعد از تأیید ایمیل ساخته می‌شود. بدون تعهد و بدون کارت بانکی.</p>
          <Link href="/signup" className="lp-btn lp-gold lp-lg">ثبت‌نام رایگان</Link>
        </section></div>
      </main>

      <footer id="contact" className="lp-foot"><div className="lp-wrap">
        <div><div className="lp-brand"><img src="/logo-white.png" alt="" width={78} height={52} /></div><b>{BRAND.company}</b><br />{BRAND.product}</div>
        {hasContact && <div>
          {c.website && <div>وب‌سایت: <a href={`https://${c.website}`} dir="ltr" rel="noopener">{c.website}</a></div>}
          {c.mobile && <div>موبایل: <a href={`tel:${c.mobile}`} dir="ltr">{c.mobile}</a></div>}
          {c.phone && <div>تلفن: <span dir="ltr">{c.phone}</span></div>}
          {c.whatsapp && <div>واتساپ: <span dir="ltr">{c.whatsapp}</span></div>}
          {c.email && <div>ایمیل: <a href={`mailto:${c.email}`} dir="ltr">{c.email}</a></div>}
          {c.address && <div>نشانی: {c.address}</div>}
        </div>}
        <div><Link href="/login">ورود</Link> · <Link href="/signup">ثبت‌نام</Link></div>
      </div></footer>
    </div>
  );
}
