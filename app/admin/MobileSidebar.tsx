'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, Users, Building2, ShieldCheck, FileBarChart2, GraduationCap } from 'lucide-react';
import clsx from 'clsx';

const navItems = [
    { href: '/admin', label: '填报管理', icon: ClipboardList, exact: true, superOnly: false },
    { href: '/admin/enterprises', label: '企业管理', icon: Building2, exact: false, superOnly: false },
    { href: '/admin/survey', label: '问卷管理', icon: FileBarChart2, exact: false, superOnly: true },
    { href: '/admin/graduates', label: '毕业生回访', icon: GraduationCap, exact: false, superOnly: true },
    { href: '/admin/accounts', label: '账号管理', icon: Users, exact: false, superOnly: true },
    { href: '/admin/system', label: '系统管理', icon: ShieldCheck, exact: false, superOnly: true },
];

export default function MobileSidebar({ role }: { role: string }) {
    const pathname = usePathname();
    const visibleItems = navItems.filter((item) => !item.superOnly || role === 'SUPER_ADMIN');

    return (
        <div className="no-print print:hidden md:hidden bg-white border-b border-slate-200 sticky top-[68px] z-20 overflow-x-auto">
            <div className="flex items-center px-3 py-2 gap-1.5 min-w-max">
                {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.exact
                        ? pathname === item.href
                        : Boolean(pathname?.startsWith(item.href));

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            className={clsx(
                                'flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap border',
                                isActive
                                    ? 'bg-blue-50 text-blue-700 font-bold border-blue-200'
                                    : 'text-slate-600 hover:bg-slate-100 border-transparent'
                            )}
                        >
                            <Icon
                                size={14}
                                className={isActive ? 'text-blue-600' : 'text-slate-400'}
                            />
                            {item.label}
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
