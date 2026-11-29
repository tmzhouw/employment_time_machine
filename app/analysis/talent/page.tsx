'use client';

import {
    PieChart,
    Pie,
    Cell,
    Tooltip as RechartsTooltip,
    Legend,
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
} from 'recharts';
import { IndustryStat } from '@/lib/data';
import { Users, Wrench, Briefcase, AlertCircle, UserPlus } from 'lucide-react';
import { useState, useEffect } from 'react';
import { fetchIndustryStatsAction } from '@/app/actions';
import { IndustryDetailModal } from '@/components/Analysis/IndustryDetailModal';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { GovModuleHeader, PolicyBadge, ChartUnitBadge, ChartLoadingSkeleton } from '@/components/ui/GovPrimitives';

const COLORS = GOV_CHART_COLORS.talent;

export default function TalentAnalysisPage() {
    const [stats, setStats] = useState<IndustryStat[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedIndustry, setSelectedIndustry] = useState<string | null>(null);

    useEffect(() => {
        async function load() {
            try {
                const data = await fetchIndustryStatsAction();
                setStats(data);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    if (loading) {
        return (
            <div className="h-96">
                <ChartLoadingSkeleton message="正在加载全市人才需求结构数据…" />
            </div>
        );
    }

    const totalStructure = stats.reduce(
        (acc, curr) => ({
            general: acc.general + (curr.talentStructure?.general || 0),
            tech: acc.tech + (curr.talentStructure?.tech || 0),
            mgmt: acc.mgmt + (curr.talentStructure?.mgmt || 0),
            shortage: acc.shortage + curr.shortageCount,
        }),
        { general: 0, tech: 0, mgmt: 0, shortage: 0 }
    );

    const pieData = [
        { name: '普工/操作工', value: totalStructure.general, color: COLORS.general },
        { name: '技能人才（技工）', value: totalStructure.tech, color: COLORS.tech },
        { name: '管理/销售岗位', value: totalStructure.mgmt, color: COLORS.mgmt },
    ];

    const barData = [...stats]
        .sort((a, b) => b.shortageCount - a.shortageCount)
        .slice(0, 8)
        .map(s => ({
            name: s.name,
            general: s.talentStructure?.general || 0,
            tech: s.talentStructure?.tech || 0,
            mgmt: s.talentStructure?.mgmt || 0,
        }));

    return (
        <div className="space-y-5 md:space-y-6 animate-in">
            <GovModuleHeader
                icon={UserPlus}
                title="全市紧缺人才与工种需求结构"
                description="基于重点企业填报的普工、技工及管理销售紧缺明细，支撑产教融合与定向招工培训决策"
                unitNote="单位：人 | 按岗位大类汇总"
            />

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                <TalentKpiCard
                    title="全市紧缺总人数"
                    value={totalStructure.shortage}
                    icon={AlertCircle}
                    badgeClass="bg-rose-50 text-rose-600 border-rose-100"
                    iconClass="bg-rose-50 text-rose-500"
                />
                <TalentKpiCard
                    title="普工/操作工需求"
                    value={totalStructure.general}
                    sub={
                        totalStructure.shortage > 0
                            ? `${((totalStructure.general / totalStructure.shortage) * 100).toFixed(1)}%`
                            : '0%'
                    }
                    icon={Users}
                    badgeClass="bg-blue-50 text-blue-600 border-blue-100"
                    iconClass="bg-blue-50 text-blue-600"
                />
                <TalentKpiCard
                    title="技能人才（技工）"
                    value={totalStructure.tech}
                    sub={
                        totalStructure.shortage > 0
                            ? `${((totalStructure.tech / totalStructure.shortage) * 100).toFixed(1)}%`
                            : '0%'
                    }
                    icon={Wrench}
                    badgeClass="bg-sky-50 text-sky-600 border-sky-100"
                    iconClass="bg-sky-50 text-sky-600"
                />
                <TalentKpiCard
                    title="管理/销售岗位"
                    value={totalStructure.mgmt}
                    sub={
                        totalStructure.shortage > 0
                            ? `${((totalStructure.mgmt / totalStructure.shortage) * 100).toFixed(1)}%`
                            : '0%'
                    }
                    icon={Briefcase}
                    badgeClass="bg-emerald-50 text-emerald-600 border-emerald-100"
                    iconClass="bg-emerald-50 text-emerald-600"
                />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                {/* Pie Chart */}
                <div className="bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-200/90">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base md:text-lg font-bold text-slate-900">紧缺岗位类型占比</h3>
                        <ChartUnitBadge text="单位：人" />
                    </div>
                    <div className="h-[300px] flex items-center justify-center">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={58}
                                    outerRadius={96}
                                    paddingAngle={2}
                                    dataKey="value"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    contentStyle={GOV_TOOLTIP_STYLE}
                                    formatter={(value: any) => [`${(value || 0).toLocaleString()} 人`, '紧缺需求']}
                                />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Stacked Bar Chart */}
                <div className="lg:col-span-2 bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-200/90">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base md:text-lg font-bold text-slate-900">重点行业紧缺工种构成（前八）</h3>
                        <ChartUnitBadge text="单位：人" />
                    </div>
                    <div className="h-[300px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={barData} layout="vertical" margin={{ left: 20, right: 20, bottom: 10 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                <XAxis type="number" tick={GOV_AXIS_STYLE.tick} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                                <YAxis
                                    dataKey="name"
                                    type="category"
                                    width={98}
                                    tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                                    axisLine={false}
                                    tickLine={false}
                                />
                                <RechartsTooltip cursor={{ fill: GOV_AXIS_STYLE.cursorFill }} contentStyle={GOV_TOOLTIP_STYLE} />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                <Bar dataKey="general" name="普工/操作工" stackId="a" fill={COLORS.general} barSize={20} />
                                <Bar dataKey="tech" name="技能人才（技工）" stackId="a" fill={COLORS.tech} barSize={20} />
                                <Bar dataKey="mgmt" name="管理/销售" stackId="a" fill={COLORS.mgmt} radius={[0, 4, 4, 0]} barSize={20} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Detailed Table */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                    <div>
                        <h3 className="text-base md:text-lg font-bold text-slate-900">分行业紧缺工种需求明细表</h3>
                        <p className="text-xs text-slate-600 mt-0.5">点击任意行业行可查看该行业重点缺工企业名单</p>
                    </div>
                    <ChartUnitBadge text="单位：人 / %" />
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-semibold">
                            <tr>
                                <th className="px-5 py-3.5">行业名称</th>
                                <th className="px-4 py-3.5 text-right">紧缺总数</th>
                                <th className="px-4 py-3.5 text-right">普工需求</th>
                                <th className="px-4 py-3.5 text-right">技工需求</th>
                                <th className="px-4 py-3.5 text-right">管理/销售</th>
                                <th className="px-5 py-3.5 text-right">技工紧缺占比</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {stats.map(row => (
                                <tr
                                    key={row.name}
                                    className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                                    onClick={() => setSelectedIndustry(row.name)}
                                >
                                    <td className="px-5 py-3.5 font-semibold text-blue-600">
                                        <div className="flex items-center gap-2">
                                            <span className="hover:underline">{row.name}</span>
                                            <PolicyBadge industry={row.name} />
                                        </div>
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right font-bold text-slate-900">
                                        {row.shortageCount.toLocaleString()}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right text-blue-600 font-semibold">
                                        {(row.talentStructure?.general || 0).toLocaleString()}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right text-sky-600 font-semibold">
                                        {(row.talentStructure?.tech || 0).toLocaleString()}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right text-emerald-600 font-medium">
                                        {(row.talentStructure?.mgmt || 0).toLocaleString()}
                                    </td>
                                    <td className="gov-num px-5 py-3.5 text-right text-slate-900 font-semibold">
                                        {row.shortageCount > 0
                                            ? `${(((row.talentStructure?.tech || 0) / row.shortageCount) * 100).toFixed(1)}%`
                                            : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {selectedIndustry && (
                <IndustryDetailModal
                    industryName={selectedIndustry}
                    onClose={() => setSelectedIndustry(null)}
                />
            )}
        </div>
    );
}

function TalentKpiCard({ title, value, sub, icon: Icon, badgeClass, iconClass }: any) {
    return (
        <div className="bg-white p-4 md:p-5 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between gap-2">
            <div>
                <p className="text-slate-500 text-xs md:text-sm font-medium mb-1">{title}</p>
                <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="gov-num text-xl md:text-2xl font-bold text-slate-900">
                        {value.toLocaleString()}
                        <span className="text-xs font-normal text-slate-400 ml-1">人</span>
                    </span>
                    {sub && (
                        <span className={`gov-num text-xs font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                            {sub}
                        </span>
                    )}
                </div>
            </div>
            <div className={`p-2.5 rounded-xl shrink-0 ${iconClass}`}>
                <Icon className="w-5 h-5" />
            </div>
        </div>
    );
}
