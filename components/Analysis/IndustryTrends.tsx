'use client';

import { ResponsiveContainer, Treemap, Tooltip } from 'recharts';
import { IndustryStat } from '@/lib/data';
import { GOV_CHART_COLORS, GOV_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { PolicyBadge } from '@/components/ui/GovPrimitives';

interface IndustryTrendsProps {
    data: IndustryStat[];
}

const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
        const d = payload[0].payload;
        return (
            <div style={GOV_TOOLTIP_STYLE} className="min-w-[190px]">
                <div className="flex items-center gap-2 pb-1.5 mb-2 border-b border-slate-200">
                    <h3 className="font-bold text-slate-900 text-sm">{d.name}</h3>
                    <PolicyBadge industry={d.name} />
                </div>
                <div className="space-y-1 text-xs">
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>在岗规模</span>
                        <span className="gov-num font-bold text-slate-900">{d.totalEmployees?.toLocaleString()} 人</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>缺工人数</span>
                        <span className="gov-num font-bold text-rose-700">{d.shortageCount?.toLocaleString()} 人</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>缺工率</span>
                        <span className="gov-num font-semibold text-rose-700">{d.shortageRate?.toFixed(2)}%</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>月均流失率</span>
                        <span className="gov-num font-semibold text-amber-700">{d.turnoverRate?.toFixed(2)}%</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>监测企业数</span>
                        <span className="gov-num font-semibold text-[#1E3A5F]">{d.companyCount} 家</span>
                    </p>
                    <p className="flex justify-between gap-4 pt-1 border-t border-slate-100 text-slate-600">
                        <span>集聚乡镇</span>
                        <span className="font-semibold text-slate-800">{d.topTown}</span>
                    </p>
                </div>
            </div>
        );
    }
    return null;
};

const CustomizedContent = (props: any) => {
    const { x, y, width, height, name, turnoverRate, depth, index } = props;

    let fillColor: string = GOV_CHART_COLORS.severity.healthy;
    if (turnoverRate > 10) fillColor = GOV_CHART_COLORS.severity.critical;
    else if (turnoverRate > 5) fillColor = GOV_CHART_COLORS.severity.warning;
    else if (turnoverRate > 2.5) fillColor = GOV_CHART_COLORS.severity.normal;

    const clipId = `clip-industry-${index}`;
    const padding = 4;
    const maxChars = Math.floor((width - padding * 2) / 15);
    const displayName = name && name.length > maxChars ? name.slice(0, Math.max(maxChars, 2)) + '…' : name;

    return (
        <g>
            <defs>
                <clipPath id={clipId}>
                    <rect
                        x={x + padding}
                        y={y + padding}
                        width={Math.max(width - padding * 2, 0)}
                        height={Math.max(height - padding * 2, 0)}
                    />
                </clipPath>
            </defs>
            <rect
                x={x}
                y={y}
                width={width}
                height={height}
                style={{
                    fill: fillColor,
                    stroke: '#fff',
                    strokeWidth: 2 / (depth + 1e-10),
                    strokeOpacity: 1,
                }}
            />
            {width > 50 && height > 30 && (
                <text
                    x={x + width / 2}
                    y={y + height / 2 - (width > 75 && height > 50 ? 7 : 0)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#fff"
                    fontSize={14}
                    fontWeight="bold"
                    clipPath={`url(#${clipId})`}
                    style={{ pointerEvents: 'none' }}
                >
                    {displayName}
                </text>
            )}
            {width > 75 && height > 50 && (
                <text
                    x={x + width / 2}
                    y={y + height / 2 + 12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="rgba(255,255,255,0.9)"
                    fontSize={12}
                    fontWeight={500}
                    clipPath={`url(#${clipId})`}
                    style={{ pointerEvents: 'none' }}
                >
                    流失率 {turnoverRate?.toFixed(1)}%
                </text>
            )}
        </g>
    );
};

export function IndustryTrends({ data }: IndustryTrendsProps) {
    if (!data || data.length === 0) {
        return <div className="h-64 flex items-center justify-center text-slate-500 text-sm">暂无行业统计数据</div>;
    }

    const treeData = data.map(item => ({
        ...item,
        value: item.totalEmployees,
    }));

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 p-5 md:p-6 flex flex-col h-[500px]">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 flex-shrink-0">
                <div>
                    <h3 className="text-base md:text-lg font-bold text-slate-900">重点行业用工体量与稳岗状态</h3>
                    <p className="text-xs text-slate-600 mt-0.5">矩形面积代表行业在岗总人数，色阶反映人员流动水平</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.severity.healthy }} />
                        稳定 (&le;2.5%)
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.severity.normal }} />
                        适中 (2.5–5%)
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.severity.warning }} />
                        偏高 (5–10%)
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.severity.critical }} />
                        高流动 (&gt;10%)
                    </span>
                </div>
            </div>
            <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <Treemap
                        data={treeData}
                        dataKey="value"
                        aspectRatio={4 / 3}
                        stroke="#fff"
                        fill={GOV_CHART_COLORS.employment}
                        content={<CustomizedContent />}
                    >
                        <Tooltip content={<CustomTooltip />} />
                    </Treemap>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
