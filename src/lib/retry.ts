/**
 * تلاش مجدد با فاصله‌ی افزایشی تا موفقیت یا پایان مهلت.
 * برای شروع سرور: اگر SQL Server هنوز بالا نیامده باشد (مثلاً بعد از ریستارت سرور) برنامه منتظر می‌ماند و دوباره تلاش می‌کند.
 * وقتی مهلت تمام شود، آخرین خطا پرتاب می‌شود.
 */
export interface RetryOptions {
  timeoutMs: number;
  delayMs?: number;
  maxDelayMs?: number;
  onError?: (error: unknown, attempt: number) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export async function retryUntil<T>(fn: () => Promise<T>, o: RetryOptions): Promise<T> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = o.now ?? (() => Date.now());
  const start = now();
  const max = o.maxDelayMs ?? 15_000;
  let delay = o.delayMs ?? 2_000;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      o.onError?.(e, attempt);
      if (now() - start + delay > o.timeoutMs) throw e;
      await sleep(delay);
      delay = Math.min(delay * 2, max);
    }
  }
}