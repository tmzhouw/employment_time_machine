import { NextRequest, NextResponse } from 'next/server';
import {
  checkGraduateAuthRateLimit,
  clearGraduateAuthFailure,
  getGraduateCallerSession,
  issueGraduateCallerCookie,
  recordGraduateAuthFailure,
  verifyGraduateCallerPassword,
} from '@/lib/graduate-auth';

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';
  const rateKey = `caller:${ip}`;

  const body = await request.json().catch(() => null);
  const callerName = typeof body?.callerName === 'string' ? body.callerName.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!callerName || callerName.length < 2 || callerName.length > 20) {
    return NextResponse.json({ error: '请输入您的真实姓名（2~20字），用于话术播报和进度统计' }, { status: 400 });
  }

  // 若已登录且仅更改坐席姓名，免重输口令
  const existing = await getGraduateCallerSession();
  if (existing && !password.trim()) {
    await issueGraduateCallerCookie(callerName);
    return NextResponse.json({ authenticated: true, callerName });
  }

  const rate = checkGraduateAuthRateLimit(rateKey);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `口令尝试过于频繁，请 ${rate.retryAfterSeconds ?? 60} 秒后再试` },
      { status: 429 }
    );
  }

  if (!password.trim()) {
    return NextResponse.json({ error: '请输入内部回访工作口令' }, { status: 400 });
  }

  if (!verifyGraduateCallerPassword(password)) {
    recordGraduateAuthFailure(rateKey);
    return NextResponse.json({ error: '回访口令不正确，请联系管理员确认' }, { status: 401 });
  }

  clearGraduateAuthFailure(rateKey);
  await issueGraduateCallerCookie(callerName);
  return NextResponse.json({ authenticated: true, callerName });
}
