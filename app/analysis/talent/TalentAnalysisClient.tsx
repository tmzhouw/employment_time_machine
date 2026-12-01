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
import { Users, Wrench, Briefcase, AlertCircle, UserPlus, Banknote, ClipboardList } from 'lucide-react';
import { useState, useMemo } from 'react';
import { IndustryDetailModal } from '@/components/Analysis/IndustryDetailModal';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, nonZeroBarMinSize } from '@/lib/chart-theme';
import { GovModuleHeader, PolicyBadge, ChartUnitBadge } from '@/components/ui/GovPrimitives';

const COLORS = GOV_CHART_COLORS.talent;

export default function TalentAnalysisClient({ initialStats }: { initialStats: IndustryStat[] }) {
    const [selectedIndustry, setSelectedIndustry] = useState<string | null>(null);

    const { totalStructure, pieData, barData, salaryChartData, plannedChartData } = useMemo(() => {
        const totals = initialStats.reduce(
            (acc, curr) => ({
                general: acc.general + (curr.talentStructure?.general || 0),
                tech: acc.tech + (curr.talentStructure?.tech || 0),
                mgmt: acc.mgmt + (curr.talentStructure?.mgmt || 0),
                shortage: acc.shortage + curr.shortageCount,
                planned: acc.planned + (curr.plannedRecruitment || 0),
            }),
            { general: 0, tech: 0, mgmt: 0, shortage: 0, planned: 0 }
        );

        const pie = [
            { name: '普工/操作工', value: totals.general, color: COLORS.general },
            { name: '技能人才（技工）', value: totals.tech, color: COLORS.tech },
            { name: '管理/销售岗位', value: totals.mgmt, color: COLORS.mgmt },
        ];

        const bar = [...initialStats]
            .sort((a, b) => b.shortageCount - a.shortageCount)
            .slice(0, 8)
            .map((s) => ({
                name: s.name,
                general: s.talentStructure?.general || 0,
                tech: s.talentStructure?.tech || 0,
                mgmt: s.talentStructure?.mgmt || 0,
            }));

        const salary = initialStats
            .filter((s) => s.salaryGeneralAvg > 0 || s.salaryTechAvg > 0 || s.salaryMgmtAvg > 0)
            .map((s) => ({
                name: s.name,
                普工月薪: s.salaryGeneralAvg || 0,
                技工月薪: s.salaryTechAvg || 0,
                管理岗月薪: s.salaryMgmtAvg || 0,
            }));

        const planned = [...initialStats]
            .filter((s) => (s.plannedRecruitment || 0) > 0)
            .sort((a, b) => b.plannedRecruitment - a.plannedRecruitment)
            .slice(0, 8)
            .map((s) => ({
                name: s.name,
                计划招募: s.plannedRecruitment,
            }));

        return {
            totalStructure: totals,
            pieData: pie,
            barData: bar,
            salaryChartData: salary,
            plannedChartData: planned,
        };
    }, [initialStats]);

    return (
        <div className="space-y-5 md:space-y-6 animate-in">
            <GovModuleHeader
                icon={UserPlus}
                title="全市紧缺人才、薪酬竞争力与用工需求"
                description="基于重点企业填报的紧缺工种明细、各岗位综合月薪与近期急需招募计划，支撑产教融合与精准招工决策"
                unitNote="单位：人 / 元/月"
            />

            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4">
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
                <TalentKpiCard
                    title="近期急需计划招募"
                    value={totalStructure.planned}
                    sub="企业直报计划"
                    icon={ClipboardList}
                    badgeClass="bg-amber-50 text-amber-700 border-amber-200"
                    iconClass="bg-amber-50 text-amber-600"
                />
            </div>

            {/* 紧缺结构图表 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                <div className="bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-100">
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
                                    isAnimationActive={false}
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

                <div className="lg:col-span-2 bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-100">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base md:text-lg font-bold text-slate-900">重点行业紧缺工种构成（前八）</h3>
                        <ChartUnitBadge text="单位：人" />
                    </div>
                    <div className="h-[300px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={barData} layout="vertical" margin={{ left: 20, right: 20, bottom: 10 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                <XAxis type="number" domain={[0, 'auto']} allowDecimals={false} tick={GOV_AXIS_STYLE.tick} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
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

            {/* 分行业重点工种综合月薪对比 + 近期急需计划招募人数 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                <div className="lg:col-span-2 bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div>
                            <h3 className="text-base md:text-lg font-bold text-slate-900 flex items-center gap-2">
                                <Banknote className="w-5 h-5 text-blue-600" />
                                分行业重点工种综合月薪对比
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                计算均值时已严格剔除 0 元及未填报样本，确保真实反映企业市场薪酬水平
                            </p>
                        </div>
                        <ChartUnitBadge text="单位：元/月" />
                    </div>

                    {salaryChartData.length > 0 ? (
                        <div className="space-y-3">
                            {salaryChartData.length < 3 && (
                                <div className="text-xs bg-blue-50/80 border border-blue-100 text-blue-800 px-3.5 py-2 rounded-lg">
                                    提示：当前统计周期有 <span className="font-bold">{salaryChartData.length}</span> 个行业填报了有效薪资样本，其余行业未填报样本已自动剔除。
                                </div>
                            )}
                            <div className="h-[260px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={salaryChartData} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                        <XAxis
                                            dataKey="name"
                                            tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }}
                                            axisLine={{ stroke: '#CBD5E1' }}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            domain={[0, 'auto']}
                                            allowDecimals={false}
                                            tick={GOV_AXIS_STYLE.tick}
                                            axisLine={false}
                                            tickLine={false}
                                            tickFormatter={(v) => `¥${v}`}
                                        />
                                        <RechartsTooltip
                                            cursor={{ fill: GOV_AXIS_STYLE.cursorFill }}
                                            contentStyle={GOV_TOOLTIP_STYLE}
                                            formatter={(value: any, name: any) => [
                                                value > 0 ? `¥${Number(value).toLocaleString()} / 月` : '暂无样本',
                                                name,
                                            ]}
                                        />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Bar dataKey="普工月薪" fill="#3B82F6" radius={[4, 4, 0, 0]} maxBarSize={32} minPointSize={nonZeroBarMinSize} />
                                        <Bar dataKey="技工月薪" fill="#0EA5E9" radius={[4, 4, 0, 0]} maxBarSize={32} minPointSize={nonZeroBarMinSize} />
                                        <Bar dataKey="管理岗月薪" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={32} minPointSize={nonZeroBarMinSize} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    ) : (
                        <div className="h-[260px] flex flex-col items-center justify-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200 px-6 text-center">
                            <Banknote className="w-8 h-8 text-blue-400 mb-2" />
                            <p className="text-sm font-semibold text-slate-700">当前周期薪酬样本持续采集中</p>
                            <p className="text-xs text-slate-500 mt-1 max-w-md">
                                平台在计算行业均值时严格剔除 0 元与空白样本；随着企业直报端完善薪资填报，系统将自动渲染各行业薪酬对比柱状图。
                            </p>
                        </div>
                    )}
                </div>

                {/* 近期急需计划招募人数分布 */}
                <div className="bg-white p-5 md:p-6 rounded-xl shadow-xs border border-slate-100">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base md:text-lg font-bold text-slate-900">分行业计划招募人数</h3>
                        <ChartUnitBadge text="单位：人" />
                    </div>
                    {plannedChartData.length > 0 ? (
                        <div className="h-[280px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={plannedChartData} layout="vertical" margin={{ left: 12, right: 16, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                    <XAxis type="number" domain={[0, 'auto']} allowDecimals={false} tick={GOV_AXIS_STYLE.tick} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                                    <YAxis
                                        dataKey="name"
                                        type="category"
                                        width={92}
                                        tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <RechartsTooltip
                                        cursor={{ fill: GOV_AXIS_STYLE.cursorFill }}
                                        contentStyle={GOV_TOOLTIP_STYLE}
                                        formatter={(value: any) => [`${Number(value).toLocaleString()} 人`, '近期计划招募']}
                                    />
                                    <Bar dataKey="计划招募" fill="#F59E0B" radius={[0, 4, 4, 0]} barSize={18} minPointSize={nonZeroBarMinSize} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="h-[280px] flex items-center justify-center text-sm text-slate-400">
                            当前周期暂无计划招募明细
                        </div>
                    )}
                </div>
            </div>

            {/* Detailed Table */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base md:text-lg font-bold text-slate-900">分行业紧缺工种、计划招募与月薪明细表</h3>
                        <p className="text-xs text-slate-600 mt-0.5">点击任意行业行可查看该行业重点缺工企业名单</p>
                    </div>
                    <ChartUnitBadge text="单位：人 / 元/月 / %" />
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left whitespace-nowrap">
                        <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-semibold">
                            <tr>
                                <th className="px-5 py-3.5">行业名称</th>
                                <th className="px-4 py-3.5 text-right">紧缺总数</th>
                                <th className="px-4 py-3.5 text-right">近期计划招募</th>
                                <th className="px-4 py-3.5 text-right">普工需求</th>
                                <th className="px-4 py-3.5 text-right">技工需求</th>
                                <th className="px-4 py-3.5 text-right">管理/销售</th>
                                <th className="px-4 py-3.5 text-right">普工均薪</th>
                                <th className="px-4 py-3.5 text-right">技工均薪</th>
                                <th className="px-4 py-3.5 text-right">管理均薪</th>
                                <th className="px-5 py-3.5 text-right">技工紧缺占比</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {initialStats.map((row) => (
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
                                    <td className="gov-num px-4 py-3.5 text-right font-bold text-amber-600">
                                        {(row.plannedRecruitment || 0).toLocaleString()}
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
                                    <td className="gov-num px-4 py-3.5 text-right text-slate-700 font-medium">
                                        {row.salaryGeneralAvg > 0 ? `¥${row.salaryGeneralAvg.toLocaleString()}` : '—'}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right text-slate-700 font-medium">
                                        {row.salaryTechAvg > 0 ? `¥${row.salaryTechAvg.toLocaleString()}` : '—'}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right text-slate-700 font-medium">
                                        {row.salaryMgmtAvg > 0 ? `¥${row.salaryMgmtAvg.toLocaleString()}` : '—'}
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
            <div className="min-w-0">
                <p className="text-slate-500 text-xs md:text-sm font-medium mb-1 truncate">{title}</p>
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
