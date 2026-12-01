'use client';

import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts';
import { useState, useEffect } from 'react';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, computeBalancedStockAxis } from '@/lib/chart-theme';
import { ChartLoadingSkeleton } from '@/components/ui/GovPrimitives';

export function ChartSection({ data }: { data: any[] }) {
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    if (!data || data.length === 0) return <ChartLoadingSkeleton message="暂无趋势数据" />;
    if (!isMounted) return <ChartLoadingSkeleton />;

    const leftScale = computeBalancedStockAxis(data.map((d) => d.total));

    return (
        <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 28, left: 16, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                <XAxis
                    dataKey="month"
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tick={GOV_AXIS_STYLE.tick}
                />
                <YAxis yAxisId="left" domain={leftScale.domain} ticks={leftScale.ticks} allowDecimals={false} tickLine={false} axisLine={false} tick={GOV_AXIS_STYLE.tick} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 'auto']} allowDecimals={false} tickLine={false} axisLine={false} tick={GOV_AXIS_STYLE.tick} />
                <Tooltip contentStyle={GOV_TOOLTIP_STYLE} />
                <Legend iconType="circle" />
                <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="total"
                    name="在岗职工总数"
                    stroke={GOV_CHART_COLORS.employment}
                    strokeWidth={3}
                    activeDot={{ r: 6 }}
                    dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: GOV_CHART_COLORS.employment }}
                />
                <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="shortage"
                    name="缺工人数"
                    stroke={GOV_CHART_COLORS.shortage}
                    strokeWidth={2.5}
                    strokeDasharray="5 5"
                />
            </LineChart>
        </ResponsiveContainer>
    );
}
