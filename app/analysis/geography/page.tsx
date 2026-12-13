import { getTownStats } from '@/lib/data';
import { TownMap } from '@/components/Analysis/TownMap';
import { TownRanking } from '@/components/Analysis/TownRanking';
import { TownDetailTable } from '@/components/Analysis/TownDetailTable';
import { EnterpriseDetailModal } from '@/components/TimeMachine/EnterpriseDetailModal';
import { RegionComparison } from '@/components/Analysis/RegionComparison';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';
import { Suspense } from 'react';
import { MapPin, Users, AlertCircle, TrendingUp } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function GeographyAnalysisPage() {
    const townStats = await getTownStats();

    const totalEmployees = townStats.reduce((acc, curr) => acc + curr.totalEmployees, 0);
    const totalShortage = townStats.reduce((acc, curr) => acc + curr.shortageCount, 0);

    const sortByShortage = [...townStats].sort((a, b) => b.shortageCount - a.shortageCount);
    const maxShortageTown = sortByShortage[0];

    const sortByCompanies = [...townStats].sort((a, b) => b.companyCount - a.companyCount);
    const maxGrowthTown = sortByCompanies[0];

    return (
        <div className="space-y-5 md:space-y-7">
            <GovModuleHeader
                icon={MapPin}
                title="地域分析"
                description="全景透视全市各乡镇（园区）用工分布、产业集聚与缺口强度"
                unitNote={`覆盖 ${townStats.length} 个乡镇/园区`}
            />

            {/* 1. Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                <SummaryCard
                    title="全区域在岗总数"
                    value={totalEmployees.toLocaleString()}
                    unit="人"
                    icon={Users}
                    iconClass="bg-blue-50 text-blue-600"
                />
                <SummaryCard
                    title="全区域缺工总数"
                    value={totalShortage.toLocaleString()}
                    unit="人"
                    icon={AlertCircle}
                    iconClass="bg-rose-50 text-rose-500"
                />
                <SummaryCard
                    title="缺口最大"
                    value={maxShortageTown?.name || '—'}
                    subValue={`${maxShortageTown?.shortageCount || 0} 人缺口`}
                    subColor="text-amber-600"
                    icon={AlertCircle}
                    iconClass="bg-amber-50 text-amber-600"
                />
                <SummaryCard
                    title="企业最密集"
                    value={maxGrowthTown?.name || '—'}
                    subValue={`${maxGrowthTown?.companyCount || 0} 家企业`}
                    subColor="text-emerald-600"
                    icon={TrendingUp}
                    iconClass="bg-emerald-50 text-emerald-600"
                />
            </div>

            {/* 2. Main Visuals: Map + Ranking */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                <div className="lg:col-span-2">
                    <Suspense fallback={<div className="h-[500px] bg-white rounded-xl animate-pulse" />}>
                        <TownMap data={townStats} />
                    </Suspense>
                </div>

                <div>
                    <Suspense fallback={<div className="h-[500px] bg-white rounded-xl animate-pulse" />}>
                        <TownRanking data={townStats} />
                    </Suspense>
                </div>
            </div>

            <section>
                <TownDetailTable data={townStats} />
            </section>

            <Suspense fallback={null}>
                <EnterpriseDetailModal data={null} />
            </Suspense>

            <section className="hidden md:block">
                <Suspense fallback={<div className="h-[400px] bg-white rounded-xl animate-pulse" />}>
                    <RegionComparison data={townStats} />
                </Suspense>
            </section>
        </div>
    );
}

function SummaryCard({ title, value, unit, subValue, subColor = 'text-slate-600', icon: Icon, iconClass }: any) {
    return (
        <div className="bg-white p-4 md:p-5 rounded-xl shadow-xs border border-slate-100 flex items-start justify-between gap-2">
            <div>
                <p className="text-xs md:text-sm font-medium text-slate-500 mb-1">{title}</p>
                <div className="flex items-baseline gap-1">
                    <h3 className="gov-num text-lg md:text-2xl font-bold text-slate-900">{value}</h3>
                    {unit && <span className="text-xs text-slate-400">{unit}</span>}
                </div>
                {subValue && <p className={`gov-num text-xs font-semibold mt-1 ${subColor}`}>{subValue}</p>}
            </div>
            <div className={`p-2.5 rounded-xl shrink-0 ${iconClass}`}>
                <Icon className="w-4 h-4 md:w-5 md:h-5" />
            </div>
        </div>
    );
}
