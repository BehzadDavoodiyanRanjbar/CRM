import type { ItemInput } from './calc';

export const INVOICE_TYPES = { 1: 'نوع اول', 2: 'نوع دوم', 3: 'نوع سوم' } as const;
export const INVOICE_PATTERNS: Record<number, string> = { 1: 'فروش', 2: 'فروش ارز', 4: 'قرارداد پیمانکاری', 5: 'قبوض خدماتی', 6: 'بلیط هواپیما', 8: 'بارنامه', 11: 'بورس اوراق بهادار مبتنی بر کالا', 13: 'فروش خدمات بیمه‌ای' };
export const INVOICE_SUBJECTS = { 1: 'اصلی', 2: 'اصلاحی', 3: 'ابطالی', 4: 'برگشت از فروش' } as const;
export const SETTLEMENT = { 1: 'نقدی', 2: 'نسیه', 3: 'نقدی/نسیه' } as const;
export const PERSON_TYPES = { 1: 'حقیقی', 2: 'حقوقی', 3: 'مشارکت مدنی', 4: 'اتباع غیرایرانی' } as const;
export const SEND_STATUS = { DRAFT: 'پیش‌نویس', READY: 'آماده ارسال', SENT: 'ارسال‌شده', CONFIRMED: 'تأییدشده', REJECTED: 'ردشده' } as const;
export type SendStatus = keyof typeof SEND_STATUS;
/** نوع دوم فقط برای این الگوها مجاز است. */
export const TYPE2_PATTERNS = [1, 3, 9, 13];

export interface InvoiceInput {
  inty: number; inp: number; ins: number;
  serialNo: number; dateGregorian: string; timeHM: string;
  setm: number; cap?: number | null; insp?: number | null;
  /** فیلدهای اختصاصی الگو و خریدار (crn, billid, ft, lno, ..., tob, bid, tinb, bpc, bbc, bpn, tax17, indati2m, insr) */
  extra?: Record<string, unknown> | null;
  /** بخش «پرداخت‌ها» (اختیاری) — اطلاعات پرداخت از طریق کارتخوان/درگاه */
  payments?: PaymentRow[] | null;
  items: ItemInput[];
}
export interface Party { personType?: number | null; economicCode?: string | null; nationalId?: string | null; postalCode?: string | null; branchCode?: string | null; passportNo?: string | null }
export interface Seller { economicCode: string; taxMemoryId: string; branchCode?: string | null }
export interface RefInvoice {
  taxId: string; ins: number; inty: number; inp: number; dateGregorian: string; sendStatus?: SendStatus | null;
  items?: { sstid: string; am: number; fee: number; vra: number }[];
}
export interface Issue { level: 'error' | 'warning'; field: string; message: string; row?: number }

/** یک ردیف از بخش پرداخت‌ها. iinn شماره سوئیچ، acn پذیرنده، trmn پایانه، trn پیگیری، pcn کارت (ماسک‌شده)، pid شناسه‌ی پرداخت‌کننده، pmt روش پرداخت. */
export interface PaymentRow { iinn?: string; acn?: string; trmn?: string; trn?: string; pcn?: string; pid?: string; pmt: number; pv: number; dateGregorian: string; timeHM: string }
