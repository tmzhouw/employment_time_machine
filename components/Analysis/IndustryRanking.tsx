'use client';

import { useState } from 'react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Cell,
} from 'recharts';
import { IndustryStat } from '@/lib/data';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, nonZeroBarMinSize } from '@/lib/chart-theme';

interface IndustryRankingProps {
    data: IndustryStat[];
}

export function IndustryRanking({ data }: IndustryRankingProps) {
    const [metric, setMetric] = useState<'employees' | 'shortage' | 'turnover' | 'companies'>('employees');

    const getMetricConfig = () => {
        switch (metric) {
            case 'employees':
                return {
                    key: 'totalEmployees',
                    label: '在岗人数',
                    color: GOV_CHART_COLORS.employment,
                    formatter: (val: number) => `${val.toLocaleString()} 人`,
                };
            case 'shortage':
                return {
                    key: 'shortageRate',
                    label: '缺工率',
                    color: GOV_CHART_COLORS.shortage,
                    formatter: (val: number) => `${val.toFixed(2)}%`,
                };
            case 'turnover':
                return {
                    key: 'turnoverRate',
                    label: '流失率',
                    color: GOV_CHART_COLORS.turnover,
                    formatter: (val: number) => `${val.toFixed(2)}%`,
                };
            case 'companies':
                return {
                    key: 'companyCount',
                    label: '监测企业数',
                    color: GOV_CHART_COLORS.recruited,
                    formatter: (val: number) => `${val} 家`,
                };
        }
    };

    const config = getMetricConfig();
    const sortedData = [...data].sort((a, b) => (b as any)[config.key] - (a as any)[config.key]);

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 p-5 md:p-6 flex flex-col h-[500px]">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
                <h3 className="text-base md:text-lg font-bold text-slate-900 whitespace-nowrap">行业排行</h3>
                <div className="flex bg-slate-100 p-1 rounded-lg shrink-0">
                    {[
                        { key: 'employees' as const, label: '规模', activeText: 'text-blue-600' },
                        { key: 'shortage' as const, label: '缺工', activeText: 'text-rose-600' },
                        { key: 'turnover' as const, label: '流失', activeText: 'text-amber-600' },
                        { key: 'companies' as const, label: '企业', activeText: 'text-emerald-600' },
                    ].map(btn => (
                        <button
                            key={btn.key}
                            onClick={() => setMetric(btn.key)}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                metric === btn.key
                                    ? `bg-white ${btn.activeText} shadow-xs`
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            {btn.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={sortedData} margin={{ top: 5, right: 24, left: 32, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                        <XAxis type="number" domain={[0, 'auto']} hide />
                        <YAxis
                            dataKey="name"
                            type="category"
                            width={96}
                            tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <Tooltip
                            cursor={{ fill: GOV_AXIS_STYLE.cursorFill }}
                            contentStyle={GOV_TOOLTIP_STYLE}
                            itemStyle={{ color: config.color, fontWeight: 700 }}
                            formatter={(value: any) => [config.formatter(value as number), config.label]}
                            labelStyle={{ color: '#0F172A', fontWeight: 700, marginBottom: '4px' }}
                        />
                        <Bar
                            dataKey={config.key}
                            fill={config.color}
                            radius={[0, 4, 4, 0]}
                            barSize={20}
                            minPointSize={nonZeroBarMinSize}
                            background={{ fill: '#F1F5F9', radius: [0, 4, 4, 0] } as any}
                        >
                            {sortedData.map((_, index) => (
                                <Cell key={`cell-${index}`} fill={config.color} fillOpacity={Math.max(0.55, 1 - index * 0.05)} />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
