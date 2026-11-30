import React from 'react';

interface ReportHeaderProps {
    dataYear: string;
    reportTitle?: string;
    reportSubtitle?: string;
    periodLabel?: string;
}

export function ReportHeader({
    dataYear,
    reportTitle,
    reportSubtitle,
    periodLabel,
}: ReportHeaderProps) {
    const title = reportTitle || `天门市${dataYear}年用工情况分析报告`;
    const subtitle =
        reportSubtitle || '基于全市重点工业企业月度直报监测数据编制';

    return (
        <div data-pdf-section="cover">
            <header className="text-center mb-8 sm:mb-11">
                <div className="inline-block px-3.5 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-xs font-semibold text-[#1e3a5f] tracking-wider mb-4">
                    天门市企业用工时序监测专报
                </div>

                <h1 className="report-title text-2xl sm:text-3xl md:text-[32px] leading-snug mb-3 sm:mb-4 tracking-tight">
                    {title}
                </h1>

                {/* 政务双横线装饰 */}
                <div className="max-w-md mx-auto mb-4">
                    <div className="h-[3px] bg-[#1e3a5f] w-full" />
                    <div className="h-[1px] bg-[#b8860b] w-full mt-[2px]" />
                </div>

                <p className="text-sm sm:text-base text-slate-600 mb-4">{subtitle}</p>

                <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-xs sm:text-sm text-slate-500">
                    <span>编制单位：天门市劳动就业管理局</span>
                    {periodLabel && <span>统计期次：{periodLabel}</span>}
                    <span>
                        编制日期：{new Date().getFullYear()}年{new Date().getMonth() + 1}月
                    </span>
                </div>
            </header>
        </div>
    );
}
