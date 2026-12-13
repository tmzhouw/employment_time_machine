import 'server-only';
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateMpRequest } from './miniprogram-auth';
import {
    isGovOrAdminRole,
    isAdminRole,
    maskPhone,
    canViewRawPhone,
    type SessionPayload,
    type SessionUser,
} from './session-utils';
import { writeAuditLog } from './audit';

export type MpGuardSuccess = {
    ok: true;
    session: SessionPayload;
    user: SessionUser;
};

export type MpGuardFailure = {
    ok: false;
    response: NextResponse;
};

export type MpGuardResult = MpGuardSuccess | MpGuardFailure;

export async function requireMpUser(request: NextRequest): Promise<MpGuardResult> {
    const session = await authenticateMpRequest(request);
    if (!session?.user) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: '登录状态已过期，请重新登录' },
                { status: 401 }
            ),
        };
    }
    return { ok: true, session, user: session.user };
}

export async function requireMpGovUser(request: NextRequest): Promise<MpGuardResult> {
    const auth = await requireMpUser(request);
    if (!auth.ok) return auth;

    if (!isGovOrAdminRole(auth.user.role)) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: '当前账号无权访问政务监测数据' },
                { status: 403 }
            ),
        };
    }
    return auth;
}

export async function requireMpAdminUser(request: NextRequest): Promise<MpGuardResult> {
    const auth = await requireMpUser(request);
    if (!auth.ok) return auth;

    if (!isAdminRole(auth.user.role)) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: '仅市级总管或乡镇专干可执行审核操作' },
                { status: 403 }
            ),
        };
    }
    return auth;
}

/**
 * 辖区越权显式拦截：
 * - 当 user.role === 'TOWN_ADMIN' 且前端显式传入非空、非 '全部' 且不等于 user.town 的 town 参数时，立即返回 403
 * - 不传 town、传 '全部' 或传本镇时返回 null（随后由 resolveEffectiveTown 锁定为 user.town）
 */
export function assertTownScope(
    user: SessionUser,
    requestedTown?: string | null
): NextResponse | null {
    if (user.role !== 'TOWN_ADMIN') {
        return null;
    }
    const cleaned = (requestedTown || '').trim();
    if (!cleaned || cleaned === '全部') {
        return null;
    }
    const userTown = (user.town || '').trim();
    if (!userTown || cleaned !== userTown) {
        return NextResponse.json(
            { error: '无权访问非本辖区政务监测数据' },
            { status: 403 }
        );
    }
    return null;
}

/**
 * 强制辖区隔离：
 * - TOWN_ADMIN 无论前端传入何种 town 参数，始终强制锁定为其所属 user.town
 * - SUPER_ADMIN / GOV_VIEWER 可按传入参数筛选，默认 '全部'
 */
export function resolveEffectiveTown(
    user: SessionUser,
    requestedTown?: string | null
): string {
    if (user.role === 'TOWN_ADMIN') {
        return (user.town || '').trim() || '__UNASSIGNED_TOWN__';
    }
    const cleaned = (requestedTown || '').trim();
    if (!cleaned || cleaned === '全部') return '全部';
    return cleaned;
}

function canonicalizeParams(
    params?: Record<string, string | number | boolean | null | undefined>
): Record<string, string | number | boolean | null> {
    const sorted: Record<string, string | number | boolean | null> = {};
    if (!params) return sorted;
    for (const key of Object.keys(params).sort()) {
        const val = params[key];
        if (val === undefined) continue;
        sorted[key] = val;
    }
    return sorted;
}

/**
 * 构造符合契约的只读接口弱 ETag：W/"<dataVersion>-<scopeHash>"
 * 严格隔离 route / role / effectiveTown / canReview / 规范化参数，杜绝跨角色/跨辖区复用
 */
export function buildWeakEtag(input: {
    dataVersion: string;
    route: string;
    user: SessionUser;
    effectiveTown: string;
    canReview: boolean;
    params?: Record<string, string | number | boolean | null | undefined>;
}): string {
    const scopePayload = JSON.stringify({
        route: input.route,
        role: input.user.role,
        effectiveTown: input.effectiveTown,
        canReview: input.canReview,
        params: canonicalizeParams(input.params),
    });
    const scopeHash = crypto
        .createHash('sha256')
        .update(scopePayload)
        .digest('hex')
        .slice(0, 16);
    const safeVersion = String(input.dataVersion || '0').replace(/"/g, '');
    return `W/"${safeVersion}-${scopeHash}"`;
}

function normalizeEtagToken(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return trimmed.replace(/^W\//i, '').trim();
}

/**
 * 按 RFC 9110 弱比较规则匹配 If-None-Match 请求头（兼容 W/ 前缀、引号及多值列表）
 */
export function isIfNoneMatchHit(request: NextRequest, weakEtag: string): boolean {
    const header = request.headers.get('if-none-match');
    if (!header) return false;
    const target = normalizeEtagToken(weakEtag);
    if (!target) return false;

    for (const part of header.split(',')) {
        const candidate = part.trim();
        if (!candidate) continue;
        if (candidate === '*') return true;
        if (normalizeEtagToken(candidate) === target) {
            return true;
        }
    }
    return false;
}

export function buildEtagHeaders(etag: string): Record<string, string> {
    return {
        ETag: etag,
        'Cache-Control': 'private, no-cache',
        Vary: 'Authorization',
    };
}

export function createNotModifiedResponse(etag: string): NextResponse {
    return new NextResponse(null, {
        status: 304,
        headers: buildEtagHeaders(etag),
    });
}

export function jsonWithEtag(data: unknown, etag: string, status = 200): NextResponse {
    return NextResponse.json(data, {
        status,
        headers: buildEtagHeaders(etag),
    });
}

/**
 * 校验政务用户是否有权访问/审核指定企业：
 * - TOWN_ADMIN 严格校验目标企业所属乡镇必须等于 user.town（若账号未配置 town 则降级校验 manager_id）
 */
export function canAccessCompanyInScope(
    user: SessionUser,
    company: { town?: string | null; manager_id?: string | null }
): boolean {
    if (user.role === 'SUPER_ADMIN' || user.role === 'GOV_VIEWER') {
        return true;
    }
    if (user.role === 'TOWN_ADMIN') {
        const userTown = (user.town || '').trim();
        const companyTown = (company.town || '').trim();
        if (userTown) {
            return companyTown === userTown;
        }
        return Boolean(company.manager_id && company.manager_id === user.id);
    }
    return false;
}

/**
 * 手机号默认脱敏与受控审计查看：
 * - 默认始终返回 maskPhone(phone)
 * - 仅当 revealRequested 为 true、存在有效手机号且 canViewRawPhone 为真（同时满足辖区隔离）时返回明文并写入审计日志
 */
export async function resolveCompanyContactPhone(params: {
    user: SessionUser;
    company: {
        id: string;
        name?: string | null;
        town?: string | null;
        manager_id?: string | null;
        contact_phone?: string | null;
    };
    revealRequested: boolean;
}): Promise<{
    contactPhone: string;
    canRevealPhone: boolean;
    phoneRevealed: boolean;
}> {
    const { user, company, revealRequested } = params;
    const rawPhone = (company.contact_phone || '').trim();
    const inScope = canAccessCompanyInScope(user, company);
    const hasPermission =
        Boolean(rawPhone) &&
        inScope &&
        canViewRawPhone(user, company.town, company.manager_id);

    if (revealRequested && hasPermission) {
        await writeAuditLog({
            adminId: user.id,
            action: 'MP_VIEW_CONTACT_PHONE',
            targetCompanyId: company.id,
            details: {
                companyName: company.name || null,
                town: company.town || null,
                role: user.role,
                channel: 'miniprogram',
            },
        });
        return {
            contactPhone: rawPhone,
            canRevealPhone: true,
            phoneRevealed: true,
        };
    }

    return {
        contactPhone: maskPhone(rawPhone),
        canRevealPhone: hasPermission,
        phoneRevealed: false,
    };
}

/**
 * 统一获取 Asia/Shanghai 时区下的当月与上月期次标识
 */
export function getShanghaiMonthContext(): {
    prefix: string;
    reportMonth: string;
    prevReportMonth: string;
    monthLabel: string;
} {
    const shParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date());
    const yStr = shParts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const mStr =
        shParts.find((p) => p.type === 'month')?.value ||
        String(new Date().getMonth() + 1).padStart(2, '0');

    const yNum = parseInt(yStr, 10);
    const mNum = parseInt(mStr, 10);
    const prevYear = mNum === 1 ? yNum - 1 : yNum;
    const prevMonth = mNum === 1 ? 12 : mNum - 1;

    return {
        prefix: `${yStr}-${mStr}`,
        reportMonth: `${yStr}-${mStr}-01`,
        prevReportMonth: `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`,
        monthLabel: `${yStr}年${mStr}月`,
    };
}

export function formatMonthLabel(dateStr?: string | null): string {
    if (!dateStr) return '—';
    const clean = String(dateStr).slice(0, 10);
    if (!/^\d{4}-\d{2}/.test(clean)) return clean;
    return `${clean.slice(0, 4)}年${clean.slice(5, 7)}月`;
}

export function parseShortageDetail(raw: unknown): {
    general: number;
    tech: number;
    mgmt: number;
    salaryMgmt: number;
} {
    let obj: Record<string, any> = {};
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') obj = parsed;
        } catch {
            obj = {};
        }
    } else if (raw && typeof raw === 'object') {
        obj = raw as Record<string, any>;
    }

    return {
        general: Number(obj.general) || 0,
        tech: Number(obj.tech) || 0,
        mgmt: Number(obj.management ?? obj.mgmt ?? obj.sales) || 0,
        salaryMgmt: Number(obj.salary_mgmt) || 0,
    };
}
