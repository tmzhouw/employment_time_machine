import { NextRequest, NextResponse } from 'next/server';
import {
  checkShareLoginRateLimit,
  clearShareLoginFailure,
  issueSurveyShareCookie,
  recordShareLoginFailure,
  verifySurveySharePassword,
} from '@/lib/survey-share-auth';

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const rate = checkShareLoginRateLimit(ip);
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

  if (!verifySurveySharePassword(password)) {
    recordShareLoginFailure(ip);
    return NextResponse.json({ error: '访问密码不正确，请重试' }, { status: 401 });
  }

  clearShareLoginFailure(ip);
  await issueSurveyShareCookie();
  return NextResponse.json({ authenticated: true });
}
