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
import { TownStat } from '@/lib/data';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, nonZeroBarMinSize } from '@/lib/chart-theme';

interface TownRankingProps {
    data: TownStat[];
}

export function TownRanking({ data }: TownRankingProps) {
    const [metric, setMetric] = useState<'employees' | 'shortage' | 'turnover'>('employees');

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
                    formatter: (val: number) => `${Number(val).toFixed(2)}%`,
                };
            case 'turnover':
                return {
                    key: 'turnoverRate',
                    label: '流失率',
                    color: GOV_CHART_COLORS.turnover,
                    formatter: (val: number) => `${Number(val).toFixed(2)}%`,
                };
        }
    };

    const config = getMetricConfig();

    const sortedData = [...data]
        .filter(item => item.name !== '其他乡镇' && item.name !== '其他' && item.name !== '未知')
        .sort((a, b) => (b as any)[config.key] - (a as any)[config.key])
        .slice(0, 10);

    return (
        <div className="h-[500px] w-full bg-white rounded-xl shadow-xs border border-slate-200/90 p-5 md:p-6 flex flex-col">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base md:text-lg font-bold text-slate-900 whitespace-nowrap">乡镇排行 (Top 10)</h3>

                <div className="flex bg-slate-100 p-1 rounded-lg shrink-0">
                    <button
                        onClick={() => setMetric('employees')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            metric === 'employees'
                                ? 'bg-white text-blue-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        规模
                    </button>
                    <button
                        onClick={() => setMetric('shortage')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            metric === 'shortage'
                                ? 'bg-white text-rose-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        缺工率
                    </button>
                    <button
                        onClick={() => setMetric('turnover')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            metric === 'turnover'
                                ? 'bg-white text-amber-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        流失率
                    </button>
                </div>
            </div>

            <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={sortedData} margin={{ top: 5, right: 24, left: 24, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                        <XAxis type="number" domain={[0, 'auto']} hide />
                        <YAxis
                            dataKey="name"
                            type="category"
                            width={68}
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
                                <Cell key={`cell-${index}`} fill={config.color} fillOpacity={Math.max(0.55, 1 - index * 0.04)} />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
