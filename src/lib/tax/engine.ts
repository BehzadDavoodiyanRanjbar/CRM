/**
 * تراز مالیاتی از روی تراز آزمایشی — کاملاً قاعده‌محور (بدون هوش مصنوعی).
 *  ۱) هر حساب بر اساس نام طبقه‌بندی می‌شود (قابل اصلاح دستی): دارایی، بدهی، سرمایه، درآمد، هزینه.
 *  ۲) سود/زیان حسابداری = درآمدها − هزینه‌ها.
 *  ۳) تعدیلات مالیاتی از روی قاعده‌های نام حساب پیشنهاد می‌شود؛ هر تعدیل قابل فعال/غیرفعال و اصلاح درصد است.
 *  ۴) درآمد مشمول = سود ± تعدیلات − زیان انتقالی؛ مالیات = درآمد مشمول × نرخ؛ قابل پرداخت = مالیات − کسورات.
 * همه‌ی نرخ‌ها و ضوابط (درصد قابل قبول، سقف‌ها، معافیت‌ها) را باید با آخرین مقررات کنترل کرد.
 */
import { searchKey } from '../text';

export const ACC_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE', 'UNKNOWN'] as const;
export type AccType = (typeof ACC_TYPES)[number];
export const ACC_TYPE_LABELS: Record<AccType, string> = { ASSET: 'دارایی', LIABILITY: 'بدهی', EQUITY: 'حقوق صاحبان سهام', INCOME: 'درآمد', EXPENSE: 'هزینه / بهای تمام‌شده', UNKNOWN: 'نامشخص' };

export interface TbLine { id: string; code: string | null; name: string; debit: number | null; credit: number | null; amount: number }
const has = (k: string, words: string[]) => words.some((w) => k.includes(w));

/** طبقه‌بندی حساب بر اساس نام؛ اولین قاعده‌ی منطبق برنده است (ترتیب مهم است). */
const CLASS_RULES: [AccType, string[]][] = [
  ['ASSET', ['استهلاک انباشته', 'ذخیره کاهش ارزش', 'ذخیره مطالبات مشکوک الوصول', 'سرمایه گذاری', 'سرمایه گذاریها']],
  ['INCOME', ['کارمزد دریافتی', 'سود سپرده', 'سود سهام', 'سود حاصل', 'سود فروش']],
  ['LIABILITY', ['پرداختنی', 'پیش دریافت', 'بستانکاران']],
  ['EXPENSE', ['هزینه', 'بهای تمام', 'بهای کالای', 'بهای خدمات', 'کارمزد', 'بهره']],
  ['EQUITY', ['حقوق صاحبان', 'سرمایه', 'سود انباشته', 'زیان انباشته', 'سود و زیان انباشته', 'سود زیان انباشته', 'اندوخته']],
  ['LIABILITY', ['وام', 'تسهیلات', 'ذخیره', 'مالیات بر ارزش افزوده فروش', 'مالیات و عوارض فروش', 'مالیات های تکلیفی', 'مالیات حقوق', 'سپرده های دریافتی']],
  ['ASSET', ['دریافتنی', 'پیش پرداخت', 'مالیات بر ارزش افزوده خرید', 'مالیات و عوارض خرید', 'صندوق', 'بانک', 'تنخواه', 'موجودی', 'دارایی', 'ساختمان', 'زمین', 'ماشین آلات', 'تاسیسات', 'اثاثیه', 'وسایل نقلیه', 'سپرده', 'مطالبات', 'نرم افزار', 'سرقفلی', 'چک', 'کالا در راه']],
  ['INCOME', ['فروش', 'درآمد', 'حق الزحمه', 'تسعیر ارز']],
  ['EXPENSE', ['خرید', 'حقوق', 'دستمزد', 'اجاره', 'استهلاک', 'بیمه', 'سوخت', 'تعمیرات', 'حمل', 'ایاب', 'جرایم', 'جریمه', 'خسارت', 'اعانه', 'هدایا', 'پذیرایی', 'مالیات', 'عوارض', 'ضایعات']],
];
export function classifyAccount(name: string): AccType {
  const k = searchKey(name);
  for (const [t, words] of CLASS_RULES) if (words.some((w) => k.includes(w))) return t;
  return 'UNKNOWN';
}

export type AdjDir = 'ADD' | 'SUB';
interface Rule { id: string; label: string; on: AccType; match: string[]; dir: AdjDir; pct: number; enabled: boolean; ref: string; hint: string }
/** قاعده‌های تعدیل. enabled=false یعنی «نیازمند بررسی» و باید کاربر تأیید کند. */
export const RULES: Rule[] = [
  { id: 'penalty', label: 'جرایم و خسارت دیرکرد', on: 'EXPENSE', match: ['جرایم', 'جریمه', 'جرائم', 'خسارت دیرکرد', 'دیرکرد'], dir: 'ADD', pct: 100, enabled: true, ref: 'هزینه‌ی غیرقابل قبول - ماده ۱۴۷ قانون مالیات‌های مستقیم', hint: 'معمولاً به‌طور کامل غیرقابل قبول است' },
  { id: 'incometax', label: 'هزینه‌ی مالیات بر درآمد', on: 'EXPENSE', match: ['هزینه مالیات', 'مالیات بر درآمد', 'مالیات عملکرد'], dir: 'ADD', pct: 100, enabled: true, ref: 'هزینه‌ی غیرقابل قبول - ماده ۱۴۷', hint: 'خود مالیات بر درآمد هزینه‌ی قابل قبول نیست' },
  { id: 'depr', label: 'استهلاک حسابداری', on: 'EXPENSE', match: ['هزینه استهلاک', 'استهلاک'], dir: 'ADD', pct: 100, enabled: true, ref: 'استهلاک مالیاتی - ماده ۱۴۹', hint: 'استهلاک حسابداری اضافه و «استهلاک مالیاتی قابل قبول» کسر می‌شود (در تنظیمات وارد کنید)' },
  { id: 'gift', label: 'هدایا، پذیرایی و اعانه', on: 'EXPENSE', match: ['هدایا', 'پذیرایی', 'اعانه', 'کمک بلاعوض'], dir: 'ADD', pct: 100, enabled: false, ref: 'نیازمند بررسی ضوابط و سقف', hint: 'درصد غیرقابل قبول را خودتان تعیین کنید' },
  { id: 'reserve', label: 'ذخایر و هزینه‌های تحقق‌نیافته', on: 'EXPENSE', match: ['ذخیره', 'مطالبات مشکوک'], dir: 'ADD', pct: 100, enabled: false, ref: 'نیازمند بررسی ضوابط ذخایر', hint: 'فقط بخش غیرقابل قبول را اضافه کنید' },
  { id: 'dividend', label: 'سود سهام (درآمد معاف/غیرمشمول)', on: 'INCOME', match: ['سود سهام'], dir: 'SUB', pct: 100, enabled: false, ref: 'نیازمند بررسی شمول معافیت', hint: 'فقط در صورت شمول معافیت کسر کنید' },
];

export interface ManualAdj { id: string; label: string; dir: AdjDir; amount: number; note?: string }
export interface TaxData { types: Record<string, AccType>; auto: Record<string, { on?: boolean; pct?: number }>; manual: ManualAdj[] }
export const emptyData = (): TaxData => ({ types: {}, auto: {}, manual: [] });
export function parseData(json: string | null | undefined): TaxData {
  try { const o = JSON.parse(json || '{}') as Partial<TaxData>; return { types: o.types ?? {}, auto: o.auto ?? {}, manual: Array.isArray(o.manual) ? o.manual : [] }; } catch { return emptyData(); }
}

export interface TaxParams { rateBp: number; lossCarried: number; withheld: number; taxDepreciation: number | null }
export interface AdjRow { key: string; ruleId: string | null; lineId: string | null; code: string | null; name: string; label: string; dir: AdjDir; base: number; pct: number; amount: number; enabled: boolean; ref: string; hint: string; manual: boolean }
export interface TypedLine extends TbLine { type: AccType; auto: AccType }
export interface TaxResult {
  lines: TypedLine[]; params: TaxParams;
  totalIncome: number; totalExpense: number; profit: number;
  adjustments: AdjRow[]; addTotal: number; subTotal: number; taxDepreciation: number;
  beforeLoss: number; lossUsed: number; taxable: number; yearLoss: number; tax: number; payable: number;
  tbDebit: number; tbCredit: number; unknownCount: number; warnings: string[];
}
const round = (n: number) => Math.round(n);

export function computeTax(lines: TbLine[], data: TaxData, params: TaxParams): TaxResult {
  const typed: TypedLine[] = lines.map((l) => { const auto = classifyAccount(l.name); return { ...l, auto, type: (ACC_TYPES as readonly string[]).includes(data.types[l.id]) ? data.types[l.id] : auto }; });
  let inc = 0, exp = 0, unknown = 0, td = 0, tc = 0;
  for (const l of typed) {
    td += l.debit ?? Math.max(l.amount, 0); tc += l.credit ?? Math.max(-l.amount, 0);
    if (l.type === 'INCOME') inc += -l.amount; else if (l.type === 'EXPENSE') exp += l.amount; else if (l.type === 'UNKNOWN') unknown++;
  }
  const profit = inc - exp;
  const adjustments: AdjRow[] = [];
  for (const l of typed) {
    const k = searchKey(l.name);
    const r = RULES.find((x) => x.on === l.type && x.match.some((m) => k.includes(m))); if (!r) continue;   // هر حساب حداکثر یک قاعده
    const key = `${r.id}:${l.id}`; const st = data.auto[key] ?? {};
    const base = r.on === 'INCOME' ? -l.amount : l.amount; const pct = Math.min(100, Math.max(0, st.pct ?? r.pct)); const enabled = st.on ?? r.enabled;
    adjustments.push({ key, ruleId: r.id, lineId: l.id, code: l.code, name: l.name, label: r.label, dir: r.dir, base, pct, amount: round(base * pct / 100), enabled, ref: r.ref, hint: r.hint, manual: false });
  }
  for (const m of data.manual) adjustments.push({ key: `m:${m.id}`, ruleId: null, lineId: null, code: null, name: m.label, label: m.label, dir: m.dir, base: m.amount, pct: 100, amount: round(m.amount), enabled: true, ref: m.note ?? '', hint: '', manual: true });
  let addTotal = 0, subTotal = 0;
  for (const a of adjustments) if (a.enabled) { if (a.dir === 'ADD') addTotal += a.amount; else subTotal += a.amount; }
  const taxDepreciation = params.taxDepreciation ?? 0; subTotal += taxDepreciation;
  const beforeLoss = round(profit + addTotal - subTotal);
  const lossUsed = beforeLoss > 0 ? Math.min(Math.max(params.lossCarried, 0), beforeLoss) : 0;
  const taxable = Math.max(0, beforeLoss - lossUsed); const yearLoss = beforeLoss < 0 ? -beforeLoss : 0;
  const tax = round(taxable * params.rateBp / 10000); const payable = tax - Math.max(params.withheld, 0);
  const warnings: string[] = [];
  if (Math.abs(td - tc) > 1000) warnings.push('تراز آزمایشی متوازن نیست (جمع بدهکار و بستانکار برابر نیست)؛ نتیجه قابل اتکا نیست.');
  if (!typed.some((l) => l.type === 'INCOME') && !typed.some((l) => l.type === 'EXPENSE')) warnings.push('هیچ حساب درآمد یا هزینه‌ای پیدا نشد. اگر تراز پس از بستن حساب‌ها گرفته شده، سود را نمی‌توان از آن خواند؛ طبقه‌بندی حساب‌ها را اصلاح کنید.');
  if (unknown) warnings.push(`${unknown} حساب «نامشخص» است؛ اگر درآمد یا هزینه هستند، نوع آن‌ها را مشخص کنید.`);
  const deprAdded = adjustments.filter((a) => a.ruleId === 'depr' && a.enabled).reduce((s, a) => s + a.amount, 0);
  if (deprAdded > 0 && params.taxDepreciation === null) warnings.push('استهلاک حسابداری اضافه شد ولی «استهلاک مالیاتی قابل قبول» وارد نشده است.');
  if (params.rateBp <= 0 || params.rateBp > 10000) warnings.push('نرخ مالیات معتبر نیست.');
  if (params.lossCarried > 0 && beforeLoss <= 0) warnings.push('درآمد مشمول مثبت نیست؛ زیان سنواتی در این سال استفاده نشد.');
  return { lines: typed, params, totalIncome: inc, totalExpense: exp, profit, adjustments, addTotal, subTotal, taxDepreciation, beforeLoss, lossUsed, taxable, yearLoss, tax, payable, tbDebit: td, tbCredit: tc, unknownCount: unknown, warnings };
}
