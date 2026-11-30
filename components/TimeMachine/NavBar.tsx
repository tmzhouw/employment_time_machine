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
} from 'lucide-react';
import clsx from 'clsx';
import React from 'react';

interface NavSessionUser {
    id: string;
    username: string;
    role: string;
    roleLabel: string;
}

export function NavBar() {
    const pathname = usePathname();
    const [isMenuOpen, setIsMenuOpen] = React.useState(false);
    const [sessionUser, setSessionUser] = React.useState<NavSessionUser | null>(null);
    const [loggingOut, setLoggingOut] = React.useState(false);

    React.useEffect(() => {
        let active = true;
        fetch('/api/auth/session', { cache: 'no-store' })
            .then((res) => res.json())
            .then((data) => {
                if (active && data?.authenticated && data.user) {
                    setSessionUser(data.user);
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [pathname]);

    const handleLogout = async () => {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            await fetch('/api/logout', { method: 'POST' });
        } finally {
            window.location.href = '/login';
        }
    };

    const isActive = (path: string) => {
        if (path === '/' && pathname === '/') return true;
        if (path !== '/' && pathname?.startsWith(path)) return true;
        return false;
    };

    const canAccessAdmin =
        sessionUser?.role === 'SUPER_ADMIN' || sessionUser?.role === 'TOWN_ADMIN';

    return (
        <nav className="bg-blue-900 text-white shadow-lg sticky top-0 z-50 border-b-4 border-amber-500">
            <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-[68px] py-3 flex items-center justify-between gap-3">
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
                            <div className="text-base md:text-xl font-bold tracking-tight text-white leading-snug truncate">
                                天门市企业用工时序监测平台
                            </div>
                        </div>
                    </Link>
                </div>

                {/* Desktop Navigation */}
                <div className="hidden md:flex items-center gap-2.5 shrink-0">
                    <Link
                        href="/"
                        className={clsx(
                            'flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full transition-all border',
                            isActive('/')
                                ? 'bg-white/20 border-white/40 text-white font-bold'
                                : 'bg-transparent border-transparent text-blue-100 hover:bg-white/10 hover:text-white'
                        )}
                    >
                        <Home size={16} />
                        <span>总体概况</span>
                    </Link>

                    <Link
                        href="/analysis"
                        className={clsx(
                            'flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full transition-all border',
                            isActive('/analysis')
                                ? 'bg-white/20 border-white/40 text-white font-bold'
                                : 'bg-transparent border-transparent text-blue-100 hover:bg-white/10 hover:text-white'
                        )}
                    >
                        <BarChart2 size={16} />
                        <span>全景分析</span>
                    </Link>

                    <Link
                        href="/report"
                        className={clsx(
                            'flex items-center gap-1.5 text-sm font-bold border px-3.5 py-2 rounded-full transition-all shadow-sm',
                            isActive('/report')
                                ? 'bg-amber-400 border-amber-300 text-blue-950'
                                : 'bg-amber-500 hover:bg-amber-400 text-blue-950 border-amber-400'
                        )}
                    >
                        <FileText size={16} />
                        <span>生成分析报告</span>
                    </Link>

                    {canAccessAdmin && (
                        <Link
                            href="/admin"
                            className="flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white font-medium transition-all"
                        >
                            <ShieldCheck size={16} className="text-amber-300" />
                            <span>进入后台</span>
                        </Link>
                    )}

                    <div className="h-5 w-px bg-white/20 mx-0.5" />

                    {sessionUser ? (
                        <div className="flex items-center gap-2">
                            <Link
                                href="/portal/profile"
                                title="点击修改登录密码"
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-950/60 border border-blue-700/80 text-xs text-blue-100 hover:text-white transition-colors"
                            >
                                <UserCircle2 size={15} className="text-amber-400 shrink-0" />
                                <span className="font-semibold text-white">{sessionUser.username}</span>
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold">
                                    {sessionUser.roleLabel}
                                </span>
                            </Link>
                            <button
                                type="button"
                                onClick={handleLogout}
                                disabled={loggingOut}
                                className="flex items-center gap-1 text-xs px-3 py-2 rounded-full bg-white/10 hover:bg-rose-500/80 text-blue-100 hover:text-white transition-all cursor-pointer disabled:opacity-60"
                            >
                                <LogOut size={14} />
                                <span>退出登录</span>
                            </button>
                        </div>
                    ) : (
                        <Link
                            href="/login"
                            className="flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full text-blue-100 hover:bg-white/10 hover:text-white transition-all"
                        >
                            <ShieldCheck size={16} />
                            <span>登录系统</span>
                        </Link>
                    )}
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

            {/* Mobile Menu Dropdown */}
            {isMenuOpen && (
                <div className="md:hidden bg-blue-950 border-t border-blue-800 absolute w-full left-0 shadow-xl">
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

                        <Link
                            href="/"
                            onClick={() => setIsMenuOpen(false)}
                            className={clsx(
                                'flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
                                isActive('/') ? 'bg-white/15 text-white font-bold' : 'text-blue-100 hover:bg-white/5'
                            )}
                        >
                            <Home size={18} />
                            <span>总体概况</span>
                        </Link>
                        <Link
                            href="/analysis"
                            onClick={() => setIsMenuOpen(false)}
                            className={clsx(
                                'flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
                                isActive('/analysis') ? 'bg-white/15 text-white font-bold' : 'text-blue-100 hover:bg-white/5'
                            )}
                        >
                            <BarChart2 size={18} />
                            <span>全景分析</span>
                        </Link>
                        <Link
                            href="/report"
                            onClick={() => setIsMenuOpen(false)}
                            className="flex items-center justify-center gap-2 px-4 py-3 rounded-full text-sm bg-amber-500 text-blue-950 font-bold"
                        >
                            <FileText size={18} />
                            <span>生成分析报告</span>
                        </Link>

                        {canAccessAdmin && (
                            <Link
                                href="/admin"
                                onClick={() => setIsMenuOpen(false)}
                                className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm bg-white/10 text-white font-medium"
                            >
                                <ShieldCheck size={18} className="text-amber-300" />
                                <span>进入后台</span>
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
            )}
        </nav>
    );
}
