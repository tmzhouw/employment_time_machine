import {
    getMultiYearTrendData,
    getYearOverYearComparison,
    getQuarterlyBreakdown,
    getSeasonalStats,
} from '@/lib/data';
import { MultiYearTrendChart } from '@/components/Analysis/MultiYearTrendChart';
import { YearComparisonGrid } from '@/components/Analysis/YearComparisonGrid';
import { QuarterlyPerformanceChart } from '@/components/Analysis/QuarterlyPerformanceChart';
import { SeasonalAnalysis } from '@/components/Analysis/SeasonalAnalysis';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';
import { Suspense } from 'react';
import { TrendingUp, Clock } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function TrendsAnalysisPage() {
    const [trendData, yearComparison, quarterlyData, seasonalData] = await Promise.all([
        getMultiYearTrendData(),
        getYearOverYearComparison(),
        getQuarterlyBreakdown(),
        getSeasonalStats(),
    ]);

    return (
        <div className="space-y-5 md:space-y-7">
            <GovModuleHeader
                icon={TrendingUp}
                title="跨年度用工时序趋势对比"
                description="纵向回溯近年全市用工波动轨迹，对比年度同比增减、季度招工效能与春节前后季节性特征"
                unitNote="单位：人 / % | 多年度时序"
            />

            {/* 1. Multi-Year Trend Chart */}
            <section>
                <Suspense fallback={<div className="h-96 bg-white rounded-xl animate-pulse" />}>
                    <MultiYearTrendChart data={trendData} />
                </Suspense>
            </section>

            {/* 2. Year-over-Year Comparison */}
            <section>
                <Suspense fallback={<div className="h-64 bg-white rounded-xl animate-pulse" />}>
                    <YearComparisonGrid data={yearComparison} />
                </Suspense>
            </section>

            {/* 3. Temporal Insights */}
            <section className="pt-4 md:pt-6 border-t border-slate-200 space-y-5">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#EFF4FA] text-[#1E3A5F]">
                        <Clock className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-base md:text-lg font-bold text-slate-900">季度效能与季节性用工规律</h2>
                        <p className="text-slate-600 text-xs md:text-sm">研判春季招工旺季与各季度净增表现</p>
                    </div>
                </div>

                <div className="space-y-5 md:space-y-6">
                    <Suspense fallback={<div className="h-[400px] bg-slate-100 rounded-xl animate-pulse" />}>
                        <QuarterlyPerformanceChart data={quarterlyData} />
                    </Suspense>

                    <Suspense fallback={<div className="h-[400px] bg-slate-100 rounded-xl animate-pulse" />}>
                        <SeasonalAnalysis data={seasonalData} />
                    </Suspense>
                </div>
            </section>
        </div>
    );
}
