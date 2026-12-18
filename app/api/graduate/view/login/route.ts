import { NextRequest, NextResponse } from 'next/server';
import {
  checkGraduateAuthRateLimit,
  clearGraduateAuthFailure,
  issueGraduateViewCookie,
  recordGraduateAuthFailure,
  verifyGraduateViewPassword,
} from '@/lib/graduate-auth';

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';
  const rateKey = `view:${ip}`;

  const rate = checkGraduateAuthRateLimit(rateKey);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `密码尝试过于频繁，请 ${rate.retryAfterSeconds ?? 60} 秒后再试` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password.trim()) {
    return NextResponse.json({ error: '请输入访问密码' }, { status: 400 });
  }

  if (!verifyGraduateViewPassword(password)) {
    recordGraduateAuthFailure(rateKey);
    return NextResponse.json({ error: '访问密码不正确，请重试' }, { status: 401 });
  }

  clearGraduateAuthFailure(rateKey);
  await issueGraduateViewCookie();
  return NextResponse.json({ authenticated: true });
}
