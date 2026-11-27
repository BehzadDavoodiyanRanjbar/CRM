# انتقال CRM به سرور جدید
1. سرور قدیم: `npm run db:export` → فایل data/export/crm-export.ndjson
2. کپی به سرور جدید: آن فایل + پوشه‌ی data/uploads + فایل .env (SESSION_SECRET همان بماند)
3. سرور جدید: ساخت دیتابیس خالی (deploy/mssql-setup.sql)، تنظیم .env، `npm run setup`
4. `npm run db:import -- --dry` (بررسی) سپس `npm run db:import`
5. `npm run build` ، راه‌اندازی سرویس، `npm run test:mssql`
