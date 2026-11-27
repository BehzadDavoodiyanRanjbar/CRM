import Link from 'next/link';
import { pageCtx } from '@/components/page';

export default async function Forbidden() {
  const { wrap } = await pageCtx();
  return wrap(<div className="card max-w-lg"><h1 className="text-lg font-bold mb-2">دسترسی مجاز نیست</h1><p className="text-sm text-slate-600 mb-4">نقش شما اجازه‌ی دیدن این صفحه را ندارد.</p><Link className="btn" href="/">بازگشت</Link></div>);
}
