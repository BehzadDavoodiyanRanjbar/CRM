/** شماره‌ی مالیاتی ۲۲ کاراکتری — بخش ۶: شناسه‌ی حافظه(۶) + روز(۵ هگز) + سریال(۱۰ هگز) + رقم کنترل (Verhoeff). */
const D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const INV = [0,4,3,2,1,5,6,7,8,9];

export function verhoeff(s: string): number {
  let c = 0; const r = s.split('').reverse();
  for (let i = 0; i < r.length; i++) c = D[c][P[(i + 1) % 8][Number(r[i])]];
  return INV[c];
}

/** لحظه‌ی صدور (میلی‌ثانیه‌ی یونیکس UTC) از تاریخ میلادی YYYY-MM-DD و ساعت HH:mm به وقت تهران (UTC+03:30). */
export function issueMs(gIso: string, hm: string | null | undefined): number {
  const [y, m, d] = gIso.split('-').map(Number); const [h, mi] = String(hm || '12:00').split(':').map(Number);
  return Date.UTC(y, m - 1, d, h || 0, mi || 0, 0) - 3.5 * 3600e3;
}

export function taxId(memId: string, gIso: string, serial: number | bigint, hm: string | null | undefined): string {
  const mem = String(memId).toUpperCase();
  const days = Math.floor(issueMs(gIso, hm) / 864e5); const sn = BigInt(serial);
  const dec = mem.split('').map((ch) => (/\d/.test(ch) ? ch : String(ch.charCodeAt(0)))).join('');
  const ctl = dec + String(days).padStart(6, '0') + sn.toString().padStart(12, '0');
  return mem + days.toString(16).toUpperCase().padStart(5, '0') + sn.toString(16).toUpperCase().padStart(10, '0') + verhoeff(ctl);
}

/** inno در JSON: سریال به هگز با صفر پیش‌پُر تا ۱۰ رقم. */
export const innoOf = (serial: number | bigint) => BigInt(serial).toString(16).toUpperCase().padStart(10, '0');
export const MAX_SERIAL = 0xFFFFFFFFFF;
