'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, Users, Building2, ShieldCheck, Menu, X, LogOut, ExternalLink } from 'lucide-react';

const navItems = [
    { href: '/admin', label: '填报管理', icon: ClipboardList, exact: true, superOnly: false },
    { href: '/admin/enterprises', label: '企业管理', icon: Building2, superOnly: false },
    { href: '/admin/accounts', label: '账号管理', icon: Users, superOnly: true },
    { href: '/admin/system', label: '系统管理', icon: ShieldCheck, superOnly: true },
];

export default function MobileSidebar({ username, role }: { username: string; role: string }) {
    const [open, setOpen] = useState(false);
    const pathname = usePathname();
    const visibleItems = navItems.filter((item) => !item.superOnly || role === 'SUPER_ADMIN');

    return (
        <>
            <div className="md:hidden flex items-center justify-between px-4 py-3 bg-blue-900 text-white border-b-4 border-amber-500 sticky top-0 z-50">
                <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-md bg-white p-1 flex items-center justify-center shadow-xs shrink-0">
                        <img
                            src="/logo-employment.png"
                            alt="天门市劳动就业管理局标志"
                            className="w-full h-full object-contain"
                        />
                    </div>
                    <span className="font-bold text-sm">政府管理后台</span>
                </div>
                <button
                    aria-label="展开管理菜单"
                    onClick={() => setOpen(!open)}
                    className="p-2 rounded-lg hover:bg-white/10 transition-colors"
                >
                    {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
            </div>

            {open && (
                <div className="md:hidden fixed inset-0 z-40 flex" onClick={() => setOpen(false)}>
                    <div className="fixed inset-0 bg-slate-950/50" />
                    <div
                        className="relative w-64 bg-blue-900 text-blue-100 flex flex-col h-full shadow-2xl animate-in"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="p-5 border-b border-blue-800 bg-blue-950/30">
                            <h1 className="text-base font-bold text-white flex items-center gap-2.5">
                                <span className="w-7 h-7 rounded-md bg-white p-1 inline-flex items-center justify-center shadow-xs shrink-0">
                                    <img
                                        src="/logo-employment.png"
                                        alt="天门市劳动就业管理局标志"
                                        className="w-full h-full object-contain"
                                    />
                                </span>
                                政府管理后台
                            </h1>
                            <p className="mt-1 text-xs text-blue-200">运行监测调度端</p>
                        </div>

                        <nav className="p-3 flex-1">
                            <ul className="space-y-1.5">
                                {visibleItems.map(item => {
                                    const isActive = item.exact
                                        ? pathname === item.href
                                        : pathname.startsWith(item.href);
                                    const Icon = item.icon;

                                    return (
                                        <li key={item.href}>
                                            <Link
                                                href={item.href}
                                                onClick={() => setOpen(false)}
                                                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-colors relative ${
                                                    isActive
                                                        ? 'bg-blue-800/85 text-white border border-blue-700/60'
                                                        : 'text-blue-100/80 hover:bg-blue-800/40 hover:text-white'
                                                }`}
                                            >
                                                {isActive && (
                                                    <span className="absolute left-0 top-2 bottom-2 w-1 bg-amber-500 rounded-r" />
                                                )}
                                                <Icon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-blue-300/80'}`} />
                                                {item.label}
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </nav>

                        <div className="p-4 border-t border-blue-800 bg-blue-950/30 space-y-2">
                            <Link
                                href="/"
                                onClick={() => setOpen(false)}
                                className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold text-amber-300"
                            >
                                <span>查看前台监测大盘</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            <div className="flex items-center gap-3 px-3 py-2">
                                <div className="w-8 h-8 rounded-full bg-blue-800 flex items-center justify-center text-sm font-bold text-amber-300">
                                    {username.slice(0, 1).toUpperCase()}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-semibold text-white truncate">{username}</p>
                                    <p className="text-xs text-blue-200/80 truncate">
                                        {role === 'SUPER_ADMIN' ? '超级管理员' : '乡镇管理员'}
                                    </p>
                                </div>
                            </div>
                            <form action="/api/logout" method="POST">
                                <button
                                    type="submit"
                                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-blue-200 hover:text-white text-sm transition-colors"
                                >
                                    <LogOut className="w-4 h-4" />
                                    退出登录
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
