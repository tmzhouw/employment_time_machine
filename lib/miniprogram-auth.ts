import 'server-only';
import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { getPgPool } from './db';
import { supabaseAdmin } from './supabase-admin';
import {
    getJwtSecretKey,
    signSessionToken,
    verifySessionToken,
    isGovOrAdminRole,
    isAdminRole,
    ROLE_LABELS,
    type SessionUser,
    type SessionPayload,
    type UserRole,
} from './session-utils';
import {
    registerUserSession,
    isUserSessionValid,
    invalidateUserSessionCache,
    revokeAllUserSessions,
} from './security-guard';

const MP_SESSION_DURATION_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SSO_TICKET_TTL_MS = 45 * 1000; // 45 seconds, strictly single-use

interface SsoTicketRecord {
    user: SessionUser;
    sid: string;
    targetPath: string;
    expiresAt: number;
}

interface WxTokenCache {
    accessToken: string;
    expiresAt: number;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmMpColumnsEnsured: boolean | undefined;
    // eslint-disable-next-line no-var
    var __etmMpSsoTickets: Map<string, SsoTicketRecord> | undefined;
    // eslint-disable-next-line no-var
    var __etmWxAccessToken: WxTokenCache | undefined;
}

function getTicketStore(): Map<string, SsoTicketRecord> {
    if (!globalThis.__etmMpSsoTickets) {
        globalThis.__etmMpSsoTickets = new Map();
    }
    return globalThis.__etmMpSsoTickets;
}

export async function ensureMpAuthColumns(): Promise<void> {
    if (globalThis.__etmMpColumnsEnsured) return;
    const pool = getPgPool();
    if (!pool) return;
    try {
        await pool.query(`
            ALTER TABLE auth_users
            ADD COLUMN IF NOT EXISTS wx_openid TEXT,
            ADD COLUMN IF NOT EXISTS wx_bound_at TIMESTAMPTZ;
        `);
        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_users_wx_openid
            ON auth_users (wx_openid)
            WHERE wx_openid IS NOT NULL;
        `);
        globalThis.__etmMpColumnsEnsured = true;
    } catch {
        // Ignore in read-only or build states
    }
}

export function isWeChatMpConfigured(): boolean {
    return Boolean(
        process.env.WX_MP_APP_ID?.trim() && process.env.WX_MP_APP_SECRET?.trim()
    );
}

export async function exchangeWeChatCode(
    jsCode: string
): Promise<{ openid: string; unionid?: string }> {
    const appId = process.env.WX_MP_APP_ID?.trim();
    const appSecret = process.env.WX_MP_APP_SECRET?.trim();
    if (!appId || !appSecret) {
        throw new Error(
            '服务端尚未配置微信小程序 WX_MP_APP_ID / WX_MP_APP_SECRET，当前请先使用账号密码登录联调'
        );
    }

    const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
    url.searchParams.set('appid', appId);
    url.searchParams.set('secret', appSecret);
    url.searchParams.set('js_code', jsCode);
    url.searchParams.set('grant_type', 'authorization_code');

    const res = await fetch(url.toString(), { cache: 'no-store' });
    const data = await res.json();
    if (!data?.openid || data.errcode) {
        throw new Error(data?.errmsg || '微信登录凭证校验失败，请重试');
    }
    return { openid: String(data.openid), unionid: data.unionid ? String(data.unionid) : undefined };
}

async function getWeChatAccessToken(): Promise<string> {
    const cached = globalThis.__etmWxAccessToken;
    if (cached && cached.expiresAt > Date.now() + 60_000) {
        return cached.accessToken;
    }

    const appId = process.env.WX_MP_APP_ID?.trim();
    const appSecret = process.env.WX_MP_APP_SECRET?.trim();
    if (!appId || !appSecret) {
        throw new Error(
            '服务端尚未配置微信小程序 WX_MP_APP_ID / WX_MP_APP_SECRET，暂无法调用手机号快速验证组件'
        );
    }

    const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
    url.searchParams.set('grant_type', 'client_credential');
    url.searchParams.set('appid', appId);
    url.searchParams.set('secret', appSecret);

    const res = await fetch(url.toString(), { cache: 'no-store' });
    const data = await res.json();
    if (!data?.access_token) {
        throw new Error(data?.errmsg || '获取微信小程序接口凭据失败');
    }

    const expiresInSec = Number(data.expires_in) || 7200;
    globalThis.__etmWxAccessToken = {
        accessToken: String(data.access_token),
        expiresAt: Date.now() + Math.max(300, expiresInSec - 300) * 1000,
    };
    return String(data.access_token);
}

export async function exchangeWeChatPhoneCode(phoneCode: string): Promise<string> {
    const accessToken = await getWeChatAccessToken();
    const url = `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(
        accessToken
    )}`;
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: phoneCode }),
        cache: 'no-store',
    });
    const data = await res.json();
    const phone =
        data?.phone_info?.purePhoneNumber || data?.phone_info?.phoneNumber;
    if (data?.errcode || !phone) {
        throw new Error(data?.errmsg || '获取微信授权手机号失败，请改用账号密码登录');
    }
    return String(phone).trim();
}

export interface DbAuthUserRow {
    id: string;
    username: string;
    password_hash: string;
    role: UserRole;
    company_id: string | null;
    town: string | null;
    is_active: boolean;
    must_change_password?: boolean;
    wx_openid?: string | null;
    wx_bound_at?: string | null;
}

export function buildSessionUserFromRow(row: DbAuthUserRow): SessionUser {
    return {
        id: row.id,
        username: row.username,
        role: row.role,
        companyId: row.company_id ?? null,
        company_id: row.company_id ?? null,
        town: row.town ?? null,
        mustChangePassword: Boolean(row.must_change_password),
        must_change_password: Boolean(row.must_change_password),
    };
}

export function formatMpClientUser(user: SessionUser, companyName?: string | null) {
    return {
        id: user.id,
        username: user.username,
        role: user.role,
        roleLabel: ROLE_LABELS[user.role] || user.role,
        town: user.town || null,
        companyId: user.companyId || user.company_id || null,
        companyName: companyName || null,
        mustChangePassword: Boolean(user.mustChangePassword),
        homeType: user.role === 'ENTERPRISE' ? 'enterprise' : 'gov',
    };
}

export async function findAuthUserByOpenId(openid: string): Promise<DbAuthUserRow | null> {
    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        const res = await pool.query(
            'SELECT * FROM auth_users WHERE wx_openid = $1 LIMIT 1',
            [openid]
        );
        return res.rows[0] || null;
    }

    const { data, error } = await supabaseAdmin
        .from('auth_users')
        .select('*')
        .eq('wx_openid', openid)
        .maybeSingle();
    if (error) return null;
    return (data as DbAuthUserRow | null) || null;
}

export async function findAuthUserByUsername(username: string): Promise<DbAuthUserRow | null> {
    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        const res = await pool.query(
            'SELECT * FROM auth_users WHERE username = $1 LIMIT 1',
            [username]
        );
        return res.rows[0] || null;
    }

    const { data } = await supabaseAdmin
        .from('auth_users')
        .select('*')
        .eq('username', username)
        .maybeSingle();
    return (data as DbAuthUserRow | null) || null;
}

export async function findEnterpriseUserByPhone(phone: string): Promise<DbAuthUserRow | null> {
    const byUsername = await findAuthUserByUsername(phone);
    if (byUsername && byUsername.role === 'ENTERPRISE') {
        return byUsername;
    }

    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        const res = await pool.query(
            `SELECT u.*
             FROM auth_users u
             INNER JOIN companies c ON u.company_id = c.id
             WHERE u.role = 'ENTERPRISE' AND c.contact_phone = $1
             ORDER BY u.is_active DESC, u.created_at DESC
             LIMIT 1`,
            [phone]
        );
        return res.rows[0] || null;
    }

    const { data: comp } = await supabaseAdmin
        .from('companies')
        .select('id')
        .eq('contact_phone', phone)
        .limit(1)
        .maybeSingle();
    if (!comp?.id) return null;

    const { data: user } = await supabaseAdmin
        .from('auth_users')
        .select('*')
        .eq('role', 'ENTERPRISE')
        .eq('company_id', comp.id)
        .limit(1)
        .maybeSingle();
    return (user as DbAuthUserRow | null) || null;
}

export async function getCompanyNameById(companyId?: string | null): Promise<string | null> {
    if (!companyId) return null;
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query('SELECT name FROM companies WHERE id = $1 LIMIT 1', [
            companyId,
        ]);
        return res.rows[0]?.name || null;
    }
    const { data } = await supabaseAdmin
        .from('companies')
        .select('name')
        .eq('id', companyId)
        .maybeSingle();
    return data?.name || null;
}

/**
 * 绑定微信 openid 到指定系统账号：
 * - 政务/管理员账号严格“一账号一微信号”：若已绑定其他微信号，拒绝覆盖，须由超管在后台解绑
 * - 同一微信号若曾绑定旧账号，自动先从旧账号释放再绑定当前账号（避免唯一索引冲突）
 */
export async function bindOpenIdToUser(
    user: DbAuthUserRow,
    openid: string
): Promise<{ bound: boolean; error?: string }> {
    if (!openid) return { bound: false };

    if (
        isGovOrAdminRole(user.role) &&
        user.wx_openid &&
        user.wx_openid !== openid
    ) {
        return {
            bound: false,
            error: '该政务账号已绑定专属微信号，如需更换手机或微信，请联系市级总管在「账号管理」解绑',
        };
    }

    if (user.wx_openid === openid) {
        return { bound: true };
    }

    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        const displaced = await pool.query(
            'UPDATE auth_users SET wx_openid = NULL, wx_bound_at = NULL WHERE wx_openid = $1 AND id <> $2 RETURNING id',
            [openid, user.id]
        );
        for (const row of displaced.rows || []) {
            if (row?.id) {
                await revokeAllUserSessions(String(row.id));
                invalidateUserSessionCache(String(row.id));
            }
        }
        await pool.query(
            'UPDATE auth_users SET wx_openid = $1, wx_bound_at = NOW() WHERE id = $2',
            [openid, user.id]
        );
        return { bound: true };
    }

    try {
        const { data: displacedRows } = await supabaseAdmin
            .from('auth_users')
            .update({ wx_openid: null, wx_bound_at: null })
            .eq('wx_openid', openid)
            .neq('id', user.id)
            .select('id');
        for (const row of displacedRows || []) {
            if (row?.id) {
                await revokeAllUserSessions(String(row.id));
                invalidateUserSessionCache(String(row.id));
            }
        }
        const { error } = await supabaseAdmin
            .from('auth_users')
            .update({ wx_openid: openid, wx_bound_at: new Date().toISOString() })
            .eq('id', user.id);
        if (error) return { bound: false };
        return { bound: true };
    } catch {
        return { bound: false };
    }
}

export async function clearUserOpenId(userId: string): Promise<void> {
    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        await pool.query(
            'UPDATE auth_users SET wx_openid = NULL, wx_bound_at = NULL WHERE id = $1',
            [userId]
        );
        invalidateUserSessionCache(userId);
        return;
    }
    try {
        await supabaseAdmin
            .from('auth_users')
            .update({ wx_openid: null, wx_bound_at: null })
            .eq('id', userId);
    } catch {
        // Ignore if column absent on un-migrated cloud DB
    } finally {
        invalidateUserSessionCache(userId);
    }
}

export async function touchUserLastLogin(userId: string): Promise<void> {
    const pool = getPgPool();
    if (pool) {
        await pool.query('UPDATE auth_users SET last_login = NOW() WHERE id = $1', [userId]);
        return;
    }
    await supabaseAdmin
        .from('auth_users')
        .update({ last_login: new Date().toISOString() })
        .eq('id', userId);
}

export async function issueMpBearerSession(
    user: SessionUser
): Promise<{ token: string; sid: string; expires: string }> {
    const sid = crypto.randomUUID();
    const expires = new Date(Date.now() + MP_SESSION_DURATION_SECONDS * 1000).toISOString();
    await registerUserSession(user.id, sid);
    const token = await signSessionToken(
        { user, sid, expires, channel: 'miniprogram' },
        MP_SESSION_DURATION_SECONDS
    );
    return { token, sid, expires };
}

export async function authenticateMpRequest(
    request: NextRequest
): Promise<SessionPayload | null> {
    const authHeader = request.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const rawToken = match?.[1]?.trim();
    if (!rawToken) return null;

    const verified = await verifySessionToken(rawToken);
    if (!verified?.user) return null;

    const valid = await isUserSessionValid(
        verified.user.id,
        verified.user.role,
        verified.sid
    );
    if (!valid) return null;

    return verified;
}

const ALLOWED_GOV_WEBVIEW_PREFIXES = ['/', '/analysis', '/report', '/admin', '/portal/profile'];

export function sanitizeWebViewTarget(rawTarget: string | null | undefined, role: UserRole): string {
    const cleaned = (rawTarget || '/').trim();
    if (!cleaned.startsWith('/') || cleaned.startsWith('//') || cleaned.startsWith('/api')) {
        return role === 'ENTERPRISE' ? '/portal' : '/';
    }

    if (role === 'ENTERPRISE') {
        return cleaned.startsWith('/portal') ? cleaned : '/portal';
    }

    const pathnameOnly = cleaned.split('?')[0];
    const allowed = ALLOWED_GOV_WEBVIEW_PREFIXES.some(
        (p) => pathnameOnly === p || (p !== '/' && pathnameOnly.startsWith(`${p}/`))
    );
    if (!allowed) return '/';

    if (pathnameOnly.startsWith('/admin') && !isAdminRole(role)) {
        return '/';
    }
    return cleaned;
}

export async function createWebViewSsoTicket(
    session: SessionPayload,
    rawTarget?: string | null
): Promise<{ ticket: string; targetPath: string }> {
    const store = getTicketStore();
    const now = Date.now();
    for (const [k, rec] of store.entries()) {
        if (rec.expiresAt <= now) store.delete(k);
    }

    const targetPath = sanitizeWebViewTarget(rawTarget, session.user.role);
    const nonce = crypto.randomBytes(24).toString('hex');
    const sid = session.sid || crypto.randomUUID();

    store.set(nonce, {
        user: session.user,
        sid,
        targetPath,
        expiresAt: now + SSO_TICKET_TTL_MS,
    });

    const ticket = await new SignJWT({
        nonce,
        uid: session.user.id,
        typ: 'mp_sso',
    })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('45s')
        .sign(getJwtSecretKey());

    return { ticket, targetPath };
}

export async function consumeWebViewSsoTicket(
    ticket: string
): Promise<SsoTicketRecord | null> {
    try {
        const { payload } = await jwtVerify(ticket, getJwtSecretKey(), {
            algorithms: ['HS256'],
        });
        if (payload?.typ !== 'mp_sso' || typeof payload.nonce !== 'string') {
            return null;
        }
        const store = getTicketStore();
        const record = store.get(payload.nonce);
        // Single-use: delete immediately on first lookup
        store.delete(payload.nonce);
        if (!record || record.expiresAt <= Date.now()) {
            return null;
        }
        if (record.user.id !== payload.uid) {
            return null;
        }
        return record;
    } catch {
        return null;
    }
}
