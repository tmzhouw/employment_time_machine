import { getDefaultHomeForRole, type UserRole } from './session-utils';

/**
 * 站内真实存在的合法业务页面路由白名单（不含 /login、/api/* 与已下线路由如 /report/dean）。
 * 核对来源：app/**\/page.tsx
 */
export const ALLOWED_REDIRECT_PATHS: ReadonlySet<string> = new Set([
    '/',
    '/analysis',
    '/analysis/comparison',
    '/analysis/enterprise',
    '/analysis/geography',
    '/analysis/industry',
    '/analysis/talent',
    '/analysis/trends',
    '/report',
    '/portal',
    '/portal/profile',
    '/admin',
    '/admin/accounts',
    '/admin/enterprises',
    '/admin/graduates',
    '/admin/survey',
    '/admin/system',
    '/survey',
    '/survey/view',
    '/graduate-call',
    '/graduate-call/view',
]);

const INTERNAL_BASE_ORIGIN = 'http://localhost';

function parseSafeRedirect(raw: string | null | undefined): {
    pathname: string;
    fullTarget: string;
} | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // 仅允许单斜杠开头的站内相对路径，拦截外链、协议相对地址、反斜杠与控制字符
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /[\\\r\n\t\0]/.test(trimmed)) {
        return null;
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed, INTERNAL_BASE_ORIGIN);
    } catch {
        return null;
    }

    if (parsed.origin !== INTERNAL_BASE_ORIGIN) {
        return null;
    }

    const normalizedPath =
        parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
            ? parsed.pathname.slice(0, -1)
            : parsed.pathname;

    if (!ALLOWED_REDIRECT_PATHS.has(normalizedPath)) {
        return null;
    }

    return {
        pathname: normalizedPath,
        fullTarget: `${normalizedPath}${parsed.search}${parsed.hash}`,
    };
}

/**
 * 校验并清洗登录后的回跳目标地址：
 * - 命中真实存在的合法站内页面路由时，保留其合法 query/hash 参数并返回；
 * - 指向不存在路径（如 /l、/abc）、已下线路径（如 /report/dean）、/login 或外部链接时返回 null。
 */
export function sanitizeRedirectTarget(raw: string | null | undefined): string | null {
    return parseSafeRedirect(raw)?.fullTarget ?? null;
}

/**
 * 结合当前登录角色的原有权限边界，解析最终回跳路径；不合法或越权时回退到角色默认首页。
 */
export function resolvePostLoginRedirect(
    raw: string | null | undefined,
    role?: UserRole | string | null
): string {
    const fallback = getDefaultHomeForRole(role);
    const parsed = parseSafeRedirect(raw);
    if (!parsed) {
        return fallback;
    }

    const { pathname, fullTarget } = parsed;

    if (role === 'ENTERPRISE') {
        if (pathname === '/portal' || pathname.startsWith('/portal/')) {
            return fullTarget;
        }
        return '/portal';
    }

    if (role === 'GOV_VIEWER') {
        if (pathname !== '/portal' && pathname !== '/admin' && !pathname.startsWith('/admin/')) {
            return fullTarget;
        }
        return fallback;
    }

    if (role === 'SUPER_ADMIN' || role === 'TOWN_ADMIN') {
        if (pathname !== '/portal') {
            return fullTarget;
        }
        return '/';
    }

    return fallback;
}
