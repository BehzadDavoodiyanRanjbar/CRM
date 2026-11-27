import type { ColumnDef } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import type { TableQuery } from '@/lib/table-query';

export type FilterType = 'text' | 'number' | 'date' | 'select' | 'multiselect';
export interface FilterOption { value: string; label: string }

/** فراداده‌ی اختیاری هر ستون؛ در `meta` تعریف ستون TanStack قرار می‌گیرد. */
export interface DataTableColumnMeta {
  /** عنوان ستون (متن ساده؛ برای منوی نمایش/پنهان‌سازی ستون‌ها هم استفاده می‌شود) */
  title: string;
  filter?: { type: FilterType; options?: FilterOption[] };
  width?: number;
  align?: 'start' | 'center' | 'end';
  /** ستون ثابت هنگام اسکرول افقی */
  fixed?: 'start' | 'end';
  /** در حالت پیش‌فرض پنهان باشد */
  hiddenByDefault?: boolean;
}
declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> extends DataTableColumnMeta {}
}

export type DataTableColumn<T> = ColumnDef<T, unknown> & { meta: DataTableColumnMeta };

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  /** فقط ردیف‌های همین صفحه (صفحه‌بندی سمت سرور) */
  data: T[];
  total: number;
  query: TableQuery;
  getRowId: (row: T) => string;
  /** اگر مقدار داشته باشد، حالت خطا با دکمه‌ی «تلاش دوباره» نشان داده می‌شود */
  error?: string | null;
  globalSearch?: { placeholder: string };
  /** ستون‌های قابل مرتب‌سازی چندگانه (پیش‌فرض: تک‌ستونی) */
  multiSort?: boolean;
  /** انتخاب ردیف با چک‌باکس + اقدام‌های گروهی */
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
  toolbarExtra?: ReactNode;
  emptyText?: string;
  /** کلید ذخیره‌ی ستون‌های نمایش‌داده‌شده در مرورگر */
  storageKey?: string;
  /** پارامترهای ثابت آدرس که باید همراه حالت جدول بمانند (مثلاً id پروژه) */
  extraParams?: Record<string, string | undefined>;
  defaultPageSize?: number;
}
