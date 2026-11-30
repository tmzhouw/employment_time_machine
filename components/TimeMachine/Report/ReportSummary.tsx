import React from 'react';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';

interface ReportSummaryProps {
    totalCompanies: number;
    totalEmployees: number;
    avgEmployees?: number;
    newHires: number;
    totalResigned?: number;
    netGrowth: number;
    growthRate: number;
    yoyGrowthRate?: number | null;
    shortageRate?: string;
    topIndustriesShare: number;
    topTownsShare: number;
    topTowns: string[];
    periodInfo?: ReportPeriodDescriptor;
}

export function ReportSummary({
    totalCompanies,
    totalEmployees,
    avgEmployees,
    newHires,
    totalResigned,
    netGrowth,
    growthRate,
    yoyGrowthRate,
    shortageRate,
    topIndustriesShare,
    topTownsShare,
    topTowns,
    periodInfo,
}: ReportSummaryProps) {
    const townText =
        topTowns.length >= 2 ? `${topTowns[0]}和${topTowns[1]}` : topTowns[0] || '重点乡镇';

    const scopeText = periodInfo?.shortScopeText || '全年';
    const endLabel = periodInfo?.endPointLabel || '期末';
    const baseLabel = periodInfo?.baselineLabel || '年初';
    const periodText = periodInfo?.periodLabel || '本统计周期';

    const netText =
        netGrowth > 0
            ? `较${baseLabel}净增长`
            : netGrowth < 0
              ? `较${baseLabel}净减少`
              : `较${baseLabel}基本持平，变动`;

    return (
        <section className="mb-8 sm:mb-10 md:mb-12">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-6">
                摘 要
            </h2>
            <div className="p-4 sm:p-6 rounded leading-relaxed text-sm sm:text-base bg-gray-50 border border-gray-200 text-gray-700">
                <p className="mb-3 sm:mb-4">
                    本报告立足{periodText}对天门市
                    <span className="data-highlight">{totalCompanies}家</span>
                    重点工业企业的用工情况实时跟踪调查，结合乐业天门、天门直聘网等公共就业服务数据，对全市用工现状、产业特色、人才需求及发展趋势进行了系统分析。
                </p>

                <p className="mb-3 sm:mb-4">
                    调查显示，截至{endLabel}全市重点工业企业用工总规模达
                    <span className="data-highlight">{totalEmployees.toLocaleString()}人</span>
                    {typeof avgEmployees === 'number' && avgEmployees > 0 && (
                        <>
                            （期内月均在岗
                            <span className="data-highlight">
                                {avgEmployees.toLocaleString()}人
                            </span>
                            ）
                        </>
                    )}
                    。{scopeText}累计新招员工
                    <span className="data-highlight">{newHires.toLocaleString()}人</span>
                    {typeof totalResigned === 'number' && (
                        <>
                            ，离职流失
                            <span className="data-highlight">
                                {totalResigned.toLocaleString()}人
                            </span>
                        </>
                    )}
                    ，{netText}
                    <span className="data-highlight">
                        {Math.abs(netGrowth).toLocaleString()}人
                    </span>
                    ，{growthRate >= 0 ? '增幅' : '变化'}达
                    <span className="data-highlight">{Math.abs(growthRate)}%</span>
                    {typeof yoyGrowthRate === 'number' && (
                        <>
                            ，较上年同期{yoyGrowthRate >= 0 ? '增长' : '回落'}
                            <span className="data-highlight">{Math.abs(yoyGrowthRate)}%</span>
                        </>
                    )}
                    {shortageRate && (
                        <>
                            ，{endLabel}总体缺工率为
                            <span className="data-highlight">{shortageRate}</span>
                        </>
                    )}
                    。
                </p>

                <p>
                    按照“一主两新三支撑”产业布局，六大重点产业共吸纳就业超过
                    <span className="data-highlight">{topIndustriesShare}%</span>。{townText}
                    作为主要产业集聚区，合计吸纳就业占比达
                    <span className="data-highlight">{topTownsShare}%</span>。
                    {periodInfo?.seasonalTheme ? ` ${periodInfo.seasonalTheme}` : ''}
                </p>
            </div>
        </section>
    );
}
