'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    Building2,
    TrendingUp,
    MapPin,
    Factory,
    GitCompare,
    UserPlus,
} from 'lucide-react';
import clsx from 'clsx';

const tabs = [
    { name: '企业库', href: '/analysis/enterprise', icon: Building2 },
    { name: '趋势', href: '/analysis/trends', icon: TrendingUp },
    { name: '地域', href: '/analysis/geography', icon: MapPin },
    { name: '行业', href: '/analysis/industry', icon: Factory },
    { name: '人才', href: '/analysis/talent', icon: UserPlus },
    { name: '对比', href: '/analysis/comparison', icon: GitCompare },
];

export default function MobileNav() {
    const pathname = usePathname();

    return (
        <div className="md:hidden bg-white border-b border-slate-200 sticky top-[68px] z-20 overflow-x-auto">
            <div className="flex items-center px-3 py-2 gap-1.5 min-w-max">
                {tabs.map(tab => {
                    const Icon = tab.icon;
                    const isActive = pathname === tab.href || pathname?.startsWith(tab.href);

                    return (
                        <Link
                            key={tab.href}
                            href={tab.href}
                            className={clsx(
                                'flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap border',
                                isActive
                                    ? 'bg-blue-50 text-blue-700 font-bold border-blue-200'
                                    : 'text-slate-600 hover:bg-slate-100 border-transparent'
                            )}
                        >
                            <Icon size={14} className={isActive ? 'text-blue-600' : 'text-slate-400'} />
                            {tab.name}
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
