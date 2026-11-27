// خواندن .env برای اسکریپت‌ها (برنامهٔ اصلی خودش .env را می‌خواند). مقدارهای موجود در محیط را تغییر نمی‌دهد.
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?(.*?)"?\s*$/.exec(l);
  if (m && !l.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
