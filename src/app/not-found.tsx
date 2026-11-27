import Link from 'next/link';

export default function NotFound() {
  return (<div className="min-h-screen flex items-center justify-center px-4"><div className="card max-w-md text-center"><h1 className="text-lg font-bold mb-2">صفحه پیدا نشد</h1><p className="text-sm text-slate-600 mb-4">این مورد وجود ندارد یا به آن دسترسی ندارید.</p><Link className="btn" href="/">بازگشت</Link></div></div>);
}
