'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, BarChart2, Home, Menu, X, Landmark, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';
import React from 'react';

export function NavBar() {
    const pathname = usePathname();
    const [isMenuOpen, setIsMenuOpen] = React.useState(false);

    const isActive = (path: string) => {
        if (path === '/' && pathname === '/') return true;
        if (path !== '/' && pathname?.startsWith(path)) return true;
        return false;
    };

    return (
        <nav className="bg-blue-900 text-white shadow-lg sticky top-0 z-50 border-b-4 border-amber-500">
            <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-[68px] py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Link href="/" className="flex items-center gap-2.5 md:gap-3 hover:opacity-95 transition-opacity min-w-0">
                        <div className="w-9 h-9 md:w-10 md:h-10 bg-gradient-to-br from-amber-400 to-amber-600 rounded-lg flex items-center justify-center text-blue-950 shadow-sm flex-shrink-0">
                            <Landmark className="w-5 h-5 stroke-[2.2]" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-base md:text-xl font-bold tracking-tight text-white leading-snug truncate">
                                天门市企业用工时序监测平台
                            </div>
                        </div>
                    </Link>
                </div>

                {/* Desktop Navigation — 明快胶囊按钮 */}
                <div className="hidden md:flex items-center gap-3 shrink-0">
                    <Link
                        href="/"
                        className={clsx(
                            'flex items-center gap-2 text-sm px-4 py-2 rounded-full transition-all border',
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
                            'flex items-center gap-2 text-sm px-4 py-2 rounded-full transition-all border',
                            isActive('/analysis')
                                ? 'bg-white/20 border-white/40 text-white font-bold'
                                : 'bg-transparent border-transparent text-blue-100 hover:bg-white/10 hover:text-white'
                        )}
                    >
                        <BarChart2 size={16} />
                        <span>全景分析</span>
                    </Link>

                    <Link
                        href="/login"
                        className="flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full text-blue-100 hover:bg-white/10 hover:text-white transition-all"
                    >
                        <ShieldCheck size={16} />
                        <span>直报与管理</span>
                    </Link>

                    <div className="h-5 w-px bg-white/20 mx-1" />

                    <Link
                        href="/report"
                        className="flex items-center gap-2 text-sm bg-amber-500 hover:bg-amber-400 text-blue-950 font-bold border border-amber-400 px-4 py-2 rounded-full transition-all shadow-md hover:shadow-amber-500/25"
                    >
                        <FileText size={16} />
                        <span>生成分析报告</span>
                    </Link>
                </div>

                {/* Mobile Menu Button */}
                <button
                    aria-label="展开导航菜单"
                    className="md:hidden p-2 text-blue-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                    {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
                </button>
            </div>

            {/* Mobile Menu Dropdown */}
            {isMenuOpen && (
                <div className="md:hidden bg-blue-950 border-t border-blue-800 absolute w-full left-0 shadow-xl animate-in slide-in-from-top-2">
                    <div className="p-4 space-y-2">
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
                            href="/login"
                            onClick={() => setIsMenuOpen(false)}
                            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-blue-100 hover:bg-white/5 transition-colors"
                        >
                            <ShieldCheck size={18} />
                            <span>企业直报 / 管理后台</span>
                        </Link>
                        <div className="pt-2 mt-2 border-t border-blue-800/60">
                            <Link
                                href="/report"
                                onClick={() => setIsMenuOpen(false)}
                                className="flex items-center justify-center gap-2 px-4 py-3 rounded-full text-sm bg-amber-500 text-blue-950 font-bold"
                            >
                                <FileText size={18} />
                                <span>生成分析报告</span>
                            </Link>
                        </div>
                    </div>
                </div>
            )}
        </nav>
    );
}
