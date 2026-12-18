'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, Users, Building2, ShieldCheck, FileBarChart2, GraduationCap } from 'lucide-react';

const navItems = [
    {
        href: '/admin',
        label: '填报管理',
        description: '月报审核与波动预警',
        icon: ClipboardList,
        exact: true,
        superOnly: false,
    },
    {
        href: '/admin/enterprises',
        label: '企业管理',
        description: '名录档案与管辖分配',
        icon: Building2,
        exact: false,
        superOnly: false,
    },
    {
        href: '/admin/survey',
        label: '问卷管理',
        description: '返乡调研统计与导出',
        icon: FileBarChart2,
        exact: false,
        superOnly: true,
    },
    {
        href: '/admin/graduates',
        label: '毕业生回访',
        description: '2026届去向登记与回填',
        icon: GraduationCap,
        exact: false,
        superOnly: true,
    },
    {
        href: '/admin/accounts',
        label: '账号管理',
        description: '角色授权与密码重置',
        icon: Users,
        exact: false,
        superOnly: true,
    },
    {
        href: '/admin/system',
        label: '系统管理',
        description: '安全审计与操作追溯',
        icon: ShieldCheck,
        exact: false,
        superOnly: true,
    },
];

export default function AdminNav({
    role,
    town,
}: {
    role: string;
    town?: string | null;
}) {
    const pathname = usePathname();
    const visibleItems = navItems.filter((item) => !item.superOnly || role === 'SUPER_ADMIN');

    const scopeText =
        role === 'SUPER_ADMIN'
            ? '市级总管 · 全市统筹调度'
            : town
              ? `乡镇专员 · ${town}辖区`
              : '乡镇专员 · 本辖区直报审核';

    return (
        <div className="w-56 bg-blue-900 text-white flex flex-col h-full border-r border-blue-800 shadow-lg">
            {/* Header */}
            <div className="p-5 border-b border-blue-800 bg-blue-950/30">
                <h2 className="text-lg font-bold text-white tracking-tight">管理后台</h2>
                <p className="text-xs text-blue-200 mt-1 font-medium">直报调度与系统运维</p>
            </div>

            {/* Navigation */}
            <nav className="flex-1 p-3.5 space-y-2 overflow-y-auto">
                {visibleItems.map((item) => {
                    const isActive = item.exact
                        ? pathname === item.href
                        : Boolean(pathname?.startsWith(item.href));
                    const Icon = item.icon;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            className={`flex items-start gap-3 px-4 py-3 rounded-xl relative overflow-hidden transition-all duration-200 group ${
                                isActive
                                    ? 'bg-blue-800/85 text-white shadow-sm border border-blue-700/60'
                                    : 'text-blue-100/80 hover:bg-blue-800/40 hover:text-white border border-transparent'
                            }`}
                        >
                            {isActive && (
                                <div className="absolute left-0 top-0 bottom-0 w-1 bg-amber-500" />
                            )}

                            <Icon
                                className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
                                    isActive
                                        ? 'text-amber-400'
                                        : 'text-blue-300/80 group-hover:text-amber-300'
                                }`}
                            />

                            <div className="flex-1 min-w-0">
                                <div
                                    className={`text-sm font-bold ${
                                        isActive ? 'text-white' : 'text-blue-100'
                                    }`}
                                >
                                    {item.label}
                                </div>
                                <div
                                    className={`text-xs mt-0.5 truncate ${
                                        isActive
                                            ? 'text-blue-200'
                                            : 'text-blue-300/70 group-hover:text-blue-200'
                                    }`}
                                >
                                    {item.description}
                                </div>
                            </div>
                        </Link>
                    );
                })}
            </nav>

            {/* Footer */}
            <div className="p-4 border-t border-blue-800 bg-blue-950/30">
                <div className="text-xs text-blue-200/80 font-medium">当前管理权限</div>
                <div className="text-xs text-blue-100/90 mt-1 leading-relaxed">{scopeText}</div>
            </div>
        </div>
    );
}
