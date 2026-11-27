import type { ThemeConfig } from 'antd';

/** تمام توکن‌های طراحی در همین یک فایل (Design Tokens) — هیچ رنگ/اندازه‌ی پراکنده‌ای در کامپوننت‌ها نگذارید. */
export const BRAND_COLOR = '#1f4e8c';

export const theme: ThemeConfig = {
  token: {
    colorPrimary: BRAND_COLOR,
    colorInfo: BRAND_COLOR,
    colorSuccess: '#16a34a',
    colorWarning: '#d97706',
    colorError: '#dc2626',
    colorBgLayout: '#f4f6f9',
    colorTextBase: '#1c2433',
    fontFamily: "'Vazirmatn', system-ui, sans-serif",
    fontSize: 14,
    borderRadius: 8,
    controlHeight: 36,
    wireframe: false,
  },
  components: {
    Layout: { headerBg: BRAND_COLOR, headerColor: '#fff', headerHeight: 56, headerPadding: '0 16px' },
    Menu: {
      darkItemBg: 'transparent', darkSubMenuItemBg: BRAND_COLOR, darkItemSelectedBg: 'rgba(255,255,255,.16)',
      darkItemHoverBg: 'rgba(255,255,255,.1)', horizontalItemSelectedColor: '#fff', itemMarginInline: 2,
    },
    Table: { headerBg: '#f8fafc', headerColor: '#475569', cellPaddingBlock: 10, cellPaddingInline: 12 },
    Card: { borderRadiusLG: 12 },
  },
};
