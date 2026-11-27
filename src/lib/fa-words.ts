/** تبدیل عدد صحیح نامنفی به حروف فارسی (برای «مبلغ به حروف» فاکتور). تا ۱۵ رقم (هزار میلیارد) پشتیبانی می‌شود. */
const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'هزار میلیارد'];

function below1000(n: number): string {
  const p: string[] = []; const h = Math.floor(n / 100); const r = n % 100;
  if (h) p.push(HUNDREDS[h]);
  if (r) p.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ' و ' + ONES[r % 10] : ''));
  return p.join(' و ');
}
export function numberToWords(value: number | bigint | string): string {
  let n = typeof value === 'bigint' ? value : BigInt(Math.trunc(Number(value)));
  if (n === 0n) return 'صفر'; const neg = n < 0n; if (neg) n = -n;
  const groups: number[] = []; while (n > 0n) { groups.push(Number(n % 1000n)); n /= 1000n; }
  if (groups.length > SCALES.length) throw new Error('عدد خیلی بزرگ است');
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) { if (!groups[i]) continue; parts.push(below1000(groups[i]) + (SCALES[i] ? ' ' + SCALES[i] : '')); }
  return (neg ? 'منفی ' : '') + parts.join(' و ');
}
