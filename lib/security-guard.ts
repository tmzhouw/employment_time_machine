import 'server-only';
import { headers } from 'next/headers';
import { getPgPool } from './db';
import { writeAuditLog } from './audit';
import type { SessionUser } from './session-utils';

const ONE_MINUTE_MS = 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const COOLDOWN_DURATION_MS = 30 * 60 * 1000;
const MAX_CONCURRENT_SESSIONS = process.env.NODE_ENV === 'production' ? 2 : 8;
const SESSION_CACHE_TTL_MS = 15_000;
const SESSION_CACHE_MAX_ENTRIES = 2000;

interface SessionCacheEntry {
    isActive: boolean;
    sids: string[];
    expiresAt: number;
}

interface UniqueWindowRecord {
    /** companyKey -> firstSeenTimestamp within 1-min window */
    minuteCompanies: Map<string, number>;
    /** companyKey -> firstSeenTimestamp within 24h window */
    dayCompanies: Map<string, number>;
    /** raw request timestamps within 1-min window */
    rawMinuteHits: number[];
    /** last time we wrote a quota-reached audit log */
    lastQuotaAuditAt: number;
}

interface CounterWindowRecord {
    minuteHits: number[];
    hourHits: number[];
}

interface SecurityStore {
    historyByUser: Map<string, UniqueWindowRecord>;
    phoneByUser: Map<string, UniqueWindowRecord>;
    aiByUser: Map<string, CounterWindowRecord>;
    drilldownByUser: Map<string, CounterWindowRecord>;
    cooldownUntilByUser: Map<string, number>;
    activeSessionsByUser: Map<string, SessionCacheEntry>;
    pgColumnEnsured: boolean;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmSecurityStore: SecurityStore | undefined;
}

function getStore(): SecurityStore {
    if (!globalThis.__etmSecurityStore) {
        globalThis.__etmSecurityStore = {
            historyByUser: new Map(),
            phoneByUser: new Map(),
            aiByUser: new Map(),
            drilldownByUser: new Map(),
            cooldownUntilByUser: new Map(),
            activeSessionsByUser: new Map(),
            pgColumnEnsured: false,
        };
    }
    return globalThis.__etmSecurityStore;
}

async function ensureSessionColumn(): Promise<void> {
    const store = getStore();
    if (store.pgColumnEnsured) return;
    const pool = getPgPool();
    if (!pool) return;
    try {
        await pool.query(
            `ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS active_session_ids TEXT[] DEFAULT '{}'`
        );
        store.pgColumnEnsured = true;
    } catch {
        // Ignore during build or read-only states
    }
}

export async function getRequestClientIp(): Promise<string> {
    try {
        const h = await headers();
        const forwarded = h.get('x-forwarded-for');
        if (forwarded) return forwarded.split(',')[0].trim();
        return h.get('x-real-ip') || 'unknown';
    } catch {
        return 'unknown';
    }
}

function getCachedSessionEntry(
    store: SecurityStore,
    userId: string
): SessionCacheEntry | undefined {
    const entry = store.activeSessionsByUser.get(userId);
    if (!entry) return undefined;
    // Touch entry for LRU recency
    store.activeSessionsByUser.delete(userId);
    store.activeSessionsByUser.set(userId, entry);
    return entry;
}

function setCachedSessionEntry(
    store: SecurityStore,
    userId: string,
    entry: SessionCacheEntry
): void {
    if (store.activeSessionsByUser.has(userId)) {
        store.activeSessionsByUser.delete(userId);
    }
    store.activeSessionsByUser.set(userId, entry);
    while (store.activeSessionsByUser.size > SESSION_CACHE_MAX_ENTRIES) {
        const oldestKey = store.activeSessionsByUser.keys().next().value;
        if (oldestKey === undefined) break;
        store.activeSessionsByUser.delete(oldestKey);
    }
}

/**
 * 立即失效指定用户的 15 秒会话校验内存缓存
 */
export function invalidateUserSessionCache(userId: string): void {
    if (!userId) return;
    getStore().activeSessionsByUser.delete(userId);
}

/**
 * 吊销指定用户的全部在线会话：清空数据库 active_session_ids 并立即失效内存缓存
 */
export async function revokeAllUserSessions(userId: string): Promise<void> {
    if (!userId) return;
    const store = getStore();
    const now = Date.now();
    // 先将内存缓存置为空会话槽位，防止 DB 更新期间出现并发竞态放行
    setCachedSessionEntry(store, userId, {
        isActive: true,
        sids: [],
        expiresAt: now + SESSION_CACHE_TTL_MS,
    });

    const pool = getPgPool();
    if (pool) {
        await ensureSessionColumn();
        try {
            await pool.query(
                'UPDATE auth_users SET active_session_ids = $1 WHERE id = $2',
                [[] as string[], userId]
            );
        } catch {
            // ignore
        }
        // DB 更新后立即移除缓存，确保下次鉴权重新读取最新 is_active 与空会话列表
        invalidateUserSessionCache(userId);
    }
}

/**
 * 登记新登录会话：同一账号最多保留最近 2 台设备在线，第 3 台登录自动淘汰最早会话
 */
export async function registerUserSession(userId: string, sid: string): Promise<void> {
    const store = getStore();
    const pool = getPgPool();
    const existingEntry = getCachedSessionEntry(store, userId);
    let existing: string[] = existingEntry?.sids || [];
    let isActive = existingEntry ? existingEntry.isActive : true;

    if (pool) {
        await ensureSessionColumn();
        try {
            const res = await pool.query(
                'SELECT active_session_ids, is_active FROM auth_users WHERE id = $1 LIMIT 1',
                [userId]
            );
            const row = res.rows[0];
            if (row) {
                isActive = row.is_active !== false;
                existing = Array.isArray(row.active_session_ids) ? row.active_session_ids : [];
            }
        } catch {
            // fallback to memory
        }
    }

    const nextSids = [...existing.filter((x) => x && x !== sid), sid].slice(-MAX_CONCURRENT_SESSIONS);
    setCachedSessionEntry(store, userId, {
        isActive,
        sids: nextSids,
        expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });

    if (pool) {
        try {
            await pool.query('UPDATE auth_users SET active_session_ids = $1 WHERE id = $2', [
                nextSids,
                userId,
            ]);
        } catch {
            invalidateUserSessionCache(userId);
        }
    }
}

export async function removeUserSession(userId: string, sid?: string): Promise<void> {
    if (!userId) return;
    if (!sid) {
        invalidateUserSessionCache(userId);
        return;
    }
    const store = getStore();
    const existingEntry = getCachedSessionEntry(store, userId);
    const cur = existingEntry?.sids || [];
    const nextSids = cur.filter((x) => x !== sid);
    setCachedSessionEntry(store, userId, {
        isActive: existingEntry ? existingEntry.isActive : true,
        sids: nextSids,
        expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });

    const pool = getPgPool();
    if (pool) {
        await ensureSessionColumn();
        try {
            const res = await pool.query(
                'UPDATE auth_users SET active_session_ids = array_remove(active_session_ids, $1) WHERE id = $2 RETURNING active_session_ids, is_active',
                [sid, userId]
            );
            const row = res.rows[0];
            if (row) {
                setCachedSessionEntry(store, userId, {
                    isActive: row.is_active !== false,
                    sids: Array.isArray(row.active_session_ids) ? row.active_session_ids : [],
                    expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
                });
            } else {
                invalidateUserSessionCache(userId);
            }
        } catch {
            invalidateUserSessionCache(userId);
        }
    }
}

/**
 * 校验当前会话是否仍在有效设备槽位且未处于反爬冷却期
 * - 带 15 秒内存 LRU 缓存（上限 2000 条）
 * - 只要传入 sid，必须满足 isActive === true 且 sids.includes(sid)（sids 为空时一律拒绝）
 */
export async function isUserSessionValid(
    userId: string,
    role: string,
    sid?: string
): Promise<boolean> {
    const store = getStore();
    const now = Date.now();

    // 1. 检查是否触发机器狂刷 30 分钟冷却（SUPER_ADMIN 不踢出后台，仅在业务接口冷却）
    const cooldownUntil = store.cooldownUntilByUser.get(userId) || 0;
    if (cooldownUntil > now && role !== 'SUPER_ADMIN') {
        return false;
    }

    // 2. 检查并发设备上限（最多 2 台）与账号启用状态（15 秒 LRU 缓存）
    let cached = getCachedSessionEntry(store, userId);
    const pool = getPgPool();
    if (pool && (!cached || cached.expiresAt <= now)) {
        await ensureSessionColumn();
        try {
            const res = await pool.query(
                'SELECT active_session_ids, is_active FROM auth_users WHERE id = $1 LIMIT 1',
                [userId]
            );
            const row = res.rows[0];
            if (!row) {
                cached = {
                    isActive: false,
                    sids: [],
                    expiresAt: now + SESSION_CACHE_TTL_MS,
                };
                setCachedSessionEntry(store, userId, cached);
                return false;
            }
            const isActive = row.is_active !== false;
            const dbSids = Array.isArray(row.active_session_ids)
                ? row.active_session_ids.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
                : [];
            cached = {
                isActive,
                sids: dbSids,
                expiresAt: now + SESSION_CACHE_TTL_MS,
            };
            setCachedSessionEntry(store, userId, cached);
        } catch {
            // fallback to stale memory entry if DB temporarily unavailable
        }
    }

    if (cached) {
        if (!cached.isActive) {
            return false;
        }
        if (sid) {
            // 严禁在 sids 为空时跳过校验放行：只要携带 sid，必须明确在有效槽位内
            return cached.sids.includes(sid);
        }
        // 兼容未携带 sid 的历史会话：仅当尚无任何 sid 登记记录时放行
        if (cached.sids.length > 0) {
            return false;
        }
    }

    return true;
}

function pruneMapWindow(map: Map<string, number>, cutoff: number) {
    map.forEach((ts, key) => {
        if (ts < cutoff) map.delete(key);
    });
}

export interface GateDecision {
    allowed: boolean;
    code?: 'QUOTA_MINUTE' | 'QUOTA_DAY' | 'SCRAPER_COOLDOWN';
    message?: string;
}

/**
 * 单企历史缺工序列统一闸门（按去重后的不同企业计数 + 机器狂刷熔断）
 * - GOV_VIEWER / TOWN_ADMIN: <= 15 家不同企业/分钟, <= 60 家不同企业/24h, 狂刷线 > 40 次/分钟
 * - SUPER_ADMIN: <= 20 家不同企业/分钟, <= 120 家不同企业/24h, 狂刷线 > 60 次/分钟
 */
export async function checkCompanyHistoryAccess(
    user: SessionUser,
    companyName: string
): Promise<GateDecision> {
    const store = getStore();
    const now = Date.now();
    const userId = user.id;
    const isSuper = user.role === 'SUPER_ADMIN';

    const cooldownUntil = store.cooldownUntilByUser.get(userId) || 0;
    if (cooldownUntil > now) {
        const remainMin = Math.max(1, Math.ceil((cooldownUntil - now) / ONE_MINUTE_MS));
        return {
            allowed: false,
            code: 'SCRAPER_COOLDOWN',
            message: `检测到异常高频连续抓取行为，账号明细接口已进入安全冷却（约 ${remainMin} 分钟后恢复）`,
        };
    }

    let rec = store.historyByUser.get(userId);
    if (!rec) {
        rec = {
            minuteCompanies: new Map(),
            dayCompanies: new Map(),
            rawMinuteHits: [],
            lastQuotaAuditAt: 0,
        };
        store.historyByUser.set(userId, rec);
    }

    rec.rawMinuteHits = rec.rawMinuteHits.filter((ts) => ts >= now - ONE_MINUTE_MS);
    rec.rawMinuteHits.push(now);
    pruneMapWindow(rec.minuteCompanies, now - ONE_MINUTE_MS);
    pruneMapWindow(rec.dayCompanies, now - ONE_DAY_MS);

    const burstLimit = isSuper ? 60 : 40;
    if (rec.rawMinuteHits.length > burstLimit) {
        store.cooldownUntilByUser.set(userId, now + COOLDOWN_DURATION_MS);
        if (!isSuper) {
            await revokeAllUserSessions(userId);
        }
        const ip = await getRequestClientIp();
        await writeAuditLog({
            adminId: userId,
            action: 'SCRAPER_ALERT',
            details: {
                username: user.username,
                role: user.role,
                ip,
                reason: `1分钟内连续请求单企历史数据 ${rec.rawMinuteHits.length} 次，触发30分钟反爬熔断`,
                lastTarget: companyName,
            },
        });
        return {
            allowed: false,
            code: 'SCRAPER_COOLDOWN',
            message: '检测到疑似自动化脚本高频遍历请求，当前会话已触发 30 分钟安全冻结并上报审计中心。',
        };
    }

    const key = companyName.trim();
    const minUniqueLimit = isSuper ? 20 : 15;
    const dayUniqueLimit = isSuper ? 120 : 60;

    // 同一家企业反复点击对比、切年份或刷新页面不重复扣减配额
    if (!rec.minuteCompanies.has(key) && rec.minuteCompanies.size >= minUniqueLimit) {
        return {
            allowed: false,
            code: 'QUOTA_MINUTE',
            message: `您查看不同企业明细的速度过快（每分钟上限 ${minUniqueLimit} 家），请稍候片刻再试；宏观大盘与报告不受影响。`,
        };
    }

    if (!rec.dayCompanies.has(key) && rec.dayCompanies.size >= dayUniqueLimit) {
        if (now - rec.lastQuotaAuditAt > ONE_HOUR_MS) {
            rec.lastQuotaAuditAt = now;
            const ip = await getRequestClientIp();
            await writeAuditLog({
                adminId: userId,
                action: 'HISTORY_QUOTA_LIMIT',
                details: {
                    username: user.username,
                    role: user.role,
                    ip,
                    uniqueCount24h: rec.dayCompanies.size,
                    attemptedCompany: key,
                },
            });
        }
        return {
            allowed: false,
            code: 'QUOTA_DAY',
            message: `今日调阅不同企业历史明细已达安全配额上限（${dayUniqueLimit} 家/24小时），宏观大盘、行业分析与公文报告仍可正常浏览。`,
        };
    }

    if (!rec.minuteCompanies.has(key)) rec.minuteCompanies.set(key, now);
    if (!rec.dayCompanies.has(key)) rec.dayCompanies.set(key, now);

    return { allowed: true };
}

/**
 * 查看企业完整手机号配额与强制审计日志
 */
export async function checkAndAuditPhoneReveal(
    user: SessionUser,
    companyId: string | null | undefined,
    companyName: string
): Promise<GateDecision> {
    const store = getStore();
    const now = Date.now();
    const userId = user.id;
    const isSuper = user.role === 'SUPER_ADMIN';

    let rec = store.phoneByUser.get(userId);
    if (!rec) {
        rec = {
            minuteCompanies: new Map(),
            dayCompanies: new Map(),
            rawMinuteHits: [],
            lastQuotaAuditAt: 0,
        };
        store.phoneByUser.set(userId, rec);
    }

    pruneMapWindow(rec.minuteCompanies, now - ONE_MINUTE_MS);
    pruneMapWindow(rec.dayCompanies, now - ONE_DAY_MS);

    const key = companyName.trim();
    const minLimit = isSuper ? 20 : 10;
    const dayLimit = isSuper ? 80 : 40;

    if (!rec.minuteCompanies.has(key) && rec.minuteCompanies.size >= minLimit) {
        return {
            allowed: false,
            code: 'QUOTA_MINUTE',
            message: `每分钟最多查看 ${minLimit} 家企业完整号码，请稍后再试`,
        };
    }

    if (!rec.dayCompanies.has(key) && rec.dayCompanies.size >= dayLimit) {
        return {
            allowed: false,
            code: 'QUOTA_DAY',
            message: `24小时内查看完整号码已达安全上限（${dayLimit} 家）`,
        };
    }

    const isNewInMinute = !rec.minuteCompanies.has(key);
    if (isNewInMinute) rec.minuteCompanies.set(key, now);
    if (!rec.dayCompanies.has(key)) rec.dayCompanies.set(key, now);

    if (isNewInMinute) {
        const ip = await getRequestClientIp();
        await writeAuditLog({
            adminId: userId,
            action: 'VIEW_COMPANY_PHONE',
            targetCompanyId: companyId || null,
            details: {
                username: user.username,
                role: user.role,
                companyName: key,
                ip,
            },
        });
    }

    return { allowed: true };
}

/**
 * AI 研判与对话接口防刷限流（宽松办公配额：20次/分钟、120次/小时；总管 30次/分钟、200次/小时）
 */
export function checkAiEndpointAccess(user: SessionUser): { allowed: boolean; message?: string } {
    const store = getStore();
    const now = Date.now();
    const isSuper = user.role === 'SUPER_ADMIN';

    let rec = store.aiByUser.get(user.id);
    if (!rec) {
        rec = { minuteHits: [], hourHits: [] };
        store.aiByUser.set(user.id, rec);
    }

    rec.minuteHits = rec.minuteHits.filter((ts) => ts >= now - ONE_MINUTE_MS);
    rec.hourHits = rec.hourHits.filter((ts) => ts >= now - ONE_HOUR_MS);

    const minLimit = isSuper ? 30 : 20;
    const hourLimit = isSuper ? 200 : 120;

    if (rec.minuteHits.length >= minLimit) {
        return { allowed: false, message: 'AI 研判请求过于密集，请稍候数十秒再试' };
    }
    if (rec.hourHits.length >= hourLimit) {
        return { allowed: false, message: '当前账号本小时 AI 研判调用次数已达上限，请稍后再试' };
    }

    rec.minuteHits.push(now);
    rec.hourHits.push(now);
    return { allowed: true };
}

/**
 * 企业库服务端翻页与行业/乡镇穿透弹窗防高速脚本扫描（<= 45 次/分钟）
 */
export function checkDrilldownOrPageRate(user: SessionUser): { allowed: boolean; message?: string } {
    const store = getStore();
    const now = Date.now();

    let rec = store.drilldownByUser.get(user.id);
    if (!rec) {
        rec = { minuteHits: [], hourHits: [] };
        store.drilldownByUser.set(user.id, rec);
    }

    rec.minuteHits = rec.minuteHits.filter((ts) => ts >= now - ONE_MINUTE_MS);
    if (rec.minuteHits.length >= 45) {
        return { allowed: false, message: '翻页或检索频率过快，请放慢操作节奏后再试' };
    }
    rec.minuteHits.push(now);
    return { allowed: true };
}
