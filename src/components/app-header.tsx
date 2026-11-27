'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button, Layout, Menu, Space } from 'antd';
import { LogoutOutlined, QuestionCircleOutlined, UserOutlined } from '@ant-design/icons';
import { guideHref } from '@/lib/guide-map';

export interface NavLink { href: string; label: string }
export type NavEntry = NavLink | { label: string; items: NavLink[] };

/** هدر اصلی برنامه: منوی افقی Ant Design (زیرمنوها، حالت فشرده در موبایل) + نام کاربر و خروج. */
export function AppHeader({ home, entries, who, logout }: { home: string; entries: NavEntry[]; who: string; logout: (fd: FormData) => Promise<void> }) {
  const path = usePathname();
  const all = entries.flatMap((e) => ('items' in e ? e.items : [e]));
  const active = all.filter((l) => path === l.href || (l.href !== '/' && path.startsWith(l.href + '/'))).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const link = (l: NavLink) => ({ key: l.href, label: <Link href={l.href}>{l.label}</Link> });
  const items = entries.map((e) => ('items' in e ? { key: e.label, label: e.label, children: e.items.map(link) } : link(e)));
  return (
    <Layout.Header className="print:hidden" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <Link href={home} style={{ color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>سامانه مدیریت موسسه</Link>
      <Menu theme="dark" mode="horizontal" items={items} selectedKeys={active ? [active] : []} style={{ flex: 1, minWidth: 0, borderBottom: 0 }} />
      <Space size="small" style={{ color: '#fff', whiteSpace: 'nowrap' }}>
        <Link href="/account" style={{ color: '#fff' }} title="حساب من و ورود دومرحله‌ای"><UserOutlined /> <span className="hidden md:inline">{who}</span></Link>
        <a href={guideHref(path)} target="_blank" rel="noopener" style={{ color: '#fff' }} title="راهنمای مصور همین صفحه"><QuestionCircleOutlined /> <span className="hidden lg:inline">راهنمای این صفحه</span></a>
        <form action={logout}><Button htmlType="submit" size="small" ghost icon={<LogoutOutlined />}>خروج</Button></form>
      </Space>
    </Layout.Header>
  );
}
