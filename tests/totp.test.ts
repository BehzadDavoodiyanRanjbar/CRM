import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, newTotpSecret, otpauthUri, totpCode, verifyTotp } from '@/lib/totp';

describe('totp', () => {
  it('matches the RFC 6238 SHA1 test vectors (last 6 digits)', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(totpCode(secret, 59_000)).toBe('287082'); expect(totpCode(secret, 1111111109_000)).toBe('081804'); expect(totpCode(secret, 2000000000_000)).toBe('279037');
  });
  it('base32 round-trips', () => { const b = Buffer.from([1, 2, 3, 250, 99, 0, 77]); expect(base32Decode(base32Encode(b))).toEqual(b); expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/); });
  it('accepts ±1 step and Persian digits, rejects replay and garbage', () => {
    const s = newTotpSecret(); const t = 1_700_000_000_000;
    expect(verifyTotp(s, totpCode(s, t - 30_000), 'u1', t)).toBe(true);
    expect(verifyTotp(s, totpCode(s, t - 30_000), 'u1', t)).toBe(false); // replay
    expect(verifyTotp(s, totpCode(s, t + 30_000).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]), 'u2', t)).toBe(true);
    expect(verifyTotp(s, totpCode(s, t + 120_000), 'u3', t)).toBe(false); expect(verifyTotp(s, 'abc', 'u3', t)).toBe(false); expect(verifyTotp(s, '', 'u3', t)).toBe(false);
  });
  it('builds an otpauth uri', () => expect(otpauthUri('ABC', 'ali', 'سامانه')).toContain('otpauth://totp/')); 
});
