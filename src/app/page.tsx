import { redirect } from 'next/navigation';
import { getCtx } from '@/lib/session';
import { Landing } from '@/components/landing';
import { BRAND } from '@/lib/brand';

export const metadata = { title: `${BRAND.product} — ${BRAND.company}`, description: 'چک‌لیست‌ساز و مدیریت پرونده برای موسسات حسابداری و حسابرسی؛ ۱۵ روز آزمایشی رایگان' };

export default async function Home() {
  const ctx = await getCtx();
  if (!ctx) return <Landing />;
  redirect(ctx.role === 'CLIENT' ? '/portal' : ctx.role === 'PLATFORM_ADMIN' ? '/platform' : ctx.role === 'STAFF' ? '/inbox' : '/dashboard');
}
