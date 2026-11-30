import 'server-only';

interface AttemptRecord {
    count: number;
    firstAttemptAt: number;
    lockedUntil: number | null;
}

const MAX_ACCOUNT_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 20;
const WINDOW_MS = 10 * 60 * 1000; // 10 分钟统计窗口
const LOCK_MS = 10 * 60 * 1000;   // 触发后锁定 10 分钟

const accountAttempts = new Map<string, AttemptRecord>();
const ipAttempts = new Map<string, AttemptRecord>();

function pruneStale(store: Map<string, AttemptRecord>, now: number) {
    if (store.size < 300) return;
    for (const [key, rec] of store.entries()) {
        const expiredLock = rec.lockedUntil !== null && rec.lockedUntil <= now;
        const expiredWindow = rec.lockedUntil === null && now - rec.firstAttemptAt > WINDOW_MS;
        if (expiredLock || expiredWindow) {
            store.delete(key);
        }
    }
}

function isLocked(store: Map<string, AttemptRecord>, key: string, now: number): number | null {
    const rec = store.get(key);
    if (!rec) return null;
    if (rec.lockedUntil && rec.lockedUntil > now) {
        return Math.ceil((rec.lockedUntil - now) / 60000);
    }
    if (rec.lockedUntil && rec.lockedUntil <= now) {
        store.delete(key);
        return null;
    }
    if (now - rec.firstAttemptAt > WINDOW_MS) {
        store.delete(key);
        return null;
    }
    return null;
}

function bumpFailure(store: Map<string, AttemptRecord>, key: string, limit: number, now: number): {
    locked: boolean;
    remainingAttempts: number;
} {
    pruneStale(store, now);
    const existing = store.get(key);
    let next: AttemptRecord;

    if (!existing || now - existing.firstAttemptAt > WINDOW_MS) {
        next = { count: 1, firstAttemptAt: now, lockedUntil: null };
    } else {
        next = { ...existing, count: existing.count + 1 };
    }

    if (next.count >= limit) {
        next.lockedUntil = now + LOCK_MS;
        store.set(key, next);
        return { locked: true, remainingAttempts: 0 };
    }

    store.set(key, next);
    return { locked: false, remainingAttempts: Math.max(0, limit - next.count) };
}

function makeAccountKey(username: string, ip: string): string {
    return `${username.trim().toLowerCase()}::${ip}`;
}

export function checkLoginRateLimit(username: string, ip: string): {
    blocked: boolean;
    message?: string;
} {
    const now = Date.now();
    const ipLockMin = isLocked(ipAttempts, ip, now);
    if (ipLockMin !== null) {
        return {
            blocked: true,
            message: `当前网络登录失败次数过多，已临时保护锁定，请于 ${ipLockMin} 分钟后再试`,
        };
    }

    const acctLockMin = isLocked(accountAttempts, makeAccountKey(username, ip), now);
    if (acctLockMin !== null) {
        return {
            blocked: true,
            message: `该账号连续输错密码次数过多，已临时锁定，请于 ${acctLockMin} 分钟后再试`,
        };
    }

    return { blocked: false };
}

export function recordLoginFailure(username: string, ip: string): {
    locked: boolean;
    remainingAttempts: number;
} {
    const now = Date.now();
    bumpFailure(ipAttempts, ip, MAX_IP_ATTEMPTS, now);
    return bumpFailure(accountAttempts, makeAccountKey(username, ip), MAX_ACCOUNT_ATTEMPTS, now);
}

export function clearLoginFailures(username: string, ip: string): void {
    accountAttempts.delete(makeAccountKey(username, ip));
}
