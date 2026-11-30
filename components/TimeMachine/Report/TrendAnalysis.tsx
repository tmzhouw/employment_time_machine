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

interface TrendProps {
    data: any[];
    lineData?: any[];
    dataYear: string;
    periodInfo?: ReportPeriodDescriptor;
}

const COLORS = {
    primary: '#1e3a5f',
    accent: '#d97706',
    secondary: '#2563eb',
};

export function TrendAnalysis({ data, lineData, dataYear, periodInfo }: TrendProps) {
    const chartLineData = lineData && lineData.length > 0 ? lineData : data;
    const titleScope = periodInfo ? periodInfo.periodLabel : `${dataYear}年`;

    const peakHireItem =
        data.length > 0
            ? [...data].sort((a, b) => (b.newHires || 0) - (a.newHires || 0))[0]
            : null;
    const peakEmpItem =
        data.length > 0
            ? [...data].sort((a, b) => (b.total || 0) - (a.total || 0))[0]
            : null;

    return (
        <section className="mb-8 print:mb-8">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                二、月度趋势分析
            </h2>

            <div className="mb-7 break-inside-avoid">
                <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                    图1：{titleScope}在岗员工规模变化趋势
                </h3>
                <div
                    data-word-chart="trend-line"
                    className="h-[210px] sm:h-[245px] w-full border border-slate-200/80 rounded-xl p-2 sm:p-4 bg-white print:h-[215px]"
                >
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartLineData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                            <YAxis
                                domain={['auto', 'auto']}
                                tick={{ fontSize: 11, fill: '#475569' }}
                                tickFormatter={(v) => Number(v).toLocaleString()}
                            />
                            <Tooltip
                                contentStyle={{ fontSize: 12, borderRadius: 8 }}
                                formatter={(val: any) => [
                                    `${Number(val).toLocaleString()} 人`,
                                    '在岗总人数',
                                ]}
                            />
                            <Line
                                type="monotone"
                                dataKey="total"
                                name="在岗总人数"
                                stroke={COLORS.primary}
                                strokeWidth={2.5}
                                dot={{ r: 4, fill: COLORS.primary }}
                            />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
                <div className="hidden print:block print:h-[16px]" aria-hidden="true" />
            </div>

            <div className="mb-5 break-inside-avoid">
                <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                    图2：{titleScope}各月新招与流失人数对比
                </h3>
                <div
                    data-word-chart="trend-bar"
                    className="h-[210px] sm:h-[245px] w-full border border-slate-200/80 rounded-xl p-2 sm:p-4 bg-white print:h-[215px]"
                >
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                            <YAxis
                                tick={{ fontSize: 11, fill: '#475569' }}
                                tickFormatter={(v) => Number(v).toLocaleString()}
                            />
                            <Tooltip
                                contentStyle={{ fontSize: 12, borderRadius: 8 }}
                                formatter={(val: any, name: any) => [
                                    `${Number(val).toLocaleString()} 人`,
                                    name,
                                ]}
                            />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                            <Bar
                                dataKey="newHires"
                                name="新招人数"
                                fill={COLORS.secondary}
                                barSize={data.length <= 4 ? 32 : 20}
                                radius={[3, 3, 0, 0]}
                            />
                            <Bar
                                dataKey="attrition"
                                name="流失人数"
                                fill={COLORS.accent}
                                barSize={data.length <= 4 ? 32 : 20}
                                radius={[3, 3, 0, 0]}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <div className="hidden print:block print:h-[20px]" aria-hidden="true" />
            </div>

            <div className="print:clear-both">
                <p className="indent-8 leading-relaxed text-sm sm:text-base text-slate-700">
                    从月度演进轨迹来看，{titleScope}内
                    {peakEmpItem ? (
                        <>
                            在岗用工高点出现在 <strong>{peakEmpItem.month}</strong>（达{' '}
                            <strong>{Number(peakEmpItem.total).toLocaleString()}</strong> 人）
                        </>
                    ) : (
                        '用工规模保持平稳过渡'
                    )}
                    {peakHireItem && peakHireItem.newHires > 0 ? (
                        <>
                            ，单月招工峰值出现在 <strong>{peakHireItem.month}</strong>（单月新招{' '}
                            <strong>{Number(peakHireItem.newHires).toLocaleString()}</strong> 人）。
                        </>
                    ) : (
                        '。'
                    )}
                    结合企业新招与离职剪刀差波动规律，建议围绕订单旺季前置开展专场招聘与岗前技能实训，稳固核心用工存量。
                </p>
            </div>
        </section>
    );
}
