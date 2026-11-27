/**
 * محاسبات فاکتور مؤدیان — بخش ۴ دستورالعمل: همه‌ی مبالغ ریالی با «قطع اعشار» (نه گرد کردن) حساب می‌شود.
 * نرخ‌ها (مالیات ارزش‌افزوده و غیره) هیچ‌جا ثابت نیستند و از ورودی/تنظیمات می‌آیند. نیازمند تأیید با آخرین دستورالعمل.
 */
export function trunc(x: number): number {
  x = Math.round(x * 1e4) / 1e4;
  return x >= 0 ? Math.floor(x + 1e-9) : Math.ceil(x - 1e-9);
}

export interface ItemInput {
  sstid: string; sstt: string; mu?: string | null;
  am: number; fee: number;
  dis?: number | null;
  vra: number;
  odt?: string | null; odr?: number | null; odam?: number | null;   // سایر مالیات و عوارض (odam دستی در صورت وجود)
  olt?: string | null; olr?: number | null; olam?: number | null;   // سایر وجوه قانونی
  /** فروش ارز: cut, cfee, exr, cpr, sovat؛ سایر: nw, cui, vba */
  extra?: { cut?: string; cfee?: number; exr?: number; cpr?: number; sovat?: number; nw?: number; cui?: number; vba?: number } | null;
  /** برگشت از فروش/اصلاحی: شناسه‌ی کالای مرجع */
  refSstid?: string | null;
}
export interface ItemCalc { prdis: number; dis: number; adis: number; vam: number; odam: number; olam: number; tsstam: number }

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** inp: الگوی صورتحساب (۱ فروش، ۲ فروش ارز، ۶ بلیط، ...) */
export function calcItem(inp: number, it: ItemInput): ItemCalc {
  const ex = it.extra ?? {};
  const prdis = inp === 2 ? trunc(num(ex.cfee) * num(ex.exr)) : inp === 6 ? trunc(num(it.fee)) : trunc(num(it.am) * num(it.fee));
  const dis = trunc(num(it.dis));
  const adis = prdis - dis;
  const vam = inp === 2 ? trunc(num(ex.sovat) * num(it.vra) / 100) : trunc(adis * num(it.vra) / 100);
  const odam = it.odam !== null && it.odam !== undefined && String(it.odam) !== '' ? trunc(num(it.odam)) : trunc(adis * num(it.odr) / 100);
  const olam = it.olam !== null && it.olam !== undefined && String(it.olam) !== '' ? trunc(num(it.olam)) : trunc(adis * num(it.olr) / 100);
  return { prdis, dis, adis, vam, odam, olam, tsstam: adis + vam + odam + olam };
}

export interface Totals { tprdis: number; tdis: number; tadis: number; tvam: number; todam: number; tbill: number }
export function calcTotals(rows: ItemCalc[]): Totals {
  const sum = (f: (r: ItemCalc) => number) => rows.reduce((n, r) => n + f(r), 0);
  return { tprdis: sum((r) => r.prdis), tdis: sum((r) => r.dis), tadis: sum((r) => r.adis), tvam: sum((r) => r.vam), todam: sum((r) => r.odam + r.olam), tbill: sum((r) => r.tsstam) };
}
