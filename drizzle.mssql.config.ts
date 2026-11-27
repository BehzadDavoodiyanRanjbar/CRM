import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'mssql', schema: './src/db/schema.ts', out: './drizzle/mssql' });
