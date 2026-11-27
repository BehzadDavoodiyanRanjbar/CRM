'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Collapse, Tabs, Tag } from 'antd';
import { QC_LABELS, STATUS_LABELS, type FinalStatus, type QcResult } from '@/lib/rules/constants';

/** تب‌های صفحه؛ تب انتخاب‌شده بعد از ثبت فرم (بازگشت به همان صفحه) حفظ می‌شود. */
export function PageTabs({ items }: { items: { key: string; label: ReactNode; children: ReactNode }[] }) {
  const path = usePathname(); const sk = `tab:${path}`;
  const [active, setActive] = useState(items[0]?.key);
  useEffect(() => { try { const v = sessionStorage.getItem(sk); if (v && items.some((i) => i.key === v)) setActive(v); } catch { /* ignore */ } }, [sk]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Tabs activeKey={active} onChange={(k) => { setActive(k); try { sessionStorage.setItem(sk, k); } catch { /* ignore */ } }} items={items} />;
}

/** لیست بازشونده (محتوای هر ردیف فقط بعد از باز شدن ساخته می‌شود). */
export function Panels({ items, openKeys }: { items: { key: string; label: ReactNode; children: ReactNode }[]; openKeys?: string[] }) {
  return <Collapse defaultActiveKey={openKeys} items={items} />;
}

const COLOR: Record<string, string> = { DONE: 'green', OVERDUE: 'orange', CRITICAL: 'red', NEEDS_DOCS: 'gold', HAS_MISMATCH: 'volcano', FOLLOW_UP: 'gold', IN_PROGRESS: 'blue', OUT_OF_CONTRACT: 'default' };
export function StatusTag({ s }: { s: FinalStatus | null }) { return s ? <Tag color={COLOR[s]} style={{ marginInlineEnd: 0 }}>{STATUS_LABELS[s]}</Tag> : <span>—</span>; }
export function QcText({ q }: { q: QcResult }) { return <span>{q ? QC_LABELS[q] : '—'}</span>; }
const TT: Record<string, string> = { OPEN: 'blue', IN_PROGRESS: 'gold', CLOSED: 'default' };
export function TicketTag({ status, label }: { status: string; label: string }) { return <Tag color={TT[status]} style={{ marginInlineEnd: 0 }}>{label}</Tag>; }
export function Pill({ children, color }: { children: ReactNode; color?: string }) { return <Tag color={color} style={{ marginInlineEnd: 0 }}>{children}</Tag>; }
