'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    FileText,
    BarChart2,
    Home,
    Menu,
    X,
    ShieldCheck,
    LogOut,
    UserCircle2,
    ChevronDown,
    KeyRound,
} from 'lucide-react';
import clsx from 'clsx';
import React from 'react';

interface NavSessionUser {
    id: string;
    username: string;
    role: string;
    roleLabel: string;
}

const NAV_TABS = [
    { href: '/', matchPrefix: '/', label: '总体概况', icon: Home, exact: true },
    { href: '/analysis/enterprise', matchPrefix: '/analysis', label: '全景分析', icon: BarChart2, exact: false },
    { href: '/report', matchPrefix: '/report', label: '分析报告', icon: FileText, exact: false },
];

// 客户端会话内存缓存：避免每次切换导航栏都重复请求 /api/auth/session
let _cachedNavSession: NavSessionUser | null | undefined = undefined;
let _inflightSessionPromise: Promise<NavSessionUser | null> | null = null;

export function fetchNavSessionOnce(): Promise<NavSessionUser | null> {
    if (_cachedNavSession !== undefined) {
        return Promise.resolve(_cachedNavSession);
    }
    if (!_inflightSessionPromise) {
        const req: Promise<NavSessionUser | null> = fetch('/api/auth/session', { cache: 'no-store' })
            .then((res) => res.json())
            .then((data): NavSessionUser | null => {
                const user: NavSessionUser | null = data?.authenticated && data.user ? data.user : null;
                _cachedNavSession = user;
                return user;
            })
            .catch(() => null)
            .finally(() => {
                _inflightSessionPromise = null;
            });
        _inflightSessionPromise = req;
        return req;
    }
    return _inflightSessionPromise;
}

export function NavBar() {
    const pathname = usePathname();
    const [isMenuOpen, setIsMenuOpen] = React.useState(false);
    const [isUserMenuOpen, setIsUserMenuOpen] = React.useState(false);
    const [sessionUser, setSessionUser] = React.useState<NavSessionUser | null>(
        _cachedNavSession ?? null
    );
    const [loggingOut, setLoggingOut] = React.useState(false);
    const userMenuRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        setIsUserMenuOpen(false);
        setIsMenuOpen(false);
    }, [pathname]);

    React.useEffect(() => {
        let active = true;
        fetchNavSessionOnce().then((user) => {
            if (active && user) {
                setSessionUser(user);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    React.useEffect(() => {
        if (!isUserMenuOpen) return;
        const handleMouseDown = (e: MouseEvent) => {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setIsUserMenuOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsUserMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isUserMenuOpen]);

    const handleLogout = async () => {
        if (loggingOut) return;
        setLoggingOut(true);
        _cachedNavSession = undefined;
        try {
            await fetch('/api/logout', { method: 'POST' });
        } finally {
            window.location.href = '/login';
        }
    };

    const isActive = (path: string, exact = false) => {
        if (exact) return pathname === path;
        return Boolean(pathname?.startsWith(path));
    };

    const canAccessAdmin =
        sessionUser?.role === 'SUPER_ADMIN' || sessionUser?.role === 'TOWN_ADMIN';
    const isAdminActive = isActive('/admin', false);
    const showAdminLink = canAccessAdmin || isAdminActive;

    return (
        <nav className="bg-blue-900 text-white shadow-lg sticky top-0 z-50 border-b-4 border-amber-500 print:hidden no-print">
            <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-[68px] py-2.5 flex items-center justify-between gap-3">
                {/* 左侧：局徽 + 平台完整名称 */}
                <div className="flex items-center gap-3 min-w-0">
                    <Link
                        href="/"
                        className="flex items-center gap-2.5 md:gap-3 hover:opacity-95 transition-opacity min-w-0"
                    >
                        <div className="w-9 h-9 md:w-10 md:h-10 bg-white rounded-lg p-1.5 flex items-center justify-center shadow-sm ring-1 ring-white/25 flex-shrink-0">
                            <img
                                src="/logo-employment.png"
                                alt="天门市劳动就业管理局标志"
                                className="w-full h-full object-contain"
                            />
                        </div>
                        <div className="min-w-0">
                            <div className="text-base md:text-lg lg:text-xl font-bold tracking-tight text-white leading-snug truncate">
                                天门市企业用工时序监测平台
                            </div>
                        </div>
                    </Link>
                </div>

                {/* 桌面端：当前页磨砂胶囊导航 + 右侧低调辅助区 & 账号下拉菜单 */}
                <div className="hidden md:flex items-center gap-3 lg:gap-5 shrink-0">
                    <div className="flex items-center gap-1.5 lg:gap-2">
                        {NAV_TABS.map((tab) => {
                            const Icon = tab.icon;
                            const active = isActive(tab.matchPrefix, tab.exact);
                            return (
                                <Link
                                    key={tab.href}
                                    href={tab.href}
                                    className={clsx(
                                        'flex items-center gap-1.5 text-sm px-3.5 lg:px-4 py-1.5 lg:py-2 rounded-full transition-all border whitespace-nowrap',
                                        active
                                            ? 'bg-white/20 border-white/40 text-white font-bold shadow-xs'
                                            : 'bg-transparent border-transparent text-blue-100/90 hover:bg-white/10 hover:text-white font-medium'
                                    )}
                                >
                                    <Icon
                                        size={16}
                                        className={clsx(active ? 'text-white' : 'text-blue-200/85')}
                                    />
                                    <span>{tab.label}</span>
                                </Link>
                            );
                        })}
                    </div>

                    <div className="h-4 w-px bg-white/20 shrink-0" />

                    <div className="flex items-center gap-2 shrink-0">
                        {showAdminLink && (
                            <Link
                                href="/admin"
                                aria-current={isAdminActive ? 'page' : undefined}
                                className={clsx(
                                    'flex items-center gap-1.5 text-xs lg:text-sm px-3 py-1.5 rounded-full border transition-all whitespace-nowrap',
                                    isAdminActive
                                        ? 'bg-white/20 border-white/40 text-white font-bold shadow-xs'
                                        : 'bg-transparent border-transparent text-blue-100/90 hover:text-white hover:bg-white/10 font-medium'
                                )}
                            >
                                <ShieldCheck
                                    size={15}
                                    className={clsx(
                                        'shrink-0',
                                        isAdminActive ? 'text-amber-300' : 'text-blue-200'
                                    )}
                                />
                                <span>管理后台</span>
                            </Link>
                        )}

                        {sessionUser ? (
                            <div className="relative" ref={userMenuRef}>
                                <button
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isUserMenuOpen}
                                    onClick={() => setIsUserMenuOpen((prev) => !prev)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/[0.14] text-xs lg:text-sm font-medium text-blue-50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                >
                                    <UserCircle2 size={16} className="text-blue-200 shrink-0" />
                                    <span>{sessionUser.roleLabel}</span>
                                    <ChevronDown
                                        size={14}
                                        className={clsx(
                                            'text-blue-200/90 transition-transform duration-150',
                                            isUserMenuOpen && 'rotate-180'
                                        )}
                                    />
                                </button>

                                {isUserMenuOpen && (
                                    <div
                                        role="menu"
                                        className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-100 py-1.5 z-50 text-slate-700"
                                    >
                                        <div className="px-3.5 py-2.5 border-b border-slate-100">
                                            <div className="text-[11px] text-slate-400">当前登录账号</div>
                                            <div className="mt-1 flex items-center justify-between gap-2">
                                                <span className="font-mono text-sm font-bold text-slate-900 truncate">
                                                    {sessionUser.username}
                                                </span>
                                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold shrink-0">
                                                    {sessionUser.roleLabel}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="py-1">
                                            <Link
                                                href="/portal/profile"
                                                role="menuitem"
                                                onClick={() => setIsUserMenuOpen(false)}
                                                className="flex items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 transition-colors"
                                            >
                                                <KeyRound size={15} className="text-blue-600 shrink-0" />
                                                <span>修改登录密码</span>
                                            </Link>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={handleLogout}
                                                disabled={loggingOut}
                                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-60"
                                            >
                                                <LogOut size={15} className="shrink-0" />
                                                <span>{loggingOut ? '正在退出…' : '退出登录'}</span>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <Link
                                href="/login"
                                className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg text-blue-100 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
                            >
                                <ShieldCheck size={16} />
                                <span>登录系统</span>
                            </Link>
                        )}
                    </div>
                </div>

                {/* Mobile Menu Button */}
                <button
                    aria-label="展开导航菜单"
                    className="md:hidden p-2 text-blue-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors shrink-0"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                    {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
                </button>
            </div>

            {/* Mobile Menu Dropdown + Tap-Outside Backdrop */}
            {isMenuOpen && (
                <>
                    <div
                        className="md:hidden fixed inset-0 top-[72px] bg-slate-950/40 backdrop-blur-[1px] z-40"
                        onClick={() => setIsMenuOpen(false)}
                        aria-hidden="true"
                    />
                    <div className="md:hidden bg-blue-950 border-t border-blue-800 absolute w-full left-0 shadow-2xl z-50">
                        <div className="p-4 space-y-2">
                            {sessionUser && (
                                <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-blue-900/70 border border-blue-800 text-xs text-blue-100 mb-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <UserCircle2 size={16} className="text-amber-400 shrink-0" />
                                        <span className="font-semibold text-white truncate">{sessionUser.username}</span>
                                    </div>
                                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold shrink-0">
                                        {sessionUser.roleLabel}
                                    </span>
                                </div>
                            )}

                            {NAV_TABS.map((tab) => {
                                const Icon = tab.icon;
                                const active = isActive(tab.matchPrefix, tab.exact);
                                return (
                                    <Link
                                        key={tab.href}
                                        href={tab.href}
                                        onClick={() => setIsMenuOpen(false)}
                                        className={clsx(
                                            'flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
                                            active
                                                ? 'bg-white/15 text-white font-bold border-l-4 border-amber-400'
                                                : 'text-blue-100 hover:bg-white/5'
                                        )}
                                    >
                                        <Icon size={18} className={active ? 'text-amber-300' : undefined} />
                                        <span>{tab.label}</span>
                                    </Link>
                                );
                            })}

                            {showAdminLink && (
                                <Link
                                    href="/admin"
                                    aria-current={isAdminActive ? 'page' : undefined}
                                    onClick={() => setIsMenuOpen(false)}
                                    className={clsx(
                                        'flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
                                        isAdminActive
                                            ? 'bg-white/15 text-white font-bold border-l-4 border-amber-400'
                                            : 'text-blue-100 hover:bg-white/5 font-medium'
                                    )}
                                >
                                    <ShieldCheck
                                        size={18}
                                        className={isAdminActive ? 'text-amber-300' : 'text-blue-200/85'}
                                    />
                                    <span>管理后台</span>
                                </Link>
                            )}

                            {sessionUser && (
                                <div className="pt-2 mt-2 border-t border-blue-800/60 flex items-center gap-2">
                                    <Link
                                        href="/portal/profile"
                                        onClick={() => setIsMenuOpen(false)}
                                        className="flex-1 text-center px-3 py-2.5 rounded-lg text-xs text-blue-100 bg-white/5 hover:bg-white/10"
                                    >
                                        修改密码
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                                    >
                                        <LogOut size={14} />
                                        <span>退出登录</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}
        </nav>
    );
}
