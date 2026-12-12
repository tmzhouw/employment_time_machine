import React from 'react';
import clsx from 'clsx';
import { getIndustryPolicyMeta } from '@/lib/constants';

/**
 * 天门市「一主两新三支撑」产业政策定位角标
 */
export function PolicyBadge({
    industry,
    className,
}: {
    industry?: string | null;
    className?: string;
}) {
    const meta = getIndustryPolicyMeta(industry);
    if (!meta || !meta.tag) return null;

    return (
        <span
            title={`${industry} · ${meta.fullLabel}`}
            className={clsx(
                'inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold border leading-none shrink-0',
                meta.badgeClass,
                className
            )}
        >
            {meta.tag}
        </span>
    );
}

/**
 * 政务章节主标题（皇家蓝序号块 + 标题 + 清爽右侧状态胶囊）
 */
export function GovSectionHeader({
    number,
    title,
    subtitle,
    unitNote,
    statusPill = false,
}: {
    number: string;
    title: string;
    subtitle?: string;
    unitNote?: string;
    statusPill?: boolean;
}) {
    return (
        <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 md:gap-3">
                <span className="inline-flex items-center justify-center min-w-[34px] px-2.5 py-1 rounded-lg bg-blue-900 text-white font-sans font-bold text-sm md:text-base shadow-xs shrink-0">
                    {number}
                </span>
                <h2 className="text-lg md:text-2xl font-bold text-slate-900 tracking-tight">
                    {title}
                </h2>
            </div>

            {(subtitle || unitNote) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pt-0.5">
                    {subtitle && (
                        <p className="text-xs md:text-sm text-slate-500">{subtitle}</p>
                    )}
                    {unitNote && (
                        <span
                            className={clsx(
                                'inline-flex items-center px-3 py-1 rounded-full text-xs font-medium self-start sm:self-auto shrink-0',
                                statusPill
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-blue-50 text-blue-700 border border-blue-100'
                            )}
                        >
                            {unitNote}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * 分析工作台与管理后台子模块统一页眉（干净通透的纯白顶栏，支持右侧自定义插槽）
 */
export function GovModuleHeader({
    icon: Icon,
    title,
    description,
    unitNote,
    rightSlot,
}: {
    icon?: React.ComponentType<{ className?: string }>;
    title: string;
    description: string;
    unitNote?: string;
    badgeText?: string;
    rightSlot?: React.ReactNode;
}) {
    return (
        <div className="bg-white rounded-xl border border-slate-100 shadow-xs px-5 py-4 md:px-6 md:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
                {Icon && (
                    <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                        <Icon className="w-5 h-5 md:w-6 md:h-6" />
                    </div>
                )}
                <div className="min-w-0">
                    <h1 className="text-lg md:text-2xl font-bold text-slate-900 tracking-tight">
                        {title}
                    </h1>
                    <p className="text-xs md:text-sm text-slate-500 mt-0.5">{description}</p>
                </div>
            </div>
            {(unitNote || rightSlot) && (
                <div className="flex items-center gap-2 flex-wrap shrink-0 self-start sm:self-center">
                    {unitNote && (
                        <div className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 px-3 py-1.5 rounded-full shrink-0">
                            {unitNote}
                        </div>
                    )}
                    {rightSlot}
                </div>
            )}
        </div>
    );
}

/**
 * 图表卡片右上角单位与口径角标
 */
export function ChartUnitBadge({ text = '单位：人' }: { text?: string }) {
    return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 shrink-0">
            {text}
        </span>
    );
}

/**
 * 统一的图表骨架加载态
 */
export function ChartLoadingSkeleton({ message = '正在加载统计图表…' }: { message?: string }) {
    return (
        <div className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2 rounded-xl bg-slate-50/80 border border-dashed border-slate-200 text-slate-500 text-xs">
            <div className="w-5 h-5 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <span>{message}</span>
        </div>
    );
}
