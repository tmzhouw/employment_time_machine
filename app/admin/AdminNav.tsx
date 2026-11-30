'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, Users, Building2, ShieldCheck } from 'lucide-react';

const navItems = [
    { href: '/admin', label: '填报管理', icon: ClipboardList, exact: true, superOnly: false },
    { href: '/admin/enterprises', label: '企业管理', icon: Building2, superOnly: false },
    { href: '/admin/accounts', label: '账号管理', icon: Users, superOnly: true },
    { href: '/admin/system', label: '系统管理', icon: ShieldCheck, superOnly: true },
];

export default function AdminNav({ role }: { role: string }) {
    const pathname = usePathname();
    const visibleItems = navItems.filter((item) => !item.superOnly || role === 'SUPER_ADMIN');

    return (
        <nav className="p-3.5 flex-1">
            <ul className="space-y-1.5">
                {visibleItems.map((item) => {
                    const isActive = item.exact
                        ? pathname === item.href
                        : pathname.startsWith(item.href);
                    const Icon = item.icon;

                    return (
                        <li key={item.href}>
                            <Link
                                href={item.href}
                                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all relative ${
                                    isActive
                                        ? 'bg-blue-800/85 text-white shadow-xs border border-blue-700/60'
                                        : 'text-blue-100/80 hover:bg-blue-800/40 hover:text-white border border-transparent'
                                }`}
                            >
                                {isActive && (
                                    <span className="absolute left-0 top-2 bottom-2 w-1 bg-amber-500 rounded-r" />
                                )}
                                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-blue-300/80'}`} />
                                <span>{item.label}</span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
