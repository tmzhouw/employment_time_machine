import { getIndustryStats } from '@/lib/data';
import { IndustryRadar } from '@/components/Analysis/IndustryRadar';
import { IndustryRanking } from '@/components/Analysis/IndustryRanking';
import { IndustryTrends } from '@/components/Analysis/IndustryTrends';
import { IndustryDetailTable } from '@/components/Analysis/IndustryDetailTable';
import { EnterpriseDetailModal } from '@/components/TimeMachine/EnterpriseDetailModal';
import { GovModuleHeader, PolicyBadge } from '@/components/ui/GovPrimitives';
import { Suspense } from 'react';
import { Factory, Users, AlertCircle, TrendingDown } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function IndustryAnalysisPage() {
    const industryStats = await getIndustryStats();

    const totalIndustries = industryStats.length;
    const totalEmployees = industryStats.reduce((acc, curr) => acc + curr.totalEmployees, 0);
    const totalShortage = industryStats.reduce((acc, curr) => acc + curr.shortageCount, 0);

    const highestShortage = [...industryStats].sort((a, b) => b.shortageRate - a.shortageRate)[0];
    const highestTurnover = [...industryStats].sort((a, b) => b.turnoverRate - a.turnoverRate)[0];

    return (
        <div className="space-y-5 md:space-y-7">
            <GovModuleHeader
                icon={Factory}
                title="行业洞察"
                description="围绕天门“一主两新三支撑”产业体系，分析各行业用工规模、紧缺度与人员流动状况"
                unitNote={`监测行业 ${totalIndustries} 类`}
            />

            {/* Summary Cards — 纯白清爽卡片 + 浅底彩色图标 */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
                <SummaryCard
                    title="监测行业数"
                    value={totalIndustries.toString()}
                    unit="类"
                    icon={Factory}
                    iconBg="bg-blue-50 text-blue-600"
                />
                <SummaryCard
                    title="全行业在岗"
                    value={totalEmployees.toLocaleString()}
                    unit="人"
                    icon={Users}
                    iconBg="bg-sky-50 text-sky-600"
                />
                <SummaryCard
                    title="全行业缺工"
                    value={totalShortage.toLocaleString()}
                    unit="人"
                    icon={AlertCircle}
                    iconBg="bg-rose-50 text-rose-500"
                    subColor="text-rose-600"
                />
                <SummaryCard
                    title="缺工率最高"
                    value={highestShortage?.name || '—'}
                    subValue={`${highestShortage?.shortageRate.toFixed(2) || 0}%`}
                    subColor="text-amber-600"
                    policyIndustry={highestShortage?.name}
                    icon={AlertCircle}
                    iconBg="bg-amber-50 text-amber-600"
                />
                <SummaryCard
                    title="流失率最高"
                    value={highestTurnover?.name || '—'}
                    subValue={`${highestTurnover?.turnoverRate.toFixed(2) || 0}%`}
                    subColor="text-orange-600"
                    policyIndustry={highestTurnover?.name}
                    icon={TrendingDown}
                    iconBg="bg-orange-50 text-orange-600"
                />
            </div>

            {/* Main Visuals: Treemap + Ranking */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                <div className="lg:col-span-2">
                    <Suspense fallback={<div className="h-[500px] bg-white rounded-xl animate-pulse" />}>
                        <IndustryTrends data={industryStats} />
                    </Suspense>
                </div>
                <div>
                    <Suspense fallback={<div className="h-[500px] bg-white rounded-xl animate-pulse" />}>
                        <IndustryRanking data={industryStats} />
                    </Suspense>
                </div>
            </div>

            <section>
                <IndustryDetailTable data={industryStats} />
            </section>

            <Suspense fallback={null}>
                <EnterpriseDetailModal data={null} />
            </Suspense>

            <section className="hidden md:block">
                <Suspense fallback={<div className="h-[400px] bg-white rounded-xl animate-pulse" />}>
                    <IndustryRadar data={industryStats} />
                </Suspense>
            </section>
        </div>
    );
}

function SummaryCard({ title, value, unit, subValue, subColor = 'text-blue-600', policyIndustry, icon: Icon, iconBg }: any) {
    return (
        <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-100 flex items-start justify-between gap-2">
            <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 mb-1">{title}</p>
                <div className="flex items-baseline gap-1 flex-wrap">
                    <h3 className="gov-num text-lg md:text-xl font-bold text-slate-900 truncate">{value}</h3>
                    {unit && <span className="text-xs text-slate-400 font-normal">{unit}</span>}
                </div>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    {subValue && <p className={`gov-num text-xs font-semibold ${subColor}`}>{subValue}</p>}
                    {policyIndustry && <PolicyBadge industry={policyIndustry} />}
                </div>
            </div>
            <div className={`p-2.5 rounded-xl shrink-0 ${iconBg}`}>
                <Icon className="w-4 h-4" />
            </div>
        </div>
    );
}
