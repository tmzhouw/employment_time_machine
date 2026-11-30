import React from 'react';
import { redirect } from 'next/navigation';
import { NavBar } from '@/components/TimeMachine/NavBar';
import { ReportPeriodBar } from '@/components/TimeMachine/Report/ReportPeriodBar';
import { ReportHeader } from '@/components/TimeMachine/Report/ReportHeader';
import { ReportSummary } from '@/components/TimeMachine/Report/ReportSummary';
import { ReportOverview } from '@/components/TimeMachine/Report/ReportOverview';
import { TrendAnalysis } from '@/components/TimeMachine/Report/TrendAnalysis';
import { IndustryDistribution } from '@/components/TimeMachine/Report/IndustryDistribution';
import { IndustryAnalysis } from '@/components/TimeMachine/Report/IndustryAnalysis';
import { TownAnalysis } from '@/components/TimeMachine/Report/TownAnalysis';
import { TalentAnalysis } from '@/components/TimeMachine/Report/TalentAnalysis';
import { ReportConclusion } from '@/components/TimeMachine/Report/ReportConclusion';
import { getSession, isGovOrAdminRole } from '@/lib/auth';
import { getPeriodReportBundle } from '@/lib/report-engine';

export const dynamic = 'force-dynamic';

interface ReportPageProps {
    searchParams?: Promise<{ year?: string; period?: string }>;
}

export default async function ReportPage(props: ReportPageProps) {
    const session = await getSession();
    if (!session?.user) redirect('/login?redirect=/report');
    if (!isGovOrAdminRole(session.user.role)) redirect('/portal');

    const params = await props.searchParams;
    const requestedYear = typeof params?.year === 'string' ? params.year : undefined;
    const requestedPeriod = typeof params?.period === 'string' ? params.period : undefined;

    const bundle = await getPeriodReportBundle(requestedYear, requestedPeriod);

    if (!bundle) {
        return (
            <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
                <div className="print:hidden no-print">
                    <NavBar />
                </div>
                <div className="flex-1 flex items-center justify-center text-slate-500">
                    暂无可用监测数据生成报告
                </div>
            </div>
        );
    }

    const {
        years,
        periodOptions,
        periodInfo,
        summary,
        quarterlyBreakdown,
        lineTrendData,
        barTrendData,
        distData,
        industryData,
        townData,
        talentData,
        salaryBenchmarks,
    } = bundle;

    return (
        <div className="min-h-screen report-bg print:bg-white font-sans text-slate-800 flex flex-col">
            {/* 全局统一顶栏（打印时自动隐藏） */}
            <div className="print:hidden no-print">
                <NavBar />
            </div>

            <div className="py-5 sm:py-7 print:py-0 flex-1">
                {/* 季度 + 年度报告期次切换控制台与 Word/PDF 导出工具条 */}
                <ReportPeriodBar
                    years={years}
                    activeYear={periodInfo.year}
                    activePeriod={periodInfo.period}
                    periodOptions={periodOptions}
                    exportFilenameBase={periodInfo.exportFilenameBase}
                    periodLabel={periodInfo.periodLabel}
                    reportData={{
                        periodInfo,
                        summary,
                        quarterlyBreakdown,
                        barTrendData,
                        distData,
                        industryData,
                        townData,
                        talentData,
                        salaryBenchmarks,
                    }}
                />

                {/* A4 公文正文画布 */}
                <div
                    id="report-content"
                    className="container mx-auto max-w-[210mm] bg-white/98 rounded-2xl border border-slate-200/80 p-5 sm:p-9 md:p-12 shadow-lg print:shadow-none print:border-none print:rounded-none print:max-w-none print:p-0 print:bg-white min-h-[297mm]"
                >
                    {/* 封面 / 公文抬头 */}
                    <ReportHeader
                        dataYear={periodInfo.year}
                        reportTitle={periodInfo.reportTitle}
                        reportSubtitle={periodInfo.reportSubtitle}
                        periodLabel={periodInfo.periodLabel}
                    />

                    {/* 摘要 */}
                    <ReportSummary
                        totalCompanies={summary.totalCompanies}
                        totalEmployees={summary.endEmployees}
                        avgEmployees={summary.avgEmployees}
                        newHires={summary.totalNewHires}
                        totalResigned={summary.totalResigned}
                        netGrowth={summary.netGrowth}
                        growthRate={summary.growthRate}
                        yoyGrowthRate={summary.yoyGrowthRate}
                        shortageRate={summary.shortageRate}
                        topIndustriesShare={summary.topIndustriesShare}
                        topTownsShare={summary.topTownsShare}
                        topTowns={summary.topTowns}
                        periodInfo={periodInfo}
                    />

                    {/* 封面摘要后分页 */}
                    <div className="page-break" />

                    {/* 一、总体概况（年度报告自动附带四季度横向对比表） */}
                    <ReportOverview
                        totalCompanies={summary.totalCompanies}
                        avgEmployees={summary.avgEmployees}
                        endEmployees={summary.endEmployees}
                        totalNewHires={summary.totalNewHires}
                        totalResigned={summary.totalResigned}
                        netGrowth={summary.netGrowth}
                        growthRate={summary.growthRate}
                        yoyGrowthRate={summary.yoyGrowthRate}
                        shortageRate={summary.shortageRate}
                        dataYear={periodInfo.year}
                        periodInfo={periodInfo}
                        quarterlyBreakdown={quarterlyBreakdown}
                    />

                    {/* 二、月度趋势分析 */}
                    <TrendAnalysis
                        data={barTrendData}
                        lineData={lineTrendData}
                        dataYear={periodInfo.year}
                        periodInfo={periodInfo}
                    />

                    {/* 三、行业分布分析 */}
                    <IndustryDistribution
                        data={distData}
                        totalEmployees={summary.endEmployees}
                    />

                    {/* 四、“一主两新三支撑”产业详细用工分析 */}
                    <IndustryAnalysis
                        industries={industryData}
                        periodInfo={periodInfo}
                    />

                    {/* 五、区域分布分析 */}
                    <TownAnalysis
                        townData={townData}
                        periodInfo={periodInfo}
                    />

                    {/* 六、人才需求与薪酬参考分析 */}
                    <TalentAnalysis
                        data={talentData}
                        salaryBenchmarks={salaryBenchmarks}
                        periodInfo={periodInfo}
                    />

                    {/* 七、结论与建议 */}
                    <ReportConclusion
                        dataYear={periodInfo.year}
                        growthRate={summary.growthRate}
                        yoyGrowthRate={summary.yoyGrowthRate}
                        growthTrend={summary.growthTrend}
                        startEmployment={summary.baselineEmployees}
                        endEmployment={summary.endEmployees}
                        netGrowth={summary.netGrowth}
                        topIndustriesShare={summary.topIndustriesShare}
                        topIndustryName={summary.topIndustryName}
                        topIndustrySharePct={summary.topIndustrySharePct}
                        topTowns={summary.topTowns}
                        topTownsShare={summary.topTownsShare}
                        shortageRateNum={summary.shortageRateNum}
                        turnoverRateNum={summary.turnoverRateNum}
                        topShortageIndustry={summary.topShortageIndustry}
                        topTurnoverIndustry={summary.topTurnoverIndustry}
                        talentGeneralTechPct={summary.talentGeneralTechPct}
                        industryGrowthRates={summary.industryGrowthRates}
                        periodInfo={periodInfo}
                    />

                    {/* 公文底栏说明 */}
                    <div className="mt-10 pt-6 border-t border-slate-100 text-center text-xs text-slate-400 print:hidden no-print">
                        — 内部监测资料 · 注意保存（天门市劳动就业管理局编制） —
                    </div>
                </div>
            </div>
        </div>
    );
}
