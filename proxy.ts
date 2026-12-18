import { NextRequest, NextResponse } from 'next/server';
import {
    verifySessionToken,
    getDefaultHomeForRole,
    isAdminRole,
    isBlockedProbePath,
    isBlockedScraperUserAgent,
} from '@/lib/session-utils';
import { isUserSessionValid } from '@/lib/security-guard';

const PUBLIC_PATHS = ['/login', '/survey', '/api/survey', '/graduate-call', '/api/graduate', '/robots.txt', '/api/health', '/api/auth/session', '/api/logout', '/api/mp'];

function isWeChatDomainVerifyFile(pathname: string): boolean {
    return /^\/MP_verify_[A-Za-z0-9_-]+\.txt$/i.test(pathname);
}

function isPublicPath(pathname: string): boolean {
    return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function withNoIndexHeaders(res: NextResponse): NextResponse {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return res;
}

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    // 1. 秒拒漏洞扫描与敏感文件探测路径
    if (isBlockedProbePath(pathname)) {
        return withNoIndexHeaders(new NextResponse('Not Found', { status: 404 }));
    }

    // 2. 拦截常见自动化爬虫与漏洞扫描器 User-Agent（不影响电脑/手机/微信正常浏览器与健康探针）
    const ua = request.headers.get('user-agent');
    if (pathname !== '/api/health' && isBlockedScraperUserAgent(ua)) {
        return withNoIndexHeaders(
            new NextResponse('Forbidden', { status: 403 })
        );
    }

    // 放行静态资源、微信业务域名校验文件与 Next 内部路径
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/favicon.ico') ||
        isWeChatDomainVerifyFile(pathname) ||
        /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$/i.test(pathname)
    ) {
        return NextResponse.next();
    }

    const token = request.cookies.get('session')?.value;
    let session = token ? await verifySessionToken(token) : null;

    // 校验 2 台并发设备槽位与反爬冷却状态
    if (session?.user) {
        const stillValid = await isUserSessionValid(
            session.user.id,
            session.user.role,
            session.sid
        );
        if (!stillValid) {
            session = null;
        }
    }

    // 已登录用户访问 /login，按角色跳回默认首页
    if (pathname === '/login') {
        if (session?.user) {
            const redirectTarget = request.nextUrl.searchParams.get('redirect');
            if (redirectTarget && redirectTarget.startsWith('/') && !redirectTarget.startsWith('//')) {
                if (session.user.role === 'ENTERPRISE' && !redirectTarget.startsWith('/portal')) {
                    return withNoIndexHeaders(NextResponse.redirect(new URL('/portal', request.url)));
                }
                if (
                    session.user.role === 'GOV_VIEWER' &&
                    (redirectTarget.startsWith('/admin') || redirectTarget === '/portal')
                ) {
                    return withNoIndexHeaders(NextResponse.redirect(new URL('/', request.url)));
                }
                return withNoIndexHeaders(NextResponse.redirect(new URL(redirectTarget, request.url)));
            }
            return withNoIndexHeaders(
                NextResponse.redirect(new URL(getDefaultHomeForRole(session.user.role), request.url))
            );
        }
        return withNoIndexHeaders(NextResponse.next());
    }

    if (isPublicPath(pathname)) {
        return withNoIndexHeaders(NextResponse.next());
    }

    // 未登录或被第 3 台设备顶下线 / 触发冷却：统一拦截并清除失效 Cookie
    if (!session?.user) {
        if (pathname.startsWith('/api/')) {
            const resp = NextResponse.json(
                { error: '未登录或当前会话已在其他设备下线，请重新登录' },
                { status: 401 }
            );
            if (token) resp.cookies.delete('session');
            return withNoIndexHeaders(resp);
        }
        const loginUrl = new URL('/login', request.url);
        const fullTarget = `${pathname}${search || ''}`;
        if (fullTarget && fullTarget !== '/') {
            loginUrl.searchParams.set('redirect', fullTarget);
        } else if (pathname === '/') {
            loginUrl.searchParams.set('redirect', '/');
        }
        const resp = NextResponse.redirect(loginUrl);
        if (token) resp.cookies.delete('session');
        return withNoIndexHeaders(resp);
    }

    const role = session.user.role;

    // 1. 企业联络员（ENTERPRISE）：严格锁定在 /portal/*
    if (role === 'ENTERPRISE') {
        if (pathname.startsWith('/api/')) {
            return withNoIndexHeaders(
                NextResponse.json(
                    { error: '权限不足：企业账号无权调用市级分析或后台接口' },
                    { status: 403 }
                )
            );
        }
        if (pathname !== '/portal' && !pathname.startsWith('/portal/')) {
            return withNoIndexHeaders(NextResponse.redirect(new URL('/portal', request.url)));
        }
        return withNoIndexHeaders(NextResponse.next());
    }

    // 2. 决策查阅（GOV_VIEWER）：只读大盘/分析/报告及自身改密，禁止访问 /admin/* 与 /portal
    if (role === 'GOV_VIEWER') {
        if (pathname.startsWith('/admin') || (pathname.startsWith('/portal') && pathname !== '/portal/profile')) {
            return withNoIndexHeaders(NextResponse.redirect(new URL('/', request.url)));
        }
        return withNoIndexHeaders(NextResponse.next());
    }

    // 3. 管理员（SUPER_ADMIN / TOWN_ADMIN）：允许大盘/分析/报告/后台与自身改密
    if (isAdminRole(role)) {
        if (pathname === '/portal') {
            return withNoIndexHeaders(NextResponse.redirect(new URL('/admin', request.url)));
        }
        return withNoIndexHeaders(NextResponse.next());
    }

    return withNoIndexHeaders(NextResponse.redirect(new URL('/login', request.url)));
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
