/** مغایرت‌گیری صورتحساب‌های سامانه مودیان با گزارش‌های نرم‌افزار حسابداری (بدون هوش مصنوعی؛ همه‌چیز قاعده‌محور و قابل توضیح). */
export const DATASETS = ['MOODIAN_SALES', 'MOODIAN_PURCHASES', 'ACC_SALES', 'ACC_PURCHASES', 'ACC_EXPENSES'] as const;
export type Dataset = (typeof DATASETS)[number];
export const DATASET_LABELS: Record<Dataset, string> = {
  MOODIAN_SALES: 'سامانه مودیان — فروش', MOODIAN_PURCHASES: 'سامانه مودیان — خرید',
  ACC_SALES: 'نرم‌افزار حسابداری — فروش', ACC_PURCHASES: 'نرم‌افزار حسابداری — خرید', ACC_EXPENSES: 'نرم‌افزار حسابداری — هزینه‌ها',
};
export const isMoodian = (d: Dataset) => d === 'MOODIAN_SALES' || d === 'MOODIAN_PURCHASES';
export const isSalesSide = (d: Dataset) => d === 'MOODIAN_SALES' || d === 'ACC_SALES';

/** وضعیت صورتحساب در سامانه مودیان */
export type InvKind = 'NORMAL' | 'CORRECTION' | 'RETURN' | 'CANCELLED' | 'REJECTED' | 'PENDING';

export interface InvRow {
  dataset: Dataset; rowNo: number;
  invoiceNo: string | null; taxId: string | null; date: string | null; // تاریخ شمسی 1405/07/12
  cpId: string | null; cpName: string | null;
  net: number | null; vat: number | null; total: number | null;
  status: string | null; subject: string | null; note: string | null; kind: InvKind;
}

export interface Params { year: number; quarter: 1 | 2 | 3 | 4; toleranceRial: number; dateDays: number }
export const DEFAULT_PARAMS = { toleranceRial: 1000, dateDays: 7 } as const;
export const QUARTER_LABELS = ['', 'بهار (فروردین تا خرداد)', 'تابستان (تیر تا شهریور)', 'پاییز (مهر تا آذر)', 'زمستان (دی تا اسفند)'] as const;
