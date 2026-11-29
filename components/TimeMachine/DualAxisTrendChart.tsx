'use client';

import {
    ComposedChart,
    Line,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts';
import { useState, useEffect } from 'react';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { ChartLoadingSkeleton } from '@/components/ui/GovPrimitives';

interface DualAxisTrendChartProps {
    data: {
        month: string;
        total: number;
        shortage: number;
    }[];
}

function CustomTooltip({ active, payload, label }: any) {
    if (!active || !payload || !payload.length) return null;

    const totalItem = payload.find((p: any) => p.dataKey === 'total');
    const shortageItem = payload.find((p: any) => p.dataKey === 'shortage');
    const totalVal = Number(totalItem?.value || 0);
    const shortageVal = Number(shortageItem?.value || 0);
    const shortageRate = totalVal > 0 ? ((shortageVal / (totalVal + shortageVal)) * 100).toFixed(2) : '0.00';

    return (
        <div style={GOV_TOOLTIP_STYLE} className="min-w-[180px]">
            <p className="font-bold text-slate-900 pb-1.5 mb-2 border-b border-slate-200 text-sm">
                {label} 用工监测
            </p>
            <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.employment }} />
                        在岗职工数
                    </span>
                    <span className="gov-num font-bold text-slate-900">{totalVal.toLocaleString()} 人</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: GOV_CHART_COLORS.shortage }} />
                        当月缺工数
                    </span>
                    <span className="gov-num font-bold text-rose-700">{shortageVal.toLocaleString()} 人</span>
                </div>
                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 text-slate-500">
                    <span>当月缺工率</span>
                    <span className="gov-num font-semibold text-slate-700">{shortageRate}%</span>
                </div>
            </div>
        </div>
    );
}

export function DualAxisTrendChart({ data }: DualAxisTrendChartProps) {
    const [isMounted, setIsMounted] = useState(false);
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        setIsMounted(true);
        const check = () => setIsMobile(window.innerWidth < 640);
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);

    if (!data || data.length === 0) return <ChartLoadingSkeleton message="暂无月度趋势数据" />;
    if (!isMounted) return <ChartLoadingSkeleton />;

    const margin = isMobile
        ? { top: 10, right: 8, left: 0, bottom: 5 }
        : { top: 20, right: 28, left: 16, bottom: 5 };

    const formatCompact = (v: number) => {
        if (isMobile && v >= 10000) return `${(v / 10000).toFixed(1)}万`;
        return v.toLocaleString();
    };

    return (
        <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={margin}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                <XAxis
                    dataKey="month"
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    dy={8}
                    interval={isMobile ? 1 : 0}
                />
                <YAxis
                    yAxisId="left"
                    axisLine={false}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    tickCount={isMobile ? 4 : 6}
                    tickFormatter={formatCompact}
                    width={isMobile ? 44 : 64}
                    label={
                        isMobile
                            ? undefined
                            : {
                                  value: '在岗人数（人）',
                                  angle: -90,
                                  position: 'insideLeft',
                                  style: { fill: '#334155', fontSize: 12, fontWeight: 600 },
                              }
                    }
                />
                <YAxis
                    yAxisId="right"
                    orientation="right"
                    axisLine={false}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    tickCount={isMobile ? 4 : 6}
                    tickFormatter={(v: number) => v.toLocaleString()}
                    width={isMobile ? 38 : 60}
                    label={
                        isMobile
                            ? undefined
                            : {
                                  value: '缺工人数（人）',
                                  angle: 90,
                                  position: 'insideRight',
                                  style: { fill: '#B91C1C', fontSize: 12, fontWeight: 600 },
                              }
                    }
                />
                <Tooltip cursor={{ fill: GOV_AXIS_STYLE.cursorFill }} content={<CustomTooltip />} />
                <Legend
                    iconType="circle"
                    wrapperStyle={{ paddingTop: 8, fontSize: isMobile ? 12 : 13, color: '#334155' }}
                />
                <Bar
                    yAxisId="left"
                    dataKey="total"
                    name="在岗职工数"
                    barSize={isMobile ? 16 : 28}
                    fill={GOV_CHART_COLORS.employment}
                    radius={[4, 4, 0, 0]}
                />
                <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="shortage"
                    name="缺工人数"
                    stroke={GOV_CHART_COLORS.shortage}
                    strokeWidth={isMobile ? 2.2 : 3}
                    dot={{ r: isMobile ? 3 : 4, fill: GOV_CHART_COLORS.shortage, strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6 }}
                />
            </ComposedChart>
        </ResponsiveContainer>
    );
}
