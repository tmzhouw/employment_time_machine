import 'server-only';
import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import { getJwtSecretKey } from './session-utils';

export const SURVEY_SHARE_COOKIE_NAME = 'survey_share_session';
const SHARE_SESSION_DURATION_SECONDS = 7 * 24 * 60 * 60; // 7 days
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_FAILS = 12;

const failBucket = new Map<string, { count: number; resetAt: number }>();

function getExpectedPassword(): string {
  return (process.env.SURVEY_SHARE_PASSWORD || 'tm2026').trim();
}

export function verifySurveySharePassword(input: string): boolean {
  const expected = getExpectedPassword();
  const a = Buffer.from(String(input || '').trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function checkShareLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = failBucket.get(ip);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  if (entry.count >= RATE_LIMIT_MAX_FAILS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

export function recordShareLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = failBucket.get(ip);
  if (!entry || entry.resetAt <= now) {
    failBucket.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearShareLoginFailure(ip: string): void {
  failBucket.delete(ip);
}

export async function issueSurveyShareCookie(): Promise<void> {
  const token = await new SignJWT({ purpose: 'survey_share_view' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SHARE_SESSION_DURATION_SECONDS}s`)
    .sign(getJwtSecretKey());

  const headerStore = await headers();
  const isHttps =
    headerStore.get('x-forwarded-proto') === 'https' ||
    process.env.COOKIE_SECURE === 'true';

  const cookieStore = await cookies();
  cookieStore.set(SURVEY_SHARE_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: SHARE_SESSION_DURATION_SECONDS,
  });
}

export async function clearSurveyShareCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SURVEY_SHARE_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(0),
  });
}

export async function isSurveyShareAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SURVEY_SHARE_COOKIE_NAME)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: ['HS256'],
    });
    return payload?.purpose === 'survey_share_view';
  } catch {
    return false;
  }
}
