import { NextRequest, NextResponse } from 'next/server';
import {
    verifySessionToken,
    getDefaultHomeForRole,
    isAdminRole,
} from '@/lib/session-utils';

const PUBLIC_PATHS = ['/login', '/api/health', '/api/auth/session', '/api/logout'];

function isPublicPath(pathname: string): boolean {
    return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    // 放行静态资源与 Next 内部路径
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/favicon.ico') ||
        /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$/i.test(pathname)
    ) {
        return NextResponse.next();
    }

    const token = request.cookies.get('session')?.value;
    const session = token ? await verifySessionToken(token) : null;

    // 已登录用户访问 /login，按角色跳回默认首页
    if (pathname === '/login') {
        if (session?.user) {
            const redirectTarget = request.nextUrl.searchParams.get('redirect');
            if (redirectTarget && redirectTarget.startsWith('/') && !redirectTarget.startsWith('//')) {
                // 企业账号严禁从 redirect 越权跳出 /portal
                if (session.user.role === 'ENTERPRISE' && !redirectTarget.startsWith('/portal')) {
                    return NextResponse.redirect(new URL('/portal', request.url));
                }
                if (session.user.role === 'GOV_VIEWER' && (redirectTarget.startsWith('/admin') || redirectTarget === '/portal')) {
                    return NextResponse.redirect(new URL('/', request.url));
                }
                return NextResponse.redirect(new URL(redirectTarget, request.url));
            }
            return NextResponse.redirect(new URL(getDefaultHomeForRole(session.user.role), request.url));
        }
        return NextResponse.next();
    }

    if (isPublicPath(pathname)) {
        return NextResponse.next();
    }

    // 未登录统一拦截
    if (!session?.user) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json(
                { error: '未登录或会话已失效，请先登录' },
                { status: 401 }
            );
        }
        const loginUrl = new URL('/login', request.url);
        const fullTarget = `${pathname}${search || ''}`;
        if (fullTarget && fullTarget !== '/') {
            loginUrl.searchParams.set('redirect', fullTarget);
        } else if (pathname === '/') {
            loginUrl.searchParams.set('redirect', '/');
        }
        return NextResponse.redirect(loginUrl);
    }

    const role = session.user.role;

    // 1. 企业联络员（ENTERPRISE）：严格锁定在 /portal/*
    if (role === 'ENTERPRISE') {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json(
                { error: '权限不足：企业账号无权调用市级分析或后台接口' },
                { status: 403 }
            );
        }
        if (pathname !== '/portal' && !pathname.startsWith('/portal/')) {
            return NextResponse.redirect(new URL('/portal', request.url));
        }
        return NextResponse.next();
    }

    // 2. 决策查阅（GOV_VIEWER）：只读大盘/分析/报告及自身改密，禁止访问 /admin/* 与 /portal
    if (role === 'GOV_VIEWER') {
        if (pathname.startsWith('/admin') || (pathname.startsWith('/portal') && pathname !== '/portal/profile')) {
            return NextResponse.redirect(new URL('/', request.url));
        }
        return NextResponse.next();
    }

    // 3. 管理员（SUPER_ADMIN / TOWN_ADMIN）：允许大盘/分析/报告/后台与自身改密
    if (isAdminRole(role)) {
        if (pathname === '/portal') {
            return NextResponse.redirect(new URL('/admin', request.url));
        }
        return NextResponse.next();
    }

    return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
