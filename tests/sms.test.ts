import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendSmsCode, smsProvider, smsText } from '@/lib/sms';

afterEach(() => vi.restoreAllMocks());
describe('sms gateway', () => {
  it('is off unless SMS_PROVIDER is a known provider', async () => {
    expect(smsProvider({} as never)).toBeNull(); expect(smsProvider({ SMS_PROVIDER: 'x' } as never)).toBeNull(); expect(smsProvider({ SMS_PROVIDER: 'KaveNegar' } as never)).toBe('kavenegar');
  });
  it('kavenegar: lookup template when SMS_TEMPLATE is set, plain send otherwise', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' }); vi.stubGlobal('fetch', f);
    await sendSmsCode('09121234567', '123456', 'شرکت', { SMS_PROVIDER: 'kavenegar', SMS_API_KEY: 'K', SMS_TEMPLATE: 'verify' } as never);
    expect(String(f.mock.calls[0][0])).toBe('https://api.kavenegar.com/v1/K/verify/lookup.json?receptor=09121234567&token=123456&template=verify');
    await sendSmsCode('09121234567', '123456', 'شرکت', { SMS_PROVIDER: 'kavenegar', SMS_API_KEY: 'K', SMS_SENDER: '1000' } as never);
    const u = new URL(String(f.mock.calls[1][0])); expect(u.pathname).toBe('/v1/K/sms/send.json'); expect(u.searchParams.get('message')).toBe(smsText('123456', 'شرکت')); expect(u.searchParams.get('sender')).toBe('1000');
    vi.unstubAllGlobals();
  });
  it('sms.ir: verify endpoint with api key header and template parameter', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' }); vi.stubGlobal('fetch', f);
    await sendSmsCode('09121234567', '654321', 'شرکت', { SMS_PROVIDER: 'smsir', SMS_API_KEY: 'KEY', SMS_TEMPLATE: '100000' } as never);
    const [url, init] = f.mock.calls[0]; expect(url).toBe('https://api.sms.ir/v1/send/verify'); expect((init.headers as Record<string, string>)['x-api-key']).toBe('KEY');
    expect(JSON.parse(init.body)).toEqual({ mobile: '09121234567', templateId: 100000, parameters: [{ name: 'Code', value: '654321' }] });
    vi.unstubAllGlobals();
  });
  it('reports failures with a safe message (no secrets) and rejects bad numbers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'bad key' })); vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sendSmsCode('09121234567', '1', 'x', { SMS_PROVIDER: 'kavenegar', SMS_API_KEY: 'SECRET', SMS_TEMPLATE: 't' } as never)).rejects.toThrow(/ارسال پیامک ناموفق/);
    await expect(sendSmsCode('123', '1', 'x', { SMS_PROVIDER: 'console' } as never)).rejects.toThrow(/معتبر/);
    vi.unstubAllGlobals();
  });
});
