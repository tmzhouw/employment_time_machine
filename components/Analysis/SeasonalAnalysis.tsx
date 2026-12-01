'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Lightbulb, ArrowUpRight, ArrowDownRight, Calendar, TrendingUp, AlertTriangle, Sparkles } from 'lucide-react';
import { nonZeroBarMinSize } from '@/lib/chart-theme';

interface SeasonalData {
    month: number;
    avgRecruited: number;
    avgResigned: number;
    avgShortage: number;
}

interface Props {
    data: SeasonalData[];
}

export function SeasonalAnalysis({ data }: Props) {
    // Determine peak months with safety checks
    const validData = data?.filter(d => !isNaN(d.avgRecruited) && !isNaN(d.avgResigned)) || [];

    const maxRecruited = validData.length > 0 ? Math.max(...validData.map(d => d.avgRecruited)) : 0;
    const maxResigned = validData.length > 0 ? Math.max(...validData.map(d => d.avgResigned)) : 0;

    const peakRecruitMonth = validData.find(d => d.avgRecruited === maxRecruited)?.month;
    const peakResignMonth = validData.find(d => d.avgResigned === maxResigned)?.month;

    // Prepare chart data with labels
    const chartData = data.map(d => ({
        ...d,
        label: `${d.month}月`,
        netChange: d.avgRecruited - d.avgResigned
    }));

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Chart Section (Takes up 2 columns) */}
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-100 p-4 md:p-6">
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <Calendar className="w-5 h-5 text-blue-600" />
                            季节性用工特征研判
                        </h2>
                        <p className="text-xs md:text-sm text-slate-500 mt-1">
                            聚合历史同月数据，发现年度周期性规律
                        </p>
                    </div>
                </div>

                <div className="h-[250px] md:h-[350px]">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis
                                dataKey="label"
                                stroke="#94a3b8"
                                tick={{ fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                                dy={10}
                            />
                            <YAxis
                                domain={[0, 'auto']}
                                allowDecimals={false}
                                stroke="#94a3b8"
                                tick={{ fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                            />
                            <Tooltip
                                cursor={{ fill: '#f8fafc' }}
                                contentStyle={{
                                    borderRadius: '12px',
                                    border: 'none',
                                    boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
                                    padding: '12px'
                                }}
                            />
                            <Bar dataKey="avgRecruited" name="平均招聘" fill="#10b981" radius={[4, 4, 0, 0]} barSize={10} minPointSize={nonZeroBarMinSize} />
                            <Bar dataKey="avgResigned" name="平均流失" fill="#f43f5e" radius={[4, 4, 0, 0]} barSize={10} minPointSize={nonZeroBarMinSize} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Insights Panel (Right Column) */}
            <div className="space-y-4">
                <InsightCard
                    title="招聘黄金期"
                    icon={<TrendingUp className="w-5 h-5 text-emerald-600" />}
                    theme="emerald"
                    highlight={peakRecruitMonth ? `${peakRecruitMonth}月` : undefined}
                    description={`平均招工达 ${maxRecruited.toLocaleString()} 人，是全年招聘最活跃的窗口期。`}
                />

                <InsightCard
                    title="流失风险期"
                    icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
                    theme="rose"
                    highlight={peakResignMonth ? `${peakResignMonth}月` : undefined}
                    description="人员流失最为严重，建议提前1个月启动储备招聘或留人预案。"
                />

                <InsightCard
                    title="调度建议"
                    icon={<Sparkles className="w-5 h-5 text-blue-600" />}
                    theme="indigo"
                    description="上半年招聘活跃度普遍高于下半年，建议在春节前后（一季度）集中开展春风行动专场招聘。"
                />
            </div>
        </div>
    );
}

interface InsightCardProps {
    title: string;
    icon: React.ReactNode;
    theme: 'emerald' | 'rose' | 'indigo';
    highlight?: string;
    description: string;
}

function InsightCard({ title, icon, theme, highlight, description }: InsightCardProps) {
    const themeStyles = {
        emerald: {
            bg: 'bg-teal-50/70',
            border: 'border-teal-200/80',
            iconBg: 'bg-white shadow-xs text-teal-700',
            title: 'text-teal-950',
            text: 'text-teal-900',
            highlightTag: 'text-teal-800 bg-teal-100/70 border-teal-200',
            decoration: 'bg-teal-400'
        },
        rose: {
            bg: 'bg-rose-50/70',
            border: 'border-rose-200/80',
            iconBg: 'bg-white shadow-xs text-rose-700',
            title: 'text-rose-950',
            text: 'text-rose-900',
            highlightTag: 'text-rose-800 bg-rose-100/70 border-rose-200',
            decoration: 'bg-rose-400'
        },
        indigo: {
            bg: 'bg-blue-50/70',
            border: 'border-blue-100',
            iconBg: 'bg-white shadow-xs text-blue-600',
            title: 'text-blue-950',
            text: 'text-blue-900',
            highlightTag: 'text-blue-700 bg-white border-blue-200',
            decoration: 'bg-blue-400'
        }
    };

    const style = themeStyles[theme];

    return (
        <div className={`${style.bg} border ${style.border} rounded-xl p-5 relative overflow-hidden transition-colors`}>
            <div className="flex items-start gap-3.5 relative z-10">
                <div className={`p-2.5 rounded-lg ${style.iconBg} shrink-0 border border-slate-200/60`}>
                    {icon}
                </div>
                <div>
                    <h3 className={`font-bold ${style.title} flex items-center gap-2 text-base`}>
                        {title}
                        {highlight && (
                            <span className={`text-xs px-2 py-0.5 rounded font-semibold border ${style.highlightTag}`}>
                                {highlight}
                            </span>
                        )}
                    </h3>
                    <p className={`text-sm ${style.text} mt-1.5 leading-relaxed`}>
                        {description}
                    </p>
                </div>
            </div>
        </div>
    );
}
