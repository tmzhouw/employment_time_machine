import 'server-only';
import { cache } from 'react';
import crypto from 'crypto';
import { cookies, headers } from 'next/headers';
import {
    registerUserSession,
    removeUserSession,
    isUserSessionValid,
    invalidateUserSessionCache,
} from './security-guard';
import {
    signSessionToken,
    verifySessionToken,
    isGovOrAdminRole,
    isAdminRole,
    getDefaultHomeForRole,
    maskPhone,
    canViewRawPhone,
    ROLE_LABELS,
    type UserRole,
    type SessionUser,
    type SessionPayload,
} from './session-utils';

export {
    isGovOrAdminRole,
    isAdminRole,
    getDefaultHomeForRole,
    maskPhone,
    canViewRawPhone,
    ROLE_LABELS,
    type UserRole,
    type SessionUser,
    type SessionPayload,
};

export async function encrypt(payload: any, durationSeconds = 12 * 60 * 60) {
    return signSessionToken(payload, durationSeconds);
}

export async function decrypt(input: string): Promise<SessionPayload | null> {
    return verifySessionToken(input);
}

const getCachedSession = cache(async (): Promise<SessionPayload | null> => {
    const cookieStore = await cookies();
    const session = cookieStore.get('session')?.value;
    if (!session) return null;
    const verified = await verifySessionToken(session);
    if (!verified?.user) return null;

    const valid = await isUserSessionValid(verified.user.id, verified.user.role, verified.sid);
    if (!valid) return null;

    return verified;
});

export async function getSession(): Promise<SessionPayload | null> {
    return getCachedSession();
}

export async function requireGovViewerOrAdmin(): Promise<SessionUser> {
    const session = await getSession();
    if (!session?.user) {
        throw new Error('未登录或会话已失效');
    }
    if (!isGovOrAdminRole(session.user.role)) {
        throw new Error('无权访问全市监测数据');
    }
    return session.user;
}

export async function requireAdminUser(): Promise<SessionUser> {
    const session = await getSession();
    if (!session?.user) {
        throw new Error('未登录或会话已失效');
    }
    if (!isAdminRole(session.user.role)) {
        throw new Error('仅管理员可执行该操作');
    }
    return session.user;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
    const session = await getSession();
    if (!session?.user) {
        throw new Error('未登录或会话已失效');
    }
    if (session.user.role !== 'SUPER_ADMIN') {
        throw new Error('仅市级总管可执行该操作');
    }
    return session.user;
}

export async function login(user: SessionUser, rememberMe = false) {
    // 非企业账号勾选「本设备 30 天内保持登录」时签发 30 天会话，否则统一保持 12 小时
    const canRemember30Days = rememberMe && isGovOrAdminRole(user.role);
    const durationSeconds = canRemember30Days ? 30 * 24 * 60 * 60 : 12 * 60 * 60;
    const expires = new Date(Date.now() + durationSeconds * 1000);
    const sid = crypto.randomUUID();
    await registerUserSession(user.id, sid);
    const session = await signSessionToken({ user, sid, expires: expires.toISOString() }, durationSeconds);

    const headerStore = await headers();
    const isHttps =
        headerStore.get('x-forwarded-proto') === 'https' ||
        process.env.COOKIE_SECURE === 'true';

    const cookieStore = await cookies();
    cookieStore.set('session', session, {
        expires,
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
    });
}

export async function logout() {
    const cookieStore = await cookies();
    const existingToken = cookieStore.get('session')?.value;
    if (existingToken) {
        const parsed = await verifySessionToken(existingToken);
        if (parsed?.user?.id) {
            if (parsed.sid) {
                await removeUserSession(parsed.user.id, parsed.sid);
            }
            invalidateUserSessionCache(parsed.user.id);
        }
    }
    cookieStore.set('session', '', {
        expires: new Date(0),
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
    });
}
