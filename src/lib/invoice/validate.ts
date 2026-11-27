/** اعتبارسنجی فاکتور — بخش ۵. «error» مانع ارسال است و «warning» فقط اطلاع. */
import { calcItem, calcTotals } from './calc';
import { MAX_SERIAL } from './taxid';
import { INVOICE_PATTERNS, TYPE2_PATTERNS, type InvoiceInput, type Issue, type Party, type RefInvoice, type Seller } from './types';

const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '');
export const EXTRA_REQUIRED: Record<number, { key: string; label: string; max?: number; numeric?: boolean }[]> = {
  4: [{ key: 'crn', label: 'شماره قرارداد پیمانکاری', max: 12, numeric: true }],
  5: [{ key: 'billid', label: 'شناسه قبض', max: 19, numeric: true }],
  6: [{ key: 'ft', label: 'نوع پرواز (۱ داخلی، ۲ خارجی)' }],
  8: [{ key: 'lno', label: 'شماره بارنامه' }, { key: 'ocu', label: 'کد ملی/اقتصادی مبدأ' }, { key: 'dco', label: 'کد ملی/اقتصادی مقصد' }, { key: 'tid', label: 'شناسه حمل' }, { key: 'rid', label: 'شناسه رسید' }, { key: 'lt', label: 'نوع بار' }, { key: 'cno', label: 'شماره کشتی/حمل' }, { key: 'did', label: 'شناسه راننده' }],
  11: [{ key: 'asn', label: 'شماره معامله بورس' }, { key: 'asd', label: 'تاریخ معامله بورس' }],
  13: [{ key: 'in', label: 'شماره بیمه‌نامه' }],
};

export function validateInvoice(inv: InvoiceInput, o: { seller: Seller; buyer?: Party | null; todayGregorian: string; nowHM?: string; ref?: RefInvoice | null }): Issue[] {
  const out: Issue[] = []; const E = (field: string, message: string, row?: number) => out.push({ level: 'error', field, message, row }); const W = (field: string, message: string, row?: number) => out.push({ level: 'warning', field, message, row });
  const ex = inv.extra ?? {};

  // عمومی
  if (![1, 2, 3].includes(inv.inty)) E('inty', 'نوع صورتحساب نامعتبر است');
  if (![1, 2, 4, 5, 6, 8, 11, 13].includes(inv.inp)) E('inp', 'الگوی صورتحساب نامعتبر است (مجاز: ۱، ۲، ۴، ۵، ۶، ۸، ۱۱، ۱۳)');
  if (![1, 2, 3, 4].includes(inv.ins)) E('ins', 'موضوع صورتحساب نامعتبر است');
  if (inv.inty === 2 && !TYPE2_PATTERNS.includes(inv.inp)) E('inp', 'صورتحساب نوع دوم فقط برای الگوهای ۱، ۳، ۹ و ۱۳ مجاز است (نیازمند تأیید با آخرین دستورالعمل)');
  if ((inv.inp === 8 || inv.inp === 11) && inv.ins === 4) E('ins', 'در الگوهای ۸ و ۱۱ موضوع «برگشت از فروش» وجود ندارد');
  if (!/^\d{11}$|^\d{14}$/.test(o.seller.economicCode)) E('seller.economicCode', 'کد اقتصادی فروشنده باید ۱۱ یا ۱۴ رقم باشد');
  if (!o.seller.taxMemoryId) W('seller.taxMemoryId', 'شناسه حافظه مالیاتی فروشنده ثبت نشده است');
  else if (!/^[A-Za-z0-9]{6}$/.test(o.seller.taxMemoryId)) E('seller.taxMemoryId', 'شناسه حافظه مالیاتی باید دقیقاً ۶ کاراکتر (حرف/عدد انگلیسی) باشد');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inv.dateGregorian)) E('date', 'تاریخ صدور معتبر نیست');
  else if (inv.dateGregorian > o.todayGregorian) E('date', 'تاریخ صدور نباید بعد از امروز باشد');
  else if (o.nowHM && inv.dateGregorian === o.todayGregorian && String(inv.timeHM) > o.nowHM) E('time', 'ساعت صدور بعد از اکنون است؛ سامانه‌ی مؤدیان آن را نمی‌پذیرد (ساعت را تا همین الان کم کنید)');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(inv.timeHM)) E('time', 'ساعت باید به شکل HH:mm باشد');
  if (!Number.isInteger(inv.serialNo) || inv.serialNo < 1 || inv.serialNo > MAX_SERIAL) E('serialNo', 'سریال باید عدد صحیح مثبت و حداکثر ۱۰ رقم هگز باشد');
  if (inv.ins !== 3 && !inv.items.length) E('items', 'حداقل یک ردیف لازم است');

  // خریدار
  const b = o.buyer ?? null;
  if (inv.inty === 1 && inv.ins === 1 && inv.inp !== 11) {
    if (!b) E('buyer', 'مشتری (خریدار) انتخاب نشده است');
    else {
      if (!b.personType || ![1, 2, 3, 4].includes(b.personType)) E('buyer.personType', 'نوع شخص خریدار مشخص نیست');
      const eco = digits(b.economicCode);
      if ((b.personType === 2 || b.personType === 3) && !/^\d{11}$|^\d{14}$/.test(eco)) E('buyer.economicCode', 'کد اقتصادی خریدار حقوقی/مشارکت مدنی باید ۱۱ یا ۱۴ رقم باشد');
      if ((b.personType === 1 || b.personType === 4) && !(/^\d{11}$|^\d{14}$/.test(eco)) && !(digits(b.nationalId) && /^\d{10}$/.test(digits(b.postalCode)))) E('buyer.economicCode', 'برای خریدار حقیقی/اتباع: کد اقتصادی یا (شماره ملی + کد پستی ۱۰ رقمی) لازم است');
      if (inv.inp === 2 && (b.personType === 1 || b.personType === 4) && !digits(b.nationalId) && !(b.personType === 4 && b.passportNo)) E('buyer.nationalId', 'در فروش ارز شماره ملی/کد فراگیر (یا شماره گذرنامه برای اتباع) لازم است');
    }
  }

  // ردیف‌ها
  inv.items.forEach((it, i) => {
    const r = i + 1; const c = calcItem(inv.inp, it);
    if (!/^\d{13}$/.test(String(it.sstid ?? ''))) E('sstid', 'شناسه کالا/خدمت باید دقیقاً ۱۳ رقم باشد', r);
    if (it.mu !== null && it.mu !== undefined && String(it.mu).trim() !== '' && !/^\d{1,8}$/.test(String(it.mu).trim())) E('mu', 'واحد اندازه‌گیری باید کد عددی (حداکثر ۸ رقم) از جدول رسمی واحدهای اندازه‌گیری سازمان باشد، نه متن؛ اگر نمی‌دانید، خالی بگذارید', r);
    if (!String(it.sstt ?? '').trim()) E('sstt', 'شرح کالا/خدمت لازم است', r); else if (String(it.sstt).length > 400) E('sstt', 'شرح بیش از ۴۰۰ کاراکتر است', r);
    if (!(Number(it.am) > 0)) E('am', 'تعداد/مقدار باید بزرگ‌تر از صفر باشد', r);
    if (inv.inp !== 2 && !(Number(it.fee) > 0)) E('fee', 'مبلغ واحد باید بزرگ‌تر از صفر باشد', r);
    if (!(c.prdis > 0)) E('prdis', 'مبلغ قبل از تخفیف باید بزرگ‌تر از صفر باشد', r);
    if (!(c.dis >= 0 && c.dis <= c.prdis)) E('dis', 'تخفیف باید بین صفر و مبلغ قبل از تخفیف باشد', r);
    if (!(Number(it.vra) >= 0 && Number(it.vra) <= 100)) E('vra', 'نرخ مالیات ارزش‌افزوده باید بین ۰ و ۱۰۰ باشد', r);
    if ((inv.inp === 6 || inv.inp === 8) && Number(it.am) !== 1) E('am', 'در الگوهای ۶ و ۸ تعداد هر ردیف دقیقاً ۱ است', r);
    if (inv.inp === 11 && Number(it.vra) !== 0) E('vra', 'در الگوی ۱۱ (بورس) نرخ مالیات ارزش‌افزوده صفر است', r);
    if (inv.inp === 2) for (const k of ['cut', 'cfee', 'exr', 'cpr', 'sovat'] as const) if (!(Number(it.extra?.[k]) > 0) && !(k === 'cut' && it.extra?.cut)) E(k, 'در فروش ارز فیلدهای ارز (نوع، مبلغ ارزی، نرخ تبدیل، نرخ برابری، مبلغ مشمول ارزش‌افزوده) الزامی و مثبت است', r);
    if (!Number.isInteger(it.fee) && inv.inp !== 2) W('fee', 'مبالغ ریالی با قطع اعشار محاسبه می‌شوند', r);
    const dec = String(it.am).split('.')[1]; if (dec && dec.length > 8) E('am', 'تعداد حداکثر ۸ رقم اعشار دارد', r);
  });
  if (inv.inp === 11 && inv.items.length > 1) E('items', 'در الگوی ۱۱ فقط یک ردیف مجاز است');
  if (inv.inp === 11 && inv.items.some((x) => Number(x.vra) !== 0)) { /* پوشش‌داده‌شده در ردیف */ }

  // الگوی اختصاصی
  for (const f of EXTRA_REQUIRED[inv.inp] ?? []) {
    const v = String(ex[f.key] ?? '').trim();
    if (!v) { E('extra.' + f.key, `${f.label} الزامی است`); continue; }
    if (f.numeric && !/^\d+$/.test(v)) E('extra.' + f.key, `${f.label} باید عدد باشد`);
    if (f.max && v.length > f.max) E('extra.' + f.key, `${f.label} حداکثر ${f.max} رقم است`);
  }
  if (inv.inp === 6 && ex.ft !== undefined && ![1, 2, '1', '2'].includes(ex.ft as never)) E('extra.ft', 'نوع پرواز فقط ۱ (داخلی) یا ۲ (خارجی) است');

  // تسویه
  const t = calcTotals(inv.items.map((it) => calcItem(inv.inp, it)));
  if (![1, 2, 3].includes(inv.setm)) E('setm', 'روش تسویه نامعتبر است');
  if (inv.inty === 2 && inv.setm !== 1) E('setm', 'در نوع دوم فقط تسویه نقدی مجاز است');
  if (inv.setm === 3) {
    const cap = Number(inv.cap ?? 0), insp = Number(inv.insp ?? 0);
    if (!(cap > 0) || !(insp > 0)) E('cap', 'در تسویه نقدی/نسیه مبلغ نقدی و مبلغ نسیه هر دو باید بزرگ‌تر از صفر باشد');
    else { if (cap + insp > t.tbill) E('cap', 'جمع مبلغ نقدی و نسیه نباید از مبلغ کل فاکتور بیشتر باشد'); if (cap + insp !== t.tadis + t.todam) W('cap', 'جمع مبلغ نقدی و نسیه با «مبلغ پس از تخفیف + سایر مالیات و عوارض» برابر نیست'); }
  }

  // مرجع (اصلاحی/ابطالی/برگشت از فروش)
  if (inv.ins >= 2) {
    const ref = o.ref ?? null; const rid = String(ex.refTaxId ?? ref?.taxId ?? '');
    if (!/^[0-9A-Za-z]{22}$/.test(rid)) E('ref', 'شماره مالیاتی مرجع (۲۲ کاراکتر) الزامی است');
    if (ref) {
      if (ref.ins === 3) E('ref', 'فاکتور مرجع ابطالی است و قابل اصلاح/ابطال/برگشت نیست');
      if (ref.inty !== inv.inty || ref.inp !== inv.inp) E('ref', 'نوع و الگوی فاکتور باید با مرجع یکسان باشد');
      if (inv.dateGregorian < ref.dateGregorian) E('date', 'تاریخ فاکتور جدید نباید قبل از تاریخ فاکتور مرجع باشد');
      if (ref.sendStatus && ref.sendStatus !== 'SENT' && ref.sendStatus !== 'CONFIRMED') W('ref', 'فاکتور مرجع هنوز ارسال/تأیید نشده است');
      if (ref.items && inv.ins !== 3) inv.items.forEach((it, i) => {
        const m = ref.items!.find((x) => x.sstid === (it.refSstid ?? it.sstid));
        if (inv.ins === 4 && !m) E('refSstid', 'برای برگشت از فروش هر ردیف باید به یک کالای فاکتور مرجع اشاره کند', i + 1);
        if (m) {
          if (inv.ins === 4 && Number(it.am) > Number(m.am)) E('am', 'مقدار برگشتی نباید از مقدار فاکتور مرجع بیشتر باشد', i + 1);
          if (Number(it.vra) !== Number(m.vra)) E('vra', 'نرخ مالیات نسبت به مرجع نباید تغییر کند', i + 1);
          if (inv.ins === 4 && Number(it.fee) !== Number(m.fee)) W('fee', 'مبلغ واحد با فاکتور مرجع تفاوت دارد', i + 1);
        } else if (inv.ins === 2) E('sstid', 'در فاکتور اصلاحی افزودن ردیف جدید مجاز نیست', i + 1);
      });
    }
  }
  // پرداخت‌ها (اختیاری)
  const pays = inv.payments ?? [];
  if (pays.length && inv.ins === 3) W('payments', 'در فاکتور ابطالی بخش پرداخت‌ها ارسال نمی‌شود');
  if (pays.length && inv.ins !== 3) {
    let sum = 0;
    pays.forEach((p, i) => {
      const r = i + 1; const PE = (m: string) => E('payments', `پرداخت ${r}: ${m}`); const PW = (m: string) => W('payments', `پرداخت ${r}: ${m}`);
      if (!Number.isInteger(p.pv) || !(p.pv > 0)) PE('مبلغ پرداخت باید عدد صحیح مثبت (ریال) باشد'); else sum += p.pv;
      if (!Number.isInteger(p.pmt) || !(p.pmt > 0)) PE('روش پرداخت (عدد) الزامی است');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dateGregorian || '')) PE('تاریخ پرداخت معتبر نیست'); else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.timeHM || '')) PE('ساعت پرداخت معتبر نیست (HH:mm)');
      for (const [k, label] of [['iinn', 'شماره سوئیچ'], ['acn', 'شماره پذیرنده'], ['trmn', 'شماره پایانه'], ['trn', 'شماره پیگیری'], ['pid', 'شناسه‌ی پرداخت‌کننده']] as const) {
        const v = String(p[k] ?? '').trim(); if (v && !/^\d+$/.test(v)) PE(`${label} باید فقط رقم باشد`); else if (v.length > 20) PE(`${label} بیش از حد بلند است`);
      }
      const pcn = String(p.pcn ?? '').trim(); if (pcn && !/^[\d*]{16}$/.test(pcn)) PW('شماره کارت باید ۱۶ کاراکتر (رقم یا *) باشد؛ ترجیحاً ماسک‌شده وارد شود');
    });
    if (sum > t.tbill) E('payments', 'جمع پرداخت‌ها نباید از مبلغ کل فاکتور بیشتر باشد');
  }
  void INVOICE_PATTERNS;
  return out;
}
export const hasErrors = (x: Issue[]) => x.some((i) => i.level === 'error');
