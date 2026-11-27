// Creates .env (with a generated session secret) if missing and copies the self-hosted font. Never prints secrets.
import { existsSync, writeFileSync, readFileSync, appendFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (!existsSync('.env')) {
  const secret = randomBytes(48).toString('base64url');
  writeFileSync('.env', `DATABASE_PATH="data/app.db"\nSESSION_SECRET="${secret}"\n`);
  console.log('.env created');
} else {
  const env = readFileSync('.env', 'utf8');
  if (!/^SESSION_SECRET=/m.test(env)) appendFileSync('.env', `SESSION_SECRET="${randomBytes(48).toString('base64url')}"\n`);
  if (!/^DATABASE_PATH=/m.test(env)) appendFileSync('.env', `DATABASE_PATH="data/app.db"\n`);
}
mkdirSync('public/fonts', { recursive: true });
const src = 'node_modules/vazirmatn/fonts/webfonts/Vazirmatn[wght].woff2';
if (existsSync(src)) copyFileSync(src, 'public/fonts/Vazirmatn.woff2');
