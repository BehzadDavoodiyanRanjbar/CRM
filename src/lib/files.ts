import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DalError } from './dal/core';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SAFE_EXT = /^\.[a-z0-9]{1,8}$/;
const root = () => path.resolve(process.env.UPLOAD_DIR ?? 'data/uploads');

/** Stores bytes under data/uploads/<tenantId>/<sub>/<random>.<ext>; the stored name never comes from the client. */
export function storeFile(tenantId: string, sub: string, originalName: string, bytes: Buffer) {
  if (bytes.length === 0) throw new DalError('INVALID', 'فایل خالی است');
  if (bytes.length > MAX_UPLOAD_BYTES) throw new DalError('INVALID', 'حجم فایل بیش از ۱۰ مگابایت است');
  const ext = path.extname(originalName).toLowerCase();
  const storedName = crypto.randomUUID() + (SAFE_EXT.test(ext) ? ext : '');
  const dir = path.join(root(), tenantId, sub);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, storedName), bytes);
  const name = path.basename(originalName.replace(/\\/g, '/')).slice(0, 200) || 'file';
  return { storedName, originalName: name, size: bytes.length };
}

/** On-disk path, only if it stays inside the tenant's folder. */
export function filePath(tenantId: string, sub: string, storedName: string) {
  const base = path.join(root(), tenantId, sub);
  const full = path.resolve(base, storedName);
  if (!full.startsWith(base + path.sep) || !fs.existsSync(full)) throw new DalError('NOT_FOUND', 'فایل پیدا نشد');
  return full;
}
