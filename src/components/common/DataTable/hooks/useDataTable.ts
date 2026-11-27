'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { tableQueryToSearch, type TableQuery } from '@/lib/table-query';

/** همگام‌سازی حالت جدول با آدرس صفحه: هر تغییر ← ناوبری ← سرور داده‌ی جدید می‌دهد. با تغییر فیلتر/جستجو/اندازه‌ی صفحه، صفحه به ۱ برمی‌گردد. */
export function useDataTable(query: TableQuery, extraParams?: Record<string, string | undefined>, defaultPageSize?: number) {
  const router = useRouter(); const path = usePathname();
  const [pending, start] = useTransition();
  const go = useCallback((next: TableQuery) => {
    start(() => router.push(path + tableQueryToSearch(next, extraParams, { pageSize: defaultPageSize })));
  }, [router, path, extraParams, defaultPageSize]);
  const update = useCallback((patch: Partial<TableQuery>, resetPage = true) => go({ ...query, ...patch, page: resetPage ? 1 : patch.page ?? query.page }), [go, query]);
  const reset = useCallback(() => go({ ...query, page: 1, filters: [], globalFilter: undefined }), [go, query]);
  return { pending, update, reset, refresh: () => start(() => router.refresh()) };
}

/** مقدار محلی با تأخیر (debounce) برای فیلتر متنی تا با هر کلید درخواست نرود. */
export function useDebouncedCommit(value: string, commit: (v: string) => void, ms = 400) {
  const [local, setLocal] = useState(value);
  const last = useRef(value);
  useEffect(() => { setLocal(value); last.current = value; }, [value]);
  useEffect(() => {
    if (local === last.current) return;
    const t = setTimeout(() => { last.current = local; commit(local); }, ms);
    return () => clearTimeout(t);
  }, [local, ms, commit]);
  return [local, setLocal] as const;
}
