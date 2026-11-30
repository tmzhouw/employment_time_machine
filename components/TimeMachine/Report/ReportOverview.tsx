import React from 'react';
import type {
    ReportPeriodDescriptor,
    QuarterlyBreakdownRow,
} from '@/lib/report-engine';

interface ReportOverviewProps {
    totalCompanies: number;
    avgEmployees: number;
    endEmployees?: number;
    totalNewHires: number;
    totalResigned?: number;
    netGrowth: number;
    growthRate: number;
    yoyGrowthRate?: number | null;
    shortageRate: string;
    dataYear: string;
    periodInfo?: ReportPeriodDescriptor;
    quarterlyBreakdown?: QuarterlyBreakdownRow[];
}

export function ReportOverview({
    totalCompanies,
    avgEmployees,
    endEmployees,
    totalNewHires,
    totalResigned,
    netGrowth,
    growthRate,
    yoyGrowthRate,
    shortageRate,
    dataYear,
    periodInfo,
    quarterlyBreakdown,
}: ReportOverviewProps) {
    const scopeText = periodInfo?.shortScopeText || '全年';
    const endLabel = periodInfo?.endPointLabel || '期末';
    const baseLabel = periodInfo?.baselineLabel || '年初';
    const displayEndEmp = typeof endEmployees === 'number' ? endEmployees : avgEmployees;

    const yoyDisplay =
        typeof yoyGrowthRate === 'number'
            ? `${yoyGrowthRate > 0 ? '+' : ''}${yoyGrowthRate}%`
            : '基期对照';

    return (
        <section className="mb-8 print:mb-10">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                一、总体概况
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
                <OverviewCard
                    title="监测企业数"
                    value={totalCompanies}
                    unit={`家（${endLabel}在库）`}
                />
                <OverviewCard
                    title={`${endLabel}在岗规模`}
                    value={displayEndEmp.toLocaleString()}
                    unit={`人 · 月均 ${avgEmployees.toLocaleString()} 人`}
                />
                <OverviewCard
                    title={`${scopeText}累计新招`}
                    value={totalNewHires.toLocaleString()}
                    unit={
                        typeof totalResigned === 'number'
                            ? `人 · 同期流失 ${totalResigned.toLocaleString()} 人`
                            : '人'
                    }
                    highlight
                />
                <OverviewCard
                    title={`较${baseLabel}变化`}
                    value={`${netGrowth > 0 ? '+' : ''}${netGrowth.toLocaleString()}`}
                    unit={`人（${growthRate > 0 ? '+' : ''}${growthRate}%）`}
                    highlight
                />
                <OverviewCard
                    title="同比变化率"
                    value={yoyDisplay}
                    unit={typeof yoyGrowthRate === 'number' ? '较上年同期在岗规模' : '首年监测基期'}
                />
                <OverviewCard
                    title={`${endLabel}企业缺工率`}
                    value={shortageRate}
                    unit="急缺岗位占总需求比重"
                />
            </div>

            <p className="indent-8 leading-relaxed text-sm sm:text-base text-slate-700 mb-6">
                {periodInfo ? periodInfo.periodLabel : `${dataYear}年`}，天门市重点工业企业用工市场总体呈现
                <strong>
                    {growthRate > 1 ? '稳步扩张' : growthRate < -1 ? '阶段性回调' : '总体平稳'}
                </strong>
                态势。{scopeText}累计新招入职 <strong>{totalNewHires.toLocaleString()}</strong> 人，
                {endLabel}在岗总数达 <strong>{displayEndEmp.toLocaleString()}</strong> 人，较{baseLabel}
                {netGrowth >= 0 ? `增加 ${netGrowth.toLocaleString()} 人` : `减少 ${Math.abs(netGrowth).toLocaleString()} 人`}
                {typeof yoyGrowthRate === 'number' && (
                    <>
                        ，与上年同期相比
                        {yoyGrowthRate >= 0
                            ? `增长 ${yoyGrowthRate}%`
                            : `回落 ${Math.abs(yoyGrowthRate)}%`}
                    </>
                )}
                ，重点工业园区就业承载基本盘保持稳固。
            </p>

            {/* 年度报告专属：四个季度横向复盘对比表 */}
            {!periodInfo?.isQuarterly &&
                quarterlyBreakdown &&
                quarterlyBreakdown.length > 0 && (
                    <div className="mt-5 break-inside-avoid">
                        <h3 className="text-sm sm:text-base font-bold text-[#2c5282] mb-2.5">
                            表1：{dataYear}年分季度用工核心指标对比表
                        </h3>
                        <div className="overflow-x-auto">
                            <table className="report-table text-xs sm:text-sm w-full">
                                <thead>
                                    <tr>
                                        <th>季度期次</th>
                                        <th>涵盖月份</th>
                                        <th className="text-right">季末在岗（人）</th>
                                        <th className="text-right">季内月均（人）</th>
                                        <th className="text-right">累计新招（人）</th>
                                        <th className="text-right">累计流失（人）</th>
                                        <th className="text-right">季末缺工率</th>
                                        <th className="text-right">较上季末环比</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {quarterlyBreakdown.map((q) => (
                                        <tr key={q.key}>
                                            <td className="font-semibold whitespace-nowrap">
                                                {q.label}
                                                {!q.isComplete && (
                                                    <span className="ml-1.5 inline-flex items-center whitespace-nowrap text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-normal">
                                                        进行中
                                                    </span>
                                                )}
                                            </td>
                                            <td className="text-slate-600">{q.monthSpan}</td>
                                            <td className="gov-num text-right font-semibold">
                                                {q.endEmployees.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right">
                                                {q.avgEmployees.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right text-emerald-700 font-medium">
                                                {q.newHires.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right text-amber-700 font-medium">
                                                {q.attrition.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right">{q.shortageRate}</td>
                                            <td className="gov-num text-right font-semibold">
                                                {q.qoqRate !== null
                                                    ? `${q.qoqRate > 0 ? '+' : ''}${q.qoqRate}%`
                                                    : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
        </section>
    );
}

function OverviewCard({
    title,
    value,
    unit,
    highlight,
}: {
    title: string;
    value: string | number;
    unit: string;
    highlight?: boolean;
}) {
    return (
        <div className="border border-blue-100/90 p-3.5 sm:p-4 rounded-xl bg-white print:border-slate-200">
            <div className="text-xs text-slate-500 mb-1.5 font-medium">{title}</div>
            <div
                className={`gov-num text-xl sm:text-2xl font-bold font-mono ${
                    highlight ? 'text-[#8a6a00]' : 'text-[#1e3a5f]'
                }`}
            >
                {value}
            </div>
            {unit && <div className="text-[11px] text-slate-400 mt-1">{unit}</div>}
        </div>
    );
}
