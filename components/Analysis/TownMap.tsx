'use client';

import { ResponsiveContainer, Treemap, Tooltip } from 'recharts';
import { TownStat } from '@/lib/data';
import { GOV_CHART_COLORS, GOV_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { PolicyBadge } from '@/components/ui/GovPrimitives';

interface TownMapProps {
    data: TownStat[];
}

const HEALTHY_BLUE_STEPS = ['#1D4ED8', '#2563EB', '#0284C7', '#3B82F6', '#0EA5E9', '#0369A1', '#38BDF8'];

const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
            <div style={GOV_TOOLTIP_STYLE} className="min-w-[184px]">
                <h3 className="font-bold text-slate-900 pb-1.5 mb-2 border-b border-slate-100 text-sm">
                    {data.name}
                </h3>
                <div className="space-y-1 text-xs">
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>在岗人数</span>
                        <span className="gov-num font-bold text-slate-900">{data.totalEmployees?.toLocaleString()} 人</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>缺工人数</span>
                        <span className="gov-num font-bold text-rose-600">{data.shortageCount?.toLocaleString()} 人</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>缺工率</span>
                        <span className="gov-num font-bold text-amber-600">{data.shortageRate}%</span>
                    </p>
                    <p className="flex justify-between gap-4 text-slate-600">
                        <span>流失率</span>
                        <span className="gov-num font-semibold text-slate-800">{data.turnoverRate}%</span>
                    </p>
                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100 text-slate-600">
                        <span>主导产业</span>
                        <span className="flex items-center gap-1 font-semibold text-blue-600">
                            {data.topIndustry}
                            <PolicyBadge industry={data.topIndustry} />
                        </span>
                    </div>
                </div>
            </div>
        );
    }
    return null;
};

const CustomizedContent = (props: any) => {
    const { depth, x, y, width, height, index, name, shortageRate } = props;

    let fillColor: string = HEALTHY_BLUE_STEPS[(index || 0) % HEALTHY_BLUE_STEPS.length];
    if (shortageRate > 15) fillColor = GOV_CHART_COLORS.severity.critical;
    else if (shortageRate > 5) fillColor = GOV_CHART_COLORS.severity.warning;

    return (
        <g>
            <rect
                x={x}
                y={y}
                width={width}
                height={height}
                rx={4}
                ry={4}
                style={{
                    fill: fillColor,
                    stroke: '#ffffff',
                    strokeWidth: 2.5 / (depth + 1e-10),
                    strokeOpacity: 1,
                }}
            />
            {width > 42 && height > 24 && (
                <text
                    x={x + width / 2}
                    y={y + height / 2 - (width > 80 && height > 52 ? 6 : 0)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#ffffff"
                    fontSize={13}
                    fontWeight="bold"
                    style={{ pointerEvents: 'none', textShadow: '0 1px 2px rgba(15, 23, 42, 0.25)' }}
                >
                    {name}
                </text>
            )}
            {width > 80 && height > 52 && (
                <text
                    x={x + width / 2}
                    y={y + height / 2 + 12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="rgba(255,255,255,0.92)"
                    fontSize={11}
                    style={{ pointerEvents: 'none', textShadow: '0 1px 2px rgba(15, 23, 42, 0.2)' }}
                >
                    缺工率 {shortageRate}%
                </text>
            )}
        </g>
    );
};

export function TownMap({ data }: TownMapProps) {
    if (!data || data.length === 0) {
        return <div className="h-64 flex items-center justify-center text-slate-500 text-sm">暂无区域分布数据</div>;
    }

    const treeData = [...data]
        .filter(item => item.name !== '其他乡镇' && item.name !== '其他' && item.name !== '未知')
        .sort((a, b) => b.totalEmployees - a.totalEmployees)
        .map(item => ({
            ...item,
            value: item.totalEmployees,
        }));

    return (
        <div className="h-[500px] w-full bg-white rounded-xl shadow-xs border border-slate-100 p-5 md:p-6 flex flex-col">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                    <h3 className="text-base md:text-lg font-bold text-slate-900">各乡镇用工规模与缺口强度全景</h3>
                    <p className="text-xs text-slate-500 mt-0.5">矩形面积代表在岗职工规模，色相区分供需平稳与紧缺预警</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                        平稳 (&le;5%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                        关注 (5–15%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                        紧缺 (&gt;15%)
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
