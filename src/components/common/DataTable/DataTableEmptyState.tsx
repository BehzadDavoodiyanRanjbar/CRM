'use client';
import { Button, Empty, Result } from 'antd';

export function DataTableEmptyState({ text, filtered, onReset }: { text: string; filtered: boolean; onReset: () => void }) {
  return (
    <Empty description={filtered ? 'نتیجه‌ای با این جستجو/فیلتر پیدا نشد' : text}>
      {filtered && <Button onClick={onReset}>پاک‌کردن فیلترها</Button>}
    </Empty>
  );
}
export function DataTableError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Result status="error" title="بارگذاری جدول ناموفق بود" subTitle={message} extra={<Button type="primary" onClick={onRetry}>تلاش دوباره</Button>} />;
}
