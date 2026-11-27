'use client';
import { App, ConfigProvider } from 'antd';
import faIR from 'antd/locale/fa_IR';
import { theme } from '@/lib/theme';

/** ریشه‌ی Ant Design: راست‌به‌چپ، زبان فارسی، تم مرکزی و App (برای message/notification/modal). */
export function AntdProvider({ children }: { children: React.ReactNode }) {
  return (
    <ConfigProvider direction="rtl" locale={faIR} theme={theme}>
      <App component={false}>{children}</App>
    </ConfigProvider>
  );
}
