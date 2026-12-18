import 'server-only';
import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import { getJwtSecretKey } from './session-utils';

export const GRADUATE_CALLER_COOKIE = 'graduate_caller_session';
export const GRADUATE_VIEW_COOKIE = 'graduate_view_session';

const SESSION_DURATION_SECONDS = 7 * 24 * 60 * 60; // 7 天
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_FAILS = 15;

const failBucket = new Map<string, { count: number; resetAt: number }>();

function safeCompare(input: string, expected: string): boolean {
  const a = Buffer.from(String(input || '').trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyGraduateCallerPassword(input: string): boolean {
  const expected = process.env.GRADUATE_CALLER_PASSWORD || 'tmhf2026';
  return safeCompare(input, expected);
}

export function verifyGraduateViewPassword(input: string): boolean {
  const expected = process.env.GRADUATE_VIEW_PASSWORD || process.env.SURVEY_SHARE_PASSWORD || 'tm2026';
  return safeCompare(input, expected);
}

export function checkGraduateAuthRateLimit(key: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = failBucket.get(key);
  if (!entry || entry.resetAt <= now) return { allowed: true };
  if (entry.count >= RATE_LIMIT_MAX_FAILS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

export function recordGraduateAuthFailure(key: string): void {
  const now = Date.now();
  const entry = failBucket.get(key);
  if (!entry || entry.resetAt <= now) {
    failBucket.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearGraduateAuthFailure(key: string): void {
  failBucket.delete(key);
}

async function isHttpsRequest(): Promise<boolean> {
  const headerStore = await headers();
  return (
    headerStore.get('x-forwarded-proto') === 'https' ||
    process.env.COOKIE_SECURE === 'true'
  );
}

export async function issueGraduateCallerCookie(callerName: string): Promise<void> {
  const cleanName = String(callerName || '').trim().slice(0, 32);
  const token = await new SignJWT({ purpose: 'graduate_caller', callerName: cleanName })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getJwtSecretKey());

  const cookieStore = await cookies();
  cookieStore.set(GRADUATE_CALLER_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: await isHttpsRequest(),
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function clearGraduateCallerCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(GRADUATE_CALLER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(0),
  });
}

export async function getGraduateCallerSession(): Promise<{ callerName: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(GRADUATE_CALLER_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), { algorithms: ['HS256'] });
    if (payload?.purpose !== 'graduate_caller') return null;
    const callerName = String(payload?.callerName || '').trim();
    return callerName ? { callerName } : null;
  } catch {
    return null;
  }
}

export async function issueGraduateViewCookie(): Promise<void> {
  const token = await new SignJWT({ purpose: 'graduate_view' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getJwtSecretKey());

  const cookieStore = await cookies();
  cookieStore.set(GRADUATE_VIEW_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: await isHttpsRequest(),
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function clearGraduateViewCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(GRADUATE_VIEW_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(0),
  });
}

export async function isGraduateViewAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(GRADUATE_VIEW_COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), { algorithms: ['HS256'] });
    return payload?.purpose === 'graduate_view';
  } catch {
    return false;
  }
}
