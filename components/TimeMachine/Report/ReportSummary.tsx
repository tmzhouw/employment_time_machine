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
        topTowns.length >= 2 ? `${topTowns[0]}、${topTowns[1]}` : topTowns[0] || '重点乡镇';

    const scopeText = periodInfo?.shortScopeText || '全年';
    const endLabel = periodInfo?.endPointLabel || '期末';
    const baseLabel = periodInfo?.baselineLabel || '年初';
    const periodText = periodInfo?.periodLabel || '本统计周期';

    const netText =
        netGrowth > 0
            ? `较${baseLabel}净增`
            : netGrowth < 0
              ? `较${baseLabel}净减`
              : `较${baseLabel}持平，变动`;

    return (
        <section className="mb-8 sm:mb-10">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                摘 要
            </h2>
            <div className="p-4 sm:p-6 rounded-xl leading-relaxed text-sm sm:text-base bg-slate-50/90 border border-slate-200 text-slate-700 space-y-3">
                <p className="indent-8">
                    本报告立足<span className="font-semibold text-slate-900">{periodText}</span>对天门市
                    <span className="data-highlight"> {totalCompanies}家 </span>
                    重点工业企业的月度直报监测数据，围绕全市用工总体规模、月度流动轨迹、“一主两新三支撑”重点产业与乡镇集聚格局、紧缺岗位需求及下阶段服务重点展开系统研判。
                </p>

                <p className="indent-8">
                    监测显示，截至{endLabel}全市重点工业企业在岗用工总规模达
                    <span className="data-highlight"> {totalEmployees.toLocaleString()}人</span>
                    {typeof avgEmployees === 'number' && avgEmployees > 0 && (
                        <>
                            （期内月均在岗
                            <span className="data-highlight"> {avgEmployees.toLocaleString()}人</span>）
                        </>
                    )}
                    ；{scopeText}累计新招入职
                    <span className="data-highlight"> {newHires.toLocaleString()}人</span>
                    {typeof totalResigned === 'number' && (
                        <>
                            ，离职流失
                            <span className="data-highlight"> {totalResigned.toLocaleString()}人</span>
                        </>
                    )}
                    ，在岗规模{netText}
                    <span className="data-highlight"> {Math.abs(netGrowth).toLocaleString()}人</span>（
                    {growthRate >= 0 ? '+' : ''}
                    <span className="data-highlight">{growthRate}%</span>）
                    {typeof yoyGrowthRate === 'number' && (
                        <>
                            ，较上年同期
                            {yoyGrowthRate >= 0 ? '增长' : '回落'}
                            <span className="data-highlight"> {Math.abs(yoyGrowthRate)}%</span>
                        </>
                    )}
                    {shortageRate && (
                        <>
                            ，{endLabel}企业总体缺工率为
                            <span className="data-highlight"> {shortageRate}</span>
                        </>
                    )}
                    。
                </p>

                <p className="indent-8">
                    从结构分布看，“一主两新三支撑”六大重点产业合计吸纳就业占比达
                    <span className="data-highlight"> {topIndustriesShare}%</span>；{townText}
                    作为核心产业承载区，合计吸纳就业占全市比重达
                    <span className="data-highlight"> {topTownsShare}%</span>。
                    {periodInfo?.seasonalTheme ? ` ${periodInfo.seasonalTheme}` : ''}
                </p>
            </div>
        </section>
    );
}
