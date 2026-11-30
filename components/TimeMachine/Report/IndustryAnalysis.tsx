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

const CATEGORY_COLORS: Record<string, string> = {
    一主: '#1e3a5f',
    两新: '#2563eb',
    三支撑: '#0284c7',
    其他: '#64748b',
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
        <section className="mb-8 sm:mb-10">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-3 sm:mb-4 break-after-avoid">
                四、“一主两新三支撑”产业详细用工分析
            </h2>

            <p className="indent-8 leading-relaxed mb-5 text-sm sm:text-base text-slate-700 break-after-avoid">
                围绕天门市“一主两新三支撑”现代产业体系布局，本章节对六大重点产业在
                {periodInfo ? periodInfo.periodLabel : '本统计期'}
                内的在岗规模走势、龙头企业招工留工表现及缺编状况逐一剖析。
            </p>

            {industries.map((industry, idx) => {
                const chartSeries =
                    industry.monthlySeries && industry.monthlySeries.length > 0
                        ? industry.monthlySeries
                        : industry.monthlyEmployees.map((emp, i) => ({
                              month: `${i + 1}月`,
                              employees: emp,
                          }));

                return (
                    <div
                        key={idx}
                        className="mb-6 p-4 sm:p-6 rounded-xl bg-slate-50/80 border border-slate-200 break-inside-avoid page-break-inside-avoid"
                    >
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                            <div className="flex items-center">
                                <div
                                    className="w-1.5 h-7 rounded mr-3"
                                    style={{
                                        backgroundColor:
                                            CATEGORY_COLORS[industry.category] ||
                                            CATEGORY_COLORS['其他'],
                                    }}
                                />
                                <h3 className="text-base sm:text-lg font-bold text-[#1e3a5f]">
                                    （{idx + 1}）{industry.name}产业用工分析
                                </h3>
                            </div>
                            <span
                                className="text-xs px-2.5 py-1 rounded-full text-white font-semibold"
                                style={{
                                    backgroundColor:
                                        CATEGORY_COLORS[industry.category] ||
                                        CATEGORY_COLORS['其他'],
                                }}
                            >
                                {industry.category} · {industry.companyCount}家监测企业
                            </span>
                        </div>

                        {/* Core Metrics */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                            <MetricBox
                                label="期内月均在岗（人）"
                                value={industry.avgEmployees.toLocaleString()}
                                color="text-[#1e3a5f]"
                            />
                            <MetricBox
                                label={`较${baseLabel}增长率`}
                                value={`${industry.growthRate >= 0 ? '+' : ''}${industry.growthRate}%`}
                                color={
                                    industry.growthRate >= 0
                                        ? 'text-emerald-700'
                                        : 'text-rose-600'
                                }
                            />
                            <MetricBox
                                label={`${scopeText}新招（人）`}
                                value={industry.totalNewHires.toLocaleString()}
                                color="text-[#8a6a00]"
                            />
                            <MetricBox
                                label={`较${baseLabel}净增（人）`}
                                value={`${industry.netGrowth >= 0 ? '+' : ''}${industry.netGrowth.toLocaleString()}`}
                                color={
                                    industry.netGrowth >= 0
                                        ? 'text-emerald-700'
                                        : 'text-rose-600'
                                }
                            />
                        </div>

                        {/* Monthly Trend Chart */}
                        <div className="mb-5">
                            <h4 className="text-xs sm:text-sm font-semibold mb-2 text-slate-600">
                                {industry.name}产业期内各月在岗用工趋势
                            </h4>
                            <div
                                data-word-chart={`pillar-${idx}`}
                                className="h-[155px] w-full bg-white rounded-lg border border-slate-200/70 p-2"
                            >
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
                                            fontSize={11}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            stroke="#64748b"
                                            fontSize={10}
                                            domain={['auto', 'auto']}
                                            tickFormatter={(v) => Number(v).toLocaleString()}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: '#fff',
                                                border: '1px solid #e2e8f0',
                                                borderRadius: '6px',
                                                fontSize: '12px',
                                            }}
                                            formatter={(value: any) => [
                                                `${(Number(value) || 0).toLocaleString()} 人`,
                                                '在岗人数',
                                            ]}
                                        />
                                        <Bar
                                            dataKey="employees"
                                            fill={
                                                CATEGORY_COLORS[industry.category] ||
                                                CATEGORY_COLORS['其他']
                                            }
                                            barSize={chartSeries.length <= 4 ? 36 : 22}
                                            radius={[3, 3, 0, 0]}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        {/* Top Companies Table */}
                        <div className="mb-3 overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-semibold mb-2 text-slate-600">
                                {industry.name}产业重点样本企业用工台账（前 5 家）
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
                                            <td className="gov-num text-right">
                                                {company.avgEmployees.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right">
                                                {company.newHires.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right">
                                                {company.attrition.toLocaleString()}
                                            </td>
                                            <td className="gov-num text-right font-bold text-rose-600">
                                                {company.vacancy}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Top Towns */}
                        <div className="text-xs sm:text-sm text-slate-700 mt-2.5">
                            <span className="font-semibold text-[#1e3a5f]">主要集聚乡镇：</span>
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
        <div className="text-center p-3 rounded-lg bg-white border border-slate-200/90">
            <p className={`gov-num text-lg sm:text-xl font-bold ${color}`}>{value}</p>
            <p className="text-xs text-slate-500 mt-0.5">{label}</p>
        </div>
    );
}
