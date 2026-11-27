'use client';
import { Alert } from 'antd';

/** پیام‌های موفق/خطا (از آدرس صفحه) با Alert استاندارد Ant Design. */
export function Flash({ sp }: { sp: { err?: string; ok?: string } }) {
  return (<>
    {sp.err && <Alert type="error" showIcon message={sp.err} role="alert" style={{ marginBottom: 16 }} />}
    {sp.ok && <Alert type="success" showIcon message={sp.ok} style={{ marginBottom: 16 }} />}
  </>);
}
