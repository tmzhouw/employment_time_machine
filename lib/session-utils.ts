import { SignJWT, jwtVerify } from 'jose';

export type UserRole = 'SUPER_ADMIN' | 'GOV_VIEWER' | 'TOWN_ADMIN' | 'ENTERPRISE';

export interface SessionUser {
    id: string;
    username: string;
    role: UserRole;
    companyId?: string | null;
    company_id?: string | null;
    town?: string | null;
    mustChangePassword?: boolean;
    must_change_password?: boolean;
}

export interface SessionPayload {
    user: SessionUser;
    expires: string;
    sid?: string;
    [key: string]: any;
}

export const ROLE_LABELS: Record<UserRole, string> = {
    SUPER_ADMIN: '市级总管',
    GOV_VIEWER: '决策查阅',
    TOWN_ADMIN: '乡镇专干',
    ENTERPRISE: '企业联络员',
};

export function getJwtSecretKey(): Uint8Array {
    const secret = process.env.SESSION_SECRET;
    if (!secret) {
        if (
            process.env.NODE_ENV === 'production' &&
            process.env.NEXT_PHASE !== 'phase-production-build'
        ) {
            throw new Error(
                '[AUTH] 生产环境未配置 SESSION_SECRET 环境变量，已禁止使用默认密钥。请在环境变量中配置强随机密钥。'
            );
        }
        return new TextEncoder().encode('dev-only-insecure-session-secret-change-in-prod');
    }
    return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: any, durationSeconds = 12 * 60 * 60): Promise<string> {
    return await new SignJWT(payload)
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime(`${durationSeconds}s`)
        .sign(getJwtSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
    try {
        const { payload } = await jwtVerify(token, getJwtSecretKey(), {
            algorithms: ['HS256'],
        });
        const parsed = payload as unknown as SessionPayload;
        if (!parsed?.user?.id || !parsed?.user?.role) {
            return null;
        }
        if (parsed.expires && new Date(parsed.expires) < new Date()) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function isGovOrAdminRole(role?: string | null): boolean {
    return role === 'SUPER_ADMIN' || role === 'GOV_VIEWER' || role === 'TOWN_ADMIN';
}

export function isAdminRole(role?: string | null): boolean {
    return role === 'SUPER_ADMIN' || role === 'TOWN_ADMIN';
}

export function getDefaultHomeForRole(role?: string | null): string {
    return role === 'ENTERPRISE' ? '/portal' : '/';
}

export function maskPhone(phone?: string | null): string {
    const trimmed = (phone || '').trim();
    if (!trimmed) return '未登记';
    if (trimmed.length >= 7) {
        return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
    }
    if (trimmed.length >= 3) {
        return `${trimmed.slice(0, 1)}****${trimmed.slice(-1)}`;
    }
    return '****';
}

export function canViewRawPhone(
    user?: SessionUser | null,
    companyTown?: string | null,
    companyManagerId?: string | null
): boolean {
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    if (user.role === 'TOWN_ADMIN') {
        if (companyManagerId && companyManagerId === user.id) return true;
        if (user.town && companyTown && user.town === companyTown) return true;
        return false;
    }
    return false;
}

const BLOCKED_PROBE_PREFIXES = [
    '/.env',
    '/.git',
    '/.svn',
    '/wp-admin',
    '/wp-login',
    '/phpmyadmin',
    '/pma',
    '/actuator',
    '/vendor/phpunit',
    '/cgi-bin',
];

const BLOCKED_SCRAPER_UA_REGEX =
    /\b(scrapy|python-requests|python-urllib|aiohttp|httpx|pycurl|libwww-perl|sqlmap|nikto|nmap|masscan|zgrab|nuclei|dirbuster|gobuster|acunetix|nessus|MJ12bot|AhrefsBot|SemrushBot|DotBot|BLEXBot|PetalBot|Bytespider)\b/i;

export function isBlockedProbePath(pathname: string): boolean {
    const lower = pathname.toLowerCase();
    return BLOCKED_PROBE_PREFIXES.some((p) => lower === p || lower.startsWith(p));
}

export function isBlockedScraperUserAgent(userAgent?: string | null): boolean {
    if (!userAgent) return false;
    return BLOCKED_SCRAPER_UA_REGEX.test(userAgent);
}
