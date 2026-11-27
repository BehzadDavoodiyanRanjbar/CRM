import { guarded, pageCtx } from '@/components/page';
import { need } from '@/lib/dal/core';
import { Flash, faDate } from '@/components/ui';
import { smsConfigured } from '@/lib/sms';
import { getReminderSettings, recentReminders } from '@/lib/dal/reminders';
import { runRemindersNowAction, saveReminderSettingsAction } from '../../actions';

const KIND_LABELS: Record<string, string> = { REMIND_ITEMS: 'کارهای نزدیک مهلت', REMIND_APPROVALS: 'منتظر تأیید', REMIND_TICKETS: 'تیکت بی‌پاسخ', REMIND_CONTRACT: 'پایان قرارداد', REMIND_RECEIVABLES: 'مطالبات' };

export default guarded(async function Reminders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx(); need(ctx, 'email.settings');
  const s = await getReminderSettings(ctx); const log = await recentReminders(ctx);
  const ck = (n: string, label: string, v: boolean) => <label className="text-sm flex items-center gap-2"><input type="checkbox" name={n} value="1" defaultChecked={v} /> {label}</label>;
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">یادآوری‌ها و اتوماسیون</h1>
    <p className="text-sm text-slate-600 mb-4">سامانه هر ساعت بررسی می‌کند و فقط بین ساعت ۸ تا ۲۰ (وقت تهران) یادآوری می‌فرستد؛ هر یادآوری فقط یک بار (آیتم‌ها و تأییدها و تیکت‌ها روزی یک بار) ارسال می‌شود. یادآوری همیشه در «اعلان‌ها» می‌آید؛ ایمیل فقط اگر تنظیمات ایمیل موسسه کامل باشد و کاربر ایمیل داشته باشد؛ پیامک فقط وقتی سرویس پیامک سامانه فعال باشد و کاربر موبایل داشته باشد.</p>
    <Flash sp={sp} />
    <form action={saveReminderSettingsAction} className="card grid gap-4 md:grid-cols-2 mb-4">
      <div className="space-y-2"><h2 className="font-semibold">کانال‌ها</h2>
        {ck('enabled', 'یادآوری‌ها روشن باشد', s.enabled)}{ck('email', 'علاوه بر اعلان، ایمیل هم بفرست', s.email)}{ck('sms', 'پیامک هم بفرست', s.sms)}
        <p className="text-xs text-slate-500">{smsConfigured() ? 'سرویس پیامک سامانه فعال است. موبایل هر کاربر را در «کاربران» وارد کنید.' : 'سرویس پیامک هنوز فعال نشده؛ با تنظیم SMS_PROVIDER و SMS_API_KEY در سرور فعال می‌شود. تا آن زمان تیک پیامک اثری ندارد.'}</p></div>
      <div className="space-y-2"><h2 className="font-semibold">چه چیزهایی یادآوری شود</h2>
        {ck('k_items', 'کارهای نزدیک مهلت یا عقب‌افتاده (به مسئول هر آیتم)', s.kinds.items)}{ck('k_approvals', 'آیتم‌های منتظر تأیید (سرپرست و مدیر)', s.kinds.approvals)}{ck('k_tickets', 'تیکت‌های بی‌پاسخ مشتری', s.kinds.tickets)}{ck('k_contracts', 'نزدیک شدن پایان قرارداد (به مدیر)', s.kinds.contracts)}{ck('k_receivables', 'مطالبات هفتگی (به مدیر)', s.kinds.receivables)}</div>
      <div className="md:col-span-2 grid gap-3 sm:grid-cols-3">
        <div><label className="lbl">«نزدیک مهلت» یعنی تا چند روز آینده</label><input name="dueSoonDays" dir="ltr" className="inp w-24" defaultValue={s.dueSoonDays} /></div>
        <div><label className="lbl">تیکت بی‌پاسخ بعد از چند ساعت</label><input name="ticketHours" dir="ltr" className="inp w-24" defaultValue={s.ticketHours} /></div>
        <div><label className="lbl">هشدار پایان قرارداد چند روز قبل</label><input name="contractDays" dir="ltr" className="inp w-24" defaultValue={s.contractDays} /></div></div>
      <div className="md:col-span-2"><button className="btn">ذخیره</button></div>
    </form>
    <form action={runRemindersNowAction} className="card mb-6 flex flex-wrap items-center gap-3"><button className="btn-ghost">اجرای دستی همین حالا</button><span className="text-sm text-slate-600">یادآوری‌هایی را که امروز هنوز فرستاده نشده می‌فرستد (فارغ از ساعت).</span></form>
    <h2 className="font-semibold mb-2">آخرین یادآوری‌های ارسال‌شده</h2>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">زمان</th><th className="p-2">نوع</th><th className="p-2">گیرنده</th><th className="p-2">کانال</th></tr></thead><tbody>
      {log.length === 0 && <tr><td colSpan={4} className="p-3 text-slate-500">هنوز یادآوری‌ای ارسال نشده است.</td></tr>}
      {log.map((r) => <tr key={r.id} className="border-t"><td className="p-2 whitespace-nowrap">{faDate(r.at)}</td><td className="p-2">{KIND_LABELS[r.kind] ?? r.kind}</td><td className="p-2">{r.user}</td><td className="p-2">{r.channels.replace('app', 'اعلان').replace('email', 'ایمیل').replace('sms', 'پیامک').replace(/,/g, '، ')}</td></tr>)}
    </tbody></table></div>
  </>);
});
