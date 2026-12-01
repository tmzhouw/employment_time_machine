'use client';

import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from 'recharts';
import { useState, useEffect } from 'react';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, nonZeroBarMinSize } from '@/lib/chart-theme';
import { ChartLoadingSkeleton, PolicyBadge } from '@/components/ui/GovPrimitives';

interface BarChartSectionProps {
    data: any[];
    color?: string;
    shortageColor?: string;
    showShortage?: boolean;
}

export function BarChartSection({
    data,
    color = GOV_CHART_COLORS.employment,
    showShortage = false,
}: BarChartSectionProps) {
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    if (!data || data.length === 0) return <ChartLoadingSkeleton message="暂无分布统计数据" />;

    // 当同时展示在岗与缺工时，采用「真实比例条形 + 右侧双指标对齐直显」，杜绝人为放大缺工段造成的比例误导
    if (showShortage) {
        const maxVal = Math.max(...data.map(d => Number(d.value) || 0), 1);

        return (
            <div className="w-full h-full flex flex-col justify-between gap-2.5 py-1">
                {data.map((item, idx) => {
                    const emp = Number(item.value) || 0;
                    const short = Number(item.shortage) || 0;
                    const widthPct = emp > 0 ? Math.max(4, Math.round((emp / maxVal) * 100)) : 0;

                    return (
                        <div key={item.name || idx} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs md:text-sm">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="gov-num w-5 h-5 rounded bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                                        {idx + 1}
                                    </span>
                                    <span className="font-semibold text-slate-800 truncate">{item.name}</span>
                                    <PolicyBadge industry={item.name} />
                                </div>

                                <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                                    <span className="gov-num font-bold text-slate-900">
                                        {emp.toLocaleString()}
                                        <span className="text-xs font-normal text-slate-500 ml-0.5">人</span>
                                    </span>
                                    <span
                                        className={`gov-num inline-flex items-center justify-center min-w-[66px] px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                            short > 0
                                                ? 'bg-orange-50 text-orange-700 border-orange-200/80'
                                                : 'bg-slate-50 text-slate-500 border-slate-200/70'
                                        }`}
                                    >
                                        {short > 0 ? `缺 ${short.toLocaleString()} 人` : '无缺口'}
                                    </span>
                                </div>
                            </div>

                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{ width: `${widthPct}%`, backgroundColor: color }}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    }

    if (!isMounted) return <ChartLoadingSkeleton />;

    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 24, bottom: 4 }}
                barCategoryGap="24%"
            >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                <XAxis type="number" domain={[0, 'auto']} allowDecimals={false} hide />
                <YAxis
                    dataKey="name"
                    type="category"
                    tickLine={false}
                    axisLine={false}
                    width={96}
                    tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }}
                />
                <Tooltip cursor={{ fill: GOV_AXIS_STYLE.cursorFill }} contentStyle={GOV_TOOLTIP_STYLE} />
                <Bar dataKey="value" name="在岗人数" fill={color} radius={[0, 4, 4, 0]} barSize={18} minPointSize={nonZeroBarMinSize} />
            </BarChart>
        </ResponsiveContainer>
    );
}
