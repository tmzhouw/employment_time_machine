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
import { useState, useEffect, useMemo } from 'react';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { ChartLoadingSkeleton, PolicyBadge } from '@/components/ui/GovPrimitives';

interface BarChartSectionProps {
    data: any[];
    color?: string;
    /** Color for shortage segment */
    shortageColor?: string;
    /** Whether to show stacked shortage bars */
    showShortage?: boolean;
}

export function BarChartSection({
    data,
    color = GOV_CHART_COLORS.employment,
    shortageColor = GOV_CHART_COLORS.shortage,
    showShortage = false,
}: BarChartSectionProps) {
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Compute chart data with amplified shortage for visibility
    const { chartData } = useMemo(() => {
        if (!data || data.length === 0 || !showShortage) {
            return { chartData: data };
        }

        const maxValue = Math.max(...data.map(d => d.value || 0));
        const maxShortage = Math.max(...data.map(d => d.shortage || 0));
        const factor = maxShortage > 0 ? (maxValue * 0.2) / maxShortage : 1;

        const scaled = data.map(d => ({
            ...d,
            shortage_scaled: Math.round((d.shortage || 0) * factor),
            shortage_real: d.shortage || 0,
        }));

        return { chartData: scaled };
    }, [data, showShortage]);

    if (!data || data.length === 0) return <ChartLoadingSkeleton message="暂无分布统计数据" />;
    if (!isMounted) return <ChartLoadingSkeleton />;

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            const employmentPayload = payload.find((p: any) => p.dataKey === 'value');
            const shortagePayload = payload.find((p: any) => p.dataKey === 'shortage_scaled');

            return (
                <div style={GOV_TOOLTIP_STYLE} className="min-w-[172px]">
                    <div className="flex items-center gap-2 pb-1.5 mb-2 border-b border-slate-200">
                        <span className="font-bold text-slate-900 text-sm">{label}</span>
                        <PolicyBadge industry={label} />
                    </div>
                    {employmentPayload && (
                        <div className="flex items-center justify-between gap-4 mb-1 text-xs">
                            <span className="flex items-center gap-1.5 text-slate-600">
                                <span className="w-2.5 h-2.5 rounded-xs flex-shrink-0" style={{ backgroundColor: color }} />
                                在岗用工
                            </span>
                            <span className="gov-num font-bold text-slate-900">
                                {(employmentPayload.value || 0).toLocaleString()} 人
                            </span>
                        </div>
                    )}
                    {showShortage && shortagePayload && (
                        <div className="flex items-center justify-between gap-4 text-xs">
                            <span className="flex items-center gap-1.5 text-slate-600">
                                <span className="w-2.5 h-2.5 rounded-xs flex-shrink-0" style={{ backgroundColor: shortageColor }} />
                                缺工人数
                            </span>
                            <span className="gov-num font-bold" style={{ color: shortageColor }}>
                                {(payload[0]?.payload?.shortage_real || 0).toLocaleString()} 人
                            </span>
                        </div>
                    )}
                </div>
            );
        }
        return null;
    };

    return (
        <div className="w-full h-full flex flex-col">
            <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        data={chartData}
                        layout="vertical"
                        margin={{ top: 4, right: 24, left: 28, bottom: 4 }}
                        barCategoryGap="24%"
                    >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                        <XAxis type="number" hide />
                        <YAxis
                            dataKey="name"
                            type="category"
                            tickLine={false}
                            axisLine={false}
                            width={98}
                            tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                        />
                        <Tooltip cursor={{ fill: GOV_AXIS_STYLE.cursorFill }} content={<CustomTooltip />} />
                        <Bar
                            dataKey="value"
                            name="在岗人数"
                            fill={color}
                            stackId={showShortage ? 'stack' : undefined}
                            radius={showShortage ? [0, 0, 0, 0] : [0, 4, 4, 0]}
                            barSize={showShortage ? 20 : 18}
                        />
                        {showShortage && (
                            <Bar
                                dataKey="shortage_scaled"
                                name="缺工人数"
                                fill={shortageColor}
                                stackId="stack"
                                radius={[0, 4, 4, 0]}
                                barSize={20}
                            />
                        )}
                    </BarChart>
                </ResponsiveContainer>
            </div>
            {showShortage && (
                <div className="flex items-center justify-center gap-5 text-xs mt-1.5 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: color }} />
                        <span className="text-slate-700 font-medium">在岗用工规模</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: shortageColor }} />
                        <span className="text-slate-700 font-medium">
                            紧缺人数 <span className="text-slate-500 font-normal">（示意图例已按比例增强）</span>
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
