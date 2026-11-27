'use client';
import { Alert, Layout } from 'antd';

/** قاب صفحه‌های داخل برنامه (Layout + هشدار دوره‌ی آزمایشی)؛ کلاینتی است تا زیرکامپوننت‌های Layout در سرور مشکل ایجاد نکنند. */
export function ShellFrame({ header, trialNote, children }: { header: React.ReactNode; trialNote?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Layout style={{ minHeight: '100vh' }}>
      {header}
      {trialNote && <Alert className="print:hidden" banner type="warning" style={{ textAlign: 'center' }} message={trialNote} />}
      <Layout.Content className="mx-auto w-full max-w-7xl px-4 py-6">{children}</Layout.Content>
    </Layout>
  );
}
