/** کلاینت سامانه مؤدیان (API نسخه‌ی اول — «ارسال مستقیم مودی»، self-tsp) مطابق SDK رسمی جاوا ۰٫۰٫۵۸ و راهنمای SDK. */
import { randomUUID } from 'node:crypto';
import { encryptPackets, newPacket, normalize, signPacket, signText, withoutSigKeyId, type Packet } from './crypto';

export class MoodianError extends Error { constructor(msg: string, public status?: number, public code?: string, public body?: string) { super(msg); } }

export type Transport = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; timeoutMs: number }) => Promise<{ status: number; text: string }>;
export const fetchTransport: Transport = async (url, init) => {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), init.timeoutMs);
  try { const r = await fetch(url, { method: init.method, headers: init.headers, body: init.body, signal: ac.signal, redirect: 'manual' }); return { status: r.status, text: await r.text() }; }
  catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new MoodianError('پاسخی از سامانه مؤدیان نرسید (مهلت تمام شد)');
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : null;
    const code = String((cause as { code?: string } | null)?.code ?? '');
    // خطاهای «پیش از اتصال» (درخواست هرگز به سامانه نرسیده) با خیال راحت دوباره امتحان می‌شوند
    const safe = ['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ENOTFOUND', 'EAI_AGAIN'].includes(code) || /Connect Timeout/i.test(cause?.message ?? '');
    throw new MoodianError('اتصال به سامانه مؤدیان برقرار نشد: ' + (e instanceof Error ? (cause ? cause.message : e.message) : String(e)), undefined, safe ? 'CONNECT' : undefined);
  }
  finally { clearTimeout(t); }
};

export interface ClientConfig { baseUrl: string; baseUrls?: string[]; retryDelaysMs?: number[]; timeoutMs?: number; memoryId: string; privateKey: string; keyId?: string | null; orgPublicKey?: string | null; orgKeyId?: string | null; transport?: Transport; token?: { token: string; exp: number } | null }
export interface CallInfo { requestTraceId: string; status: number }
export interface SendResult { uid: string; referenceNumber: string | null; errorCode: string | null; errorDetail: string | null }
export interface InquiryItem { referenceNumber: string | null; uid: string | null; status: string; error: { code?: string; message?: string; errorType?: string }[]; warning: { code?: string; message?: string }[]; confirmationReferenceId?: string | null; packetType?: string | null }

const jparse = (t: string) => { try { return JSON.parse(t); } catch { return null; } };
const errText = (e: unknown) => (Array.isArray(e) && e.length ? e.map((x) => [x?.code, x?.message].filter(Boolean).join(': ')).join(' | ') : '');

export class MoodianClient {
  lastCall: CallInfo | null = null;
  constructor(public cfg: ClientConfig) { this.cfg.baseUrl = cfg.baseUrl.replace(/\/+$/, ''); }
  private tp() { return this.cfg.transport ?? fetchTransport; }
  private headers(extra: Record<string, string> = {}) { return { requestTraceId: randomUUID(), timestamp: String(Date.now()), ...extra }; }
  /** مسیر نسبت به آدرس پایه؛ ۵۰۲/۵۰۳/۵۰۴ چند بار با تأخیر تکرار می‌شود و ۴۰۴ آدرس جایگزین را امتحان می‌کند. */
  private async post(path: string, headers: Record<string, string>, body: unknown) {
    const bases = [this.cfg.baseUrl, ...(this.cfg.baseUrls ?? []).filter((u) => u.replace(/\/+$/, '') !== this.cfg.baseUrl)].map((u) => u.replace(/\/+$/, ''));
    const delays = this.cfg.retryDelaysMs ?? [2000, 4000, 6000]; let r: { status: number; text: string } = { status: 0, text: '' };
    for (const base of bases) {
      for (let i = 0; ; i++) {
        try { r = await this.tp()(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json', ...headers }, body: JSON.stringify(body), timeoutMs: this.cfg.timeoutMs ?? 60_000 }); }
        catch (e) { if (e instanceof MoodianError && e.code === 'CONNECT' && i < delays.length) { if (delays[i]) await new Promise((x) => setTimeout(x, delays[i])); continue; } throw e; }
        if ([502, 503, 504].includes(r.status) && i < delays.length) { if (delays[i]) await new Promise((x) => setTimeout(x, delays[i])); continue; }
        break;
      }
      if (r.status === 404) continue; // مسیر عوض شده؛ آدرس بعدی
      this.cfg.baseUrl = base; break;
    }
    this.lastCall = { requestTraceId: headers.requestTraceId, status: r.status };
    if (r.status === 401) throw new MoodianError('توکن دسترسی نامعتبر یا منقضی است', 401, 'UNAUTHORIZED', r.text.slice(0, 500));
    if (r.status < 200 || r.status >= 300) { const j = jparse(r.text); throw new MoodianError(`خطای سامانه مؤدیان (HTTP ${r.status})${errText(j?.errors) ? ': ' + errText(j.errors) : ''}`, r.status, undefined, r.text.slice(0, 500)); }
    return jparse(r.text) as Record<string, unknown> | null;
  }

  /** درخواست همگام: امضا همیشه روی «بسته + هدرها»؛ داده‌ی بسته نه امضا می‌شود نه رمز (مثل SDK). */
  private async sync(packetType: string, data: unknown, auth: boolean, fiscalId: string | null = this.cfg.memoryId) {
    const packet = newPacket({ uid: randomUUID(), packetType, fiscalId, data });
    const h = this.headers(auth ? { Authorization: 'Bearer ' + (await this.token()) } : {});
    const sig = signText(this.cfg.privateKey, normalize(withoutSigKeyId(packet), h) ?? '');
    const body: Record<string, unknown> = { signature: sig }; if (this.cfg.keyId) body.signatureKeyId = this.cfg.keyId; body.packet = packet;
    const j = await this.post(`/sync/${packetType.toUpperCase()}`, h, body);
    if (!j) throw new MoodianError('پاسخ خالی از سامانه مؤدیان');
    const errs = j.errors as { code?: string; message?: string }[] | undefined;
    if (errs?.length) throw new MoodianError(errText(errs), this.lastCall?.status, errs[0].code);
    return (j.result as { data?: unknown; packetType?: string } | null)?.data ?? null;
  }
  private async withRetryAuth<T>(fn: () => Promise<T>): Promise<T> {
    try { return await fn(); } catch (e) { if (e instanceof MoodianError && e.status === 401) { this.cfg.token = null; return await fn(); } throw e; }
  }

  async serverInformation() {
    const d = (await this.sync('GET_SERVER_INFORMATION', null, false)) as { serverTime?: number; publicKeys?: { key: string; id: string; algorithm?: string; purpose?: number }[] } | null;
    const k = d?.publicKeys?.[0]; if (!k?.key) throw new MoodianError('کلید عمومی سازمان در پاسخ سرور نبود');
    this.cfg.orgPublicKey = k.key; this.cfg.orgKeyId = k.id; return { serverTime: d?.serverTime ?? null, keyId: k.id, publicKey: k.key };
  }
  /** توکن دسترسی؛ در حافظه نگه داشته می‌شود و پیش از انقضا نو می‌شود. */
  async token(force = false): Promise<string> {
    const now = Date.now(); if (!force && this.cfg.token && this.cfg.token.exp > now + 30_000) return this.cfg.token.token;
    const d = (await this.sync('GET_TOKEN', { username: this.cfg.memoryId }, false)) as { token?: string; expiresIn?: number } | null;
    if (!d?.token) throw new MoodianError('توکن دسترسی دریافت نشد؛ شناسه حافظه یا کلید ثبت‌شده در کارپوشه را بررسی کنید');
    const ei = Number(d.expiresIn ?? 0); const ms = ei > 0 ? (ei < 1e6 ? ei * 1000 : ei) : 20 * 60_000; // واحد expiresIn در مستند نیامده؛ هر دو حالت محتاطانه پوشش داده می‌شود
    this.cfg.token = { token: d.token, exp: now + Math.floor(ms * 0.8) }; return d.token;
  }

  /** ارسال ناهمگام فاکتورها: هر فاکتور یک بسته؛ امضای بسته + رمزنگاری با کلید سازمان + امضای کل درخواست. */
  async sendInvoices(items: { uid: string; invoice: unknown }[]): Promise<SendResult[]> {
    if (!items.length) return [];
    if (!this.cfg.orgPublicKey || !this.cfg.orgKeyId) await this.serverInformation();
    return this.withRetryAuth(async () => {
      const packets: Packet[] = items.map((it) => newPacket({ uid: it.uid, packetType: 'INVOICE.V01', fiscalId: this.cfg.memoryId, data: it.invoice }));
      const keyId = this.cfg.keyId ?? null;
      for (const p of packets) signPacket(p, this.cfg.privateKey, keyId);
      encryptPackets(packets, this.cfg.orgPublicKey!, this.cfg.orgKeyId!);
      const h = this.headers({ Authorization: 'Bearer ' + (await this.token()) });
      const norm = normalize(packets.map((p) => (p.signatureKeyId ? p : withoutSigKeyId(p))), h) ?? '';
      const body: Record<string, unknown> = { signature: signText(this.cfg.privateKey, norm) }; if (keyId) body.signatureKeyId = keyId; body.packets = packets;
      const j = await this.post('/async/normal-enqueue', h, body);
      const errs = j?.errors as { code?: string; message?: string }[] | undefined; if (errs?.length) throw new MoodianError(errText(errs), this.lastCall?.status, errs[0].code);
      const res = (j?.result as { uid: string; referenceNumber?: string | null; errorCode?: string | null; errorDetail?: string | null }[] | undefined) ?? [];
      return items.map((it) => { const r = res.find((x) => x.uid === it.uid); return { uid: it.uid, referenceNumber: r?.referenceNumber ?? null, errorCode: r ? r.errorCode ?? null : 'NO_RESULT', errorDetail: r ? r.errorDetail ?? null : 'پاسخی برای این بسته برنگشت' }; });
    });
  }

  private async inquiry(type: string, data: unknown): Promise<InquiryItem[]> {
    return this.withRetryAuth(async () => {
      const d = (await this.sync(type, data, true)) as { referenceNumber?: string; uid?: string; status?: string; packetType?: string; data?: { error?: unknown[]; warning?: unknown[]; confirmationReferenceId?: string } }[] | null;
      return (d ?? []).map((x) => ({ referenceNumber: x.referenceNumber ?? null, uid: x.uid ?? null, status: String(x.status ?? ''), error: (x.data?.error ?? []) as InquiryItem['error'], warning: (x.data?.warning ?? []) as InquiryItem['warning'], confirmationReferenceId: x.data?.confirmationReferenceId ?? null, packetType: x.packetType ?? null }));
    });
  }
  inquiryByUid(uids: string[]) { return this.inquiry('INQUIRY_BY_UID', uids.map((uid) => ({ uid, fiscalId: this.cfg.memoryId }))); }
  inquiryByReference(refs: string[]) { return this.inquiry('INQUIRY_BY_REFERENCE_NUMBER', { referenceNumber: refs }); }
  async fiscalInformation() { return this.withRetryAuth(() => this.sync('GET_FISCAL_INFORMATION', this.cfg.memoryId, true)); }
}
export { errText as moodianErrText };
