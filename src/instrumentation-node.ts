import { getDb, migrateDb, resetDb } from '@/db';
import { retryUntil } from '@/lib/retry';
import { flushOutbox } from '@/lib/mail';
import { runReminders } from '@/lib/dal/reminders';

// Retries pending notification e-mails every minute.
export async function startMailRetry() {
  await retryUntil(async () => { try { await migrateDb(getDb()); } catch (e) { await resetDb(); throw e; } }, {
    timeoutMs: 10 * 60_000, delayMs: 2_000, maxDelayMs: 15_000,
    onError: (e, n) => console.error(`[db] اتصال یا به‌روزرسانی دیتابیس ناموفق بود (تلاش ${n}); دوباره تلاش می‌شود:`, e instanceof Error ? e.message : e),
  });   // ساخت/به‌روزرسانی جدول‌ها پیش از پذیرش اولین درخواست
  setInterval(async () => { try { await flushOutbox(getDb()).catch(() => undefined); } catch { /* database not ready yet */ } }, 60_000).unref();
  // یادآوری‌ها: هر ساعت یک بار بررسی می‌شود؛ ارسال فقط ۸ تا ۲۰ به وقت تهران و هر پیام فقط یک بار (reminder_log)
  if (process.env.REMINDERS_AUTORUN !== '0') setInterval(async () => { try { await runReminders(getDb()); } catch (e) { console.error('[reminders]', e instanceof Error ? e.message : e); } }, 60 * 60_000).unref();
}
