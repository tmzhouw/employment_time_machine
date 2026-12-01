'use client';

import React from 'react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from 'recharts';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';
import { computeBalancedStockAxis, nonZeroBarMinSize } from '@/lib/chart-theme';

const CATEGORY_COLORS: Record<string, string> = {
    一主: '#1e3a5f',
    两新: '#2c5282',
    三支撑: '#4299e1',
    其他: '#94a3b8',
};

export interface IndustryDetail {
    category: string;
    name: string;
    companyCount: number;
    avgEmployees: number;
    endEmployees?: number;
    growthRate: number;
    totalNewHires: number;
    netGrowth: number;
    totalVacancy: number;
    monthlyEmployees: number[];
    monthlySeries?: { month: string; employees: number }[];
    topCompanies: {
        name: string;
        avgEmployees: number;
        newHires: number;
        attrition: number;
        vacancy: number;
    }[];
    topTowns: {
        name: string;
        employees: number;
    }[];
}

export function IndustryAnalysis({
    industries,
    periodInfo,
}: {
    industries: IndustryDetail[];
    periodInfo?: ReportPeriodDescriptor;
}) {
    const scopeText = periodInfo?.shortScopeText || '全年';
    const endLabel = periodInfo?.endPointLabel || '期末';
    const baseLabel = periodInfo?.baselineLabel || '年初';

    return (
        <section className="mb-8 sm:mb-10 md:mb-12">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-3 sm:mb-4 break-after-avoid">
                四、“一主两新三支撑”产业详细用工分析
            </h2>

            <p className="leading-relaxed mb-4 text-sm sm:text-base text-gray-700 break-after-avoid">
                本章节基于实时跟踪调查数据，对“一主两新三支撑”六大重点产业在
                {periodInfo ? periodInfo.periodLabel : '本统计期'}
                内的用工情况进行详细分析，包括各产业月度用工趋势、重点企业用工情况、招聘与流失表现等。
            </p>

            {industries.map((industry, idx) => {
                const chartSeries =
                    industry.monthlySeries && industry.monthlySeries.length > 0
                        ? industry.monthlySeries
                        : industry.monthlyEmployees.map((emp, i) => ({
                              month: `${i + 1}月`,
                              employees: emp,
                          }));
                const yAxisScale = computeBalancedStockAxis(
                    chartSeries.map((item) => item.employees)
                );

                return (
                    <div
                        key={idx}
                        className="mb-6 p-4 sm:p-6 rounded-lg bg-slate-50 border border-slate-200 break-inside-avoid page-break-inside-avoid"
                    >
                        <div className="flex items-center mb-4">
                            <div
                                className="w-2 h-8 rounded mr-3"
                                style={{
                                    backgroundColor:
                                        CATEGORY_COLORS[industry.category] ||
                                        CATEGORY_COLORS['其他'],
                                }}
                            />
                            <div>
                                <h3 className="text-lg sm:text-xl font-bold text-primary">
                                    {idx + 1}. {industry.name}产业用工分析
                                </h3>
                                <span
                                    className="text-xs sm:text-sm px-2 py-0.5 rounded text-white inline-block mt-0.5"
                                    style={{
                                        backgroundColor:
                                            CATEGORY_COLORS[industry.category] ||
                                            CATEGORY_COLORS['其他'],
                                    }}
                                >
                                    {industry.category} · {industry.companyCount}家企业
                                </span>
                            </div>
                        </div>

                        {/* Core Metrics */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                            <MetricBox
                                label="月均用工（人）"
                                value={industry.avgEmployees.toLocaleString()}
                                color="text-[#1e3a5f]"
                            />
                            <MetricBox
                                label={`较${baseLabel}增长率`}
                                value={`${industry.growthRate >= 0 ? '+' : ''}${industry.growthRate}%`}
                                color="text-[#2c5282]"
                            />
                            <MetricBox
                                label={`${scopeText}新招（人）`}
                                value={industry.totalNewHires.toLocaleString()}
                                color="text-[#b8860b]"
                            />
                            <MetricBox
                                label="净增长（人）"
                                value={`${industry.netGrowth >= 0 ? '+' : ''}${industry.netGrowth.toLocaleString()}`}
                                color="text-[#1e3a5f]"
                            />
                        </div>

                        {/* Monthly Trend Chart */}
                        <div className="mb-6">
                            <h4 className="text-sm font-semibold mb-2 text-slate-600">
                                {industry.name}产业月度用工趋势
                            </h4>
                            <div className="h-[160px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartSeries}>
                                        <CartesianGrid
                                            strokeDasharray="3 3"
                                            stroke="#e2e8f0"
                                            vertical={false}
                                        />
                                        <XAxis
                                            dataKey="month"
                                            stroke="#64748b"
                                            fontSize={10}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            stroke="#64748b"
                                            fontSize={10}
                                            domain={yAxisScale.domain}
                                            ticks={yAxisScale.ticks}
                                            allowDecimals={false}
                                            tickFormatter={(v) => Number(v).toLocaleString()}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: '#fff',
                                                border: '1px solid #e2e8f0',
                                                borderRadius: '4px',
                                                fontSize: '12px',
                                            }}
                                            itemStyle={{ color: '#334155' }}
                                            formatter={(value: any) => [
                                                `${(Number(value) || 0).toLocaleString()}人`,
                                                '员工数',
                                            ]}
                                        />
                                        <Bar
                                            dataKey="employees"
                                            fill={
                                                CATEGORY_COLORS[industry.category] ||
                                                CATEGORY_COLORS['其他']
                                            }
                                            barSize={chartSeries.length <= 4 ? 36 : 22}
                                            minPointSize={nonZeroBarMinSize}
                                            radius={[2, 2, 0, 0]}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        {/* Top Companies Table */}
                        <div className="mb-4 overflow-x-auto">
                            <h4 className="text-sm font-semibold mb-2 text-slate-600">
                                {industry.name}产业重点企业用工情况（前 5 家）
                            </h4>
                            <table className="report-table text-xs w-full bg-white">
                                <thead>
                                    <tr>
                                        <th>企业名称</th>
                                        <th className="text-right">{endLabel}在岗</th>
                                        <th className="text-right">{scopeText}新招</th>
                                        <th className="text-right">{scopeText}流失</th>
                                        <th className="text-right">{endLabel}急缺</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {industry.topCompanies.map((company, cIdx) => (
                                        <tr key={cIdx}>
                                            <td className="font-medium">{company.name}</td>
                                            <td className="text-right font-mono">
                                                {company.avgEmployees.toLocaleString()}
                                            </td>
                                            <td className="text-right font-mono">
                                                {company.newHires.toLocaleString()}
                                            </td>
                                            <td className="text-right font-mono">
                                                {company.attrition.toLocaleString()}
                                            </td>
                                            <td className="text-right font-mono font-bold text-[#b8860b]">
                                                {company.vacancy}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Top Towns */}
                        <div className="text-sm text-gray-700 mt-3">
                            <span className="font-semibold text-primary">主要分布乡镇：</span>
                            {industry.topTowns.map((town, tIdx) => (
                                <span key={tIdx} className="ml-1">
                                    {town.name}（{town.employees.toLocaleString()}人）
                                    {tIdx < industry.topTowns.length - 1 ? '、' : ''}
                                </span>
                            ))}
                        </div>
                    </div>
                );
            })}
        </section>
    );
}

function MetricBox({
    label,
    value,
    color,
}: {
    label: string;
    value: string;
    color: string;
}) {
    return (
        <div className="text-center p-3 rounded bg-white border border-slate-200">
            <p className={`text-lg sm:text-xl font-bold font-mono ${color}`}>{value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{label}</p>
        </div>
    );
}
