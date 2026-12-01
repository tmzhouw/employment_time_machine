'use client';

import React from 'react';
import {
    LineChart,
    Line,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';
import { computeBalancedStockAxis, nonZeroBarMinSize } from '@/lib/chart-theme';

interface TrendProps {
    data: any[];
    lineData?: any[];
    dataYear: string;
    periodInfo?: ReportPeriodDescriptor;
}

const COLORS = {
    primary: '#1e3a5f',
    accent: '#b8860b',
    secondary: '#2c5282',
};

export function TrendAnalysis({ data, lineData, dataYear, periodInfo }: TrendProps) {
    const chartLineData = lineData && lineData.length > 0 ? lineData : data;
    const titleScope = periodInfo ? periodInfo.periodLabel : `${dataYear}年`;
    const lineScale = computeBalancedStockAxis(chartLineData.map((d) => d.total));

    const peakHireItem =
        data.length > 0
            ? [...data].sort((a, b) => (b.newHires || 0) - (a.newHires || 0))[0]
            : null;
    const peakEmpItem =
        data.length > 0
            ? [...data].sort((a, b) => (b.total || 0) - (a.total || 0))[0]
            : null;

    return (
        <section className="mb-6 print:mb-6">
            <h2 className="text-xl font-bold pb-2 mb-4 text-[#1e3a5f] border-b-2 border-[#1e3a5f] font-serif">
                二、月度趋势分析
            </h2>

            <div className="mb-8 break-inside-avoid">
                <h3 className="text-sm font-bold text-[#2c5282] mb-3">
                    图1：{titleScope}员工总数变化趋势
                </h3>
                <div className="h-[200px] sm:h-[250px] w-full border border-slate-100 p-2 sm:p-4 bg-white print:h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartLineData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                            <YAxis
                                domain={lineScale.domain}
                                ticks={lineScale.ticks}
                                allowDecimals={false}
                                tick={{ fontSize: 11 }}
                                tickFormatter={(v) => Number(v).toLocaleString()}
                            />
                            <Tooltip
                                contentStyle={{ fontSize: 12 }}
                                formatter={(val: any) => [
                                    `${Number(val).toLocaleString()}人`,
                                    '员工总数',
                                ]}
                            />
                            <Line
                                type="monotone"
                                dataKey="total"
                                name="员工总数"
                                stroke={COLORS.primary}
                                strokeWidth={2}
                                dot={{ r: 3, fill: COLORS.primary }}
                            />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
                <div className="hidden print:block print:h-[20px]" aria-hidden="true" />
            </div>

            <div className="mb-6 break-inside-avoid">
                <h3 className="text-sm font-bold text-[#2c5282] mb-3">
                    图2：{titleScope}招聘与流失对比
                </h3>
                <div className="h-[200px] sm:h-[250px] w-full border border-slate-100 p-2 sm:p-4 bg-white print:h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                            <YAxis
                                domain={[0, 'auto']}
                                allowDecimals={false}
                                tick={{ fontSize: 11 }}
                                tickFormatter={(v) => Number(v).toLocaleString()}
                            />
                            <Tooltip
                                contentStyle={{ fontSize: 12 }}
                                formatter={(val: any, name: any) => [
                                    `${Number(val).toLocaleString()}人`,
                                    name,
                                ]}
                            />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                            <Bar
                                dataKey="newHires"
                                name="新招人数"
                                fill={COLORS.primary}
                                barSize={data.length <= 4 ? 28 : 20}
                                minPointSize={nonZeroBarMinSize}
                            />
                            <Bar
                                dataKey="attrition"
                                name="流失人数"
                                fill={COLORS.accent}
                                barSize={data.length <= 4 ? 28 : 20}
                                minPointSize={nonZeroBarMinSize}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <div className="hidden print:block print:h-[30px]" aria-hidden="true" />
            </div>

            <div className="print:clear-both">
                <p className="leading-relaxed text-sm text-gray-700">
                    从月度趋势来看，{titleScope}内
                    {peakEmpItem ? (
                        <>
                            在岗用工高点出现在<strong>{peakEmpItem.month}</strong>（达
                            <strong>{Number(peakEmpItem.total).toLocaleString()}</strong>人）
                        </>
                    ) : (
                        '用工规模保持平稳过渡'
                    )}
                    {peakHireItem && peakHireItem.newHires > 0 ? (
                        <>
                            ，单月招聘峰值出现在<strong>{peakHireItem.month}</strong>（新招
                            <strong>{Number(peakHireItem.newHires).toLocaleString()}</strong>人）。
                        </>
                    ) : (
                        '。'
                    )}
                    结合流失波动规律，建议在关键节点前置开展职业素养与技能提升培训，增强员工稳定性。
                </p>
            </div>
        </section>
    );
}
