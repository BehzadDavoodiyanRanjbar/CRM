# اجرای CRM با Docker (برنامه + SQL Server 2022 Express)
1. فایل .env کنار docker-compose.yml:
   MSSQL_SA_PASSWORD=رمز-قوی (حروف بزرگ/کوچک/عدد، ۱۲+ حرف)
   DB_APP_PASSWORD=رمز-دیگر
   SESSION_SECRET=همان مقدار سرور قدیم
2. docker compose up -d --build
3. docker compose exec app npm run db:import -- --dry   ، سپس بدون --dry
4. docker compose exec app npm run test:mssql
5. بکاپ: docker compose exec app npm run backup   (نتیجه در data/backups)
