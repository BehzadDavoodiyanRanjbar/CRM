import './globals.css';
import type { Metadata } from 'next';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { AntdProvider } from '@/components/antd-provider';

export const metadata: Metadata = { title: 'سامانه مدیریت موسسه حسابرسی', description: 'CRM و چک‌لیست‌ساز برای موسسات حسابداری و حسابرسی' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="fa" dir="rtl"><body className="min-h-screen"><AntdRegistry layer><AntdProvider>{children}</AntdProvider></AntdRegistry></body></html>);
}
