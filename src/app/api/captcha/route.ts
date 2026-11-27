import { NextResponse } from 'next/server';
import { CAPTCHA_COOKIE, newCaptcha } from '@/lib/captcha';
import { rateHit } from '@/lib/ratelimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
  if (!rateHit(`cap|${ip}`, 60, 10 * 60 * 1000)) return new NextResponse('too many requests', { status: 429 });
  const { svg, token } = await newCaptcha();
  const res = new NextResponse(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store, max-age=0' } });
  res.cookies.set(CAPTCHA_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: (process.env.APP_BASE_URL ?? '').startsWith('https://'), path: '/', maxAge: 300 });
  return res;
}
