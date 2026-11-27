/** چک‌لیست «آمادگی ارسال واقعی» — تابع خالص، بدون دسترسی به پایگاه داده. */
export interface ReadinessInput {
  economicCode: string; taxMemoryId: string; defaultSstid: string;
  seller: { name: string; regNo: string; nationalId: string; postalCode: string; phone: string; province: string; city: string; address: string };
  prod: { hasKey: boolean; orgKeyId: string };
  productCount: number; unitCount: number;
}
export interface ReadinessItem { key: string; label: string; ok: boolean; required: boolean; hint: string }

export function readiness(i: ReadinessInput): ReadinessItem[] {
  const it = (key: string, label: string, ok: boolean, required: boolean, hint: string): ReadinessItem => ({ key, label, ok, required, hint });
  const eco = /^(\d{11}|\d{14})$/.test(i.economicCode.trim());
  const mem = /^[A-Za-z0-9]{6}$/.test(i.taxMemoryId.trim());
  const filled = (v: string) => v.trim().length > 0;
  return [
    it('eco', 'کد اقتصادی فروشنده', eco, true, 'عدد ۱۱ یا ۱۴ رقمی؛ از کارپوشه یا پرونده‌ی مالیاتی موسسه'),
    it('mem', 'شناسه‌ی یکتای حافظه‌ی مالیاتی', mem, true, '۶ کاراکتر؛ پس از ثبت‌نام در کارپوشه‌ی «واقعی» صادر می‌شود'),
    it('name', 'نام موسسه در مشخصات فروشنده', filled(i.seller.name), true, 'در فاکتور چاپی دیده می‌شود'),
    it('key', 'کلید خصوصی محیط واقعی', i.prod.hasKey, true, 'جفت‌کلید جدا برای محیط واقعی؛ کلید عمومی را در کارپوشه‌ی واقعی ثبت کنید'),
    it('org', 'اتصال موفق به محیط واقعی', filled(i.prod.orgKeyId), true, 'با «آزمایش اتصال و توکن» در بخش محیط واقعی؛ پس از موفقیت کلید سازمان ذخیره می‌شود'),
    it('prod', 'حداقل یک کالا/خدمت در فهرست', i.productCount > 0, true, 'شناسه‌ی ۱۳ رقمی از فهرست رسمی'),
    it('sstid', 'شناسه‌ی کالا/خدمت پیش‌فرض', /^\d{13}$/.test(i.defaultSstid.trim()), false, 'کار ثبت فاکتور را سریع‌تر می‌کند'),
    it('units', 'فهرست واحدهای اندازه‌گیری', i.unitCount > 0, false, 'فهرست رسمی را در صفحه‌ی «واحدها» وارد کنید؛ بدون آن فقط چند واحد پایه نمایش داده می‌شود'),
    it('addr', 'نشانی، کد پستی و تلفن فروشنده', filled(i.seller.address) && filled(i.seller.postalCode) && filled(i.seller.phone), false, 'برای فاکتور چاپی کامل'),
    it('reg', 'شماره ثبت و شناسه ملی', filled(i.seller.regNo) && filled(i.seller.nationalId), false, 'برای فاکتور چاپی کامل'),
  ];
}
export const readyForProd = (r: ReadinessItem[]) => r.filter((x) => x.required).every((x) => x.ok);
