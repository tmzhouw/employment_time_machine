'use client';

import {
    ComposedChart,
    Area,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts';
import { useState, useEffect, useMemo } from 'react';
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
        <div style={GOV_TOOLTIP_STYLE} className="min-w-[186px]">
            <p className="font-bold text-slate-900 pb-1.5 mb-2 border-b border-slate-100 text-sm">
                {label} 用工监测
            </p>
            <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                        在岗职工数
                    </span>
                    <span className="gov-num font-bold text-slate-900">{totalVal.toLocaleString()} 人</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                        当月缺工数
                    </span>
                    <span className="gov-num font-bold text-rose-600">{shortageVal.toLocaleString()} 人</span>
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

    // 温和聚焦左轴区间，并生成严格等距的 5 档刻度（杜绝顶部刻度挤压，也不夸张微小波动）
    const { leftDomain, leftTicks } = useMemo(() => {
        if (!data || data.length === 0) {
            return { leftDomain: [0, 1000] as [number, number], leftTicks: [0, 250, 500, 750, 1000] };
        }
        const totals = data.map(d => Number(d.total) || 0).filter(v => v > 0);
        if (totals.length === 0) {
            return { leftDomain: [0, 1000] as [number, number], leftTicks: [0, 250, 500, 750, 1000] };
        }
        const minVal = Math.min(...totals);
        const maxVal = Math.max(...totals);
        const baseStep = maxVal >= 10000 ? 1500 : 200;
        const lower = Math.max(0, Math.floor((minVal * 0.9) / 1000) * 1000);
        const rawSpan = Math.max(maxVal * 1.05 - lower, baseStep * 4);
        const step = Math.ceil(rawSpan / 4 / 500) * 500 || 250;
        const upper = lower + step * 4;
        return {
            leftDomain: [lower, upper] as [number, number],
            leftTicks: [lower, lower + step, lower + step * 2, lower + step * 3, upper],
        };
    }, [data]);

    if (!data || data.length === 0) return <ChartLoadingSkeleton message="暂无月度趋势数据" />;
    if (!isMounted) return <ChartLoadingSkeleton />;

    const margin = isMobile
        ? { top: 10, right: 6, left: 0, bottom: 5 }
        : { top: 18, right: 24, left: 12, bottom: 5 };

    const formatCompact = (v: number) => {
        if (isMobile && v >= 10000) return `${(v / 10000).toFixed(1)}万`;
        return v.toLocaleString();
    };

    return (
        <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={margin}>
                <defs>
                    <linearGradient id="employmentAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                    </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                <XAxis
                    dataKey="month"
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    dy={8}
                    interval={isMobile ? 'preserveStartEnd' : 0}
                />
                <YAxis
                    yAxisId="left"
                    domain={leftDomain}
                    ticks={leftTicks}
                    axisLine={false}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    tickFormatter={formatCompact}
                    width={isMobile ? 46 : 64}
                    label={
                        isMobile
                            ? undefined
                            : {
                                  value: '在岗人数（人）',
                                  angle: -90,
                                  position: 'insideLeft',
                                  style: { fill: '#2563EB', fontSize: 12, fontWeight: 600 },
                              }
                    }
                />
                <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 'auto']}
                    axisLine={false}
                    tickLine={false}
                    tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                    tickCount={5}
                    tickFormatter={(v: number) => v.toLocaleString()}
                    width={isMobile ? 36 : 56}
                    label={
                        isMobile
                            ? undefined
                            : {
                                  value: '缺工人数（人）',
                                  angle: 90,
                                  position: 'insideRight',
                                  style: { fill: '#EF4444', fontSize: 12, fontWeight: 600 },
                              }
                    }
                />
                <Tooltip cursor={{ stroke: '#CBD5E1', strokeDasharray: '3 3' }} content={<CustomTooltip />} />
                <Legend
                    iconType="circle"
                    wrapperStyle={{ paddingTop: 8, fontSize: isMobile ? 12 : 13, color: '#475569' }}
                />
                <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="total"
                    name="在岗职工数"
                    stroke="#2563EB"
                    strokeWidth={isMobile ? 2.5 : 3}
                    fill="url(#employmentAreaFill)"
                    dot={{ r: isMobile ? 3 : 4, fill: '#2563EB', strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6 }}
                />
                <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="shortage"
                    name="当月缺工数"
                    stroke={GOV_CHART_COLORS.shortage}
                    strokeWidth={isMobile ? 2.5 : 3}
                    dot={{ r: isMobile ? 3 : 4, fill: GOV_CHART_COLORS.shortage, strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6 }}
                />
            </ComposedChart>
        </ResponsiveContainer>
    );
}
