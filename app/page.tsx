import {
    getTrendData,
    getIndustryDistribution,
    getReportSummary,
    getTopShortageCompanies,
    getRegionalDistribution,
    getTopTurnoverCompanies,
    getTopGrowthCompanies,
    getCompanyInfo,
    getCockpitFilterMeta,
} from '@/lib/data';
import { getSession, isGovOrAdminRole, maskPhone, canViewRawPhone } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { BarChartSection } from '@/components/TimeMachine/BarChartSection';
import { DualAxisTrendChart } from '@/components/TimeMachine/DualAxisTrendChart';
import { MetricCard } from '@/components/TimeMachine/MetricCard';
import { NavBar } from '@/components/TimeMachine/NavBar';
import { CockpitFilterBar } from '@/components/TimeMachine/CockpitFilterBar';
import { Suspense } from 'react';
import {
    EnterpriseDetailModal,
    EnterpriseDetailTrigger,
} from '@/components/TimeMachine/EnterpriseDetailModal';
import { GovSectionHeader, ChartUnitBadge, PolicyBadge } from '@/components/ui/GovPrimitives';
import { GOV_CHART_COLORS } from '@/lib/chart-theme';
import clsx from 'clsx';
import { TrendingUp, AlertCircle, Briefcase, MapPin, AlertTriangle, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function DashboardPage(props: PageProps) {
    const session = await getSession();
    if (!session?.user) {
        redirect('/login?redirect=/');
    }
    if (!isGovOrAdminRole(session.user.role)) {
        redirect('/portal');
    }

    const searchParams = await props.searchParams;
    const rawYearParam = typeof searchParams.year === 'string' ? searchParams.year : undefined;
    const filterMeta = await getCockpitFilterMeta(rawYearParam);

    const yearParam = rawYearParam && filterMeta.years.includes(rawYearParam)
        ? rawYearParam
        : filterMeta.defaultYear;
    const townParam = typeof searchParams.town === 'string' && searchParams.town.trim()
        ? searchParams.town.trim()
        : '全部';

    const filters = {
        year: yearParam,
        town: townParam,
    };
    const companyParam = typeof searchParams.company === 'string' ? searchParams.company : null;

    const [
        trends,
        industryDist,
        summary,
        topShortage,
        regionalDist,
        topTurnover,
        topGrowth,
        rawCompanyHistory,
    ] = await Promise.all([
        getTrendData(filters),
        getIndustryDistribution(filters),
        getReportSummary(filters),
        getTopShortageCompanies(5, filters),
        getRegionalDistribution(filters),
        getTopTurnoverCompanies(5, filters),
        getTopGrowthCompanies(5, filters),
        companyParam ? getCompanyInfo(companyParam) : Promise.resolve(null),
    ]);

    const companyHistory = rawCompanyHistory?.info
        ? {
              ...rawCompanyHistory,
              info: {
                  ...rawCompanyHistory.info,
                  contact_phone: maskPhone(rawCompanyHistory.info.contact_phone),
                  canRevealPhone: canViewRawPhone(
                      session.user,
                      rawCompanyHistory.info.town,
                      rawCompanyHistory.info.manager_id
                  ),
              },
          }
        : rawCompanyHistory;

    const scopeLabel = townParam === '全部' ? '全市' : `${townParam}`;

    if (!summary) {
        return (
            <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
                <NavBar />
                <main className="max-w-7xl w-full mx-auto px-4 py-6 md:p-6 space-y-6">
                    <CockpitFilterBar
                        years={filterMeta.years}
                        towns={filterMeta.towns}
                        townCounts={filterMeta.townCounts}
                        selectedYear={yearParam}
                        selectedTown={townParam}
                        defaultYear={filterMeta.defaultYear}
                        totalEnterprises={0}
                        periodLabel={`${yearParam}年 · ${scopeLabel}`}
                    />
                    <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center shadow-xs space-y-3">
                        <p className="text-slate-700 text-base font-semibold">
                            当前筛选条件（{yearParam}年 · {scopeLabel}）暂无已入库监测记录
                        </p>
                        <Link
                            href="/"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                        >
                            恢复默认全市最新视图
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    const startOfYear = summary.start_employment || ((summary.avg_employment || 0) - (summary.net_growth || 0));
    const growthRateNum = startOfYear > 0 ? (summary.net_growth / startOfYear) * 100 : null;
    const growthRate = growthRateNum !== null ? `${growthRateNum > 0 ? '+' : ''}${growthRateNum.toFixed(2)}%` : '—';

    const isFullYear = summary.latestMonthStr === '12月';
    const periodLabel = isFullYear
        ? `${summary.dataYear}全年`
        : summary.latestMonthStr === '1月'
          ? `${summary.dataYear}年1月`
          : `${summary.dataYear}年1–${summary.latestMonthStr}`;
    const cumulativePrefix = isFullYear ? '全年' : '年内累计';

    return (
        <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans pb-20 overflow-x-hidden">
            <NavBar />

            <main className="max-w-7xl mx-auto px-4 py-6 md:p-6 space-y-8 md:space-y-10">
                {/* 联动控制条：统计年份 + 乡镇筛选 */}
                <CockpitFilterBar
                    years={filterMeta.years}
                    towns={filterMeta.towns}
                    townCounts={filterMeta.townCounts}
                    selectedYear={yearParam}
                    selectedTown={townParam}
                    defaultYear={filterMeta.defaultYear}
                    totalEnterprises={summary.total_enterprises}
                    periodLabel={`${periodLabel} · ${scopeLabel}`}
                />

                {/* 一、全市用工概览 */}
                <section className="space-y-4">
                    <GovSectionHeader
                        number="一"
                        title={`${scopeLabel}用工概览（${periodLabel}）`}
                        subtitle={`数据来源：${scopeLabel}重点工业企业月度直报数据（已校准）`}
                        unitNote={`数据已更新至 ${summary.latestMonthStr}`}
                        statusPill
                    />

                    {summary.isFallback && (
                        <div className="flex items-start gap-2.5 p-3.5 bg-amber-50/90 border border-amber-200 rounded-xl">
                            <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                            <div className="text-xs md:text-sm text-amber-900 leading-relaxed">
                                <span className="font-bold">温馨提示：</span>
                                {summary.skippedMonthStr}数据采集中（当前企业填报率{' '}
                                <span className="gov-num font-bold text-amber-600">{summary.latestMonthRatePct}%</span>
                                ），为保证大盘准确性，各项指标暂展示{' '}
                                <span className="font-bold">{summary.latestMonthStr}</span> 完整数据。实时名单可在“直报与管理”后台查看。
                            </div>
                        </div>
                    )}

                    {/* 第一排：核心大盘指标（纯白留白主卡） */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                        <MetricCard
                            tier="primary"
                            title="调查企业数"
                            value={summary.total_enterprises}
                            unit="家"
                            subLabel="覆盖重点工业企业"
                        />
                        <MetricCard
                            tier="primary"
                            title="在岗员工总数"
                            value={summary.avg_employment.toLocaleString()}
                            unit="人"
                            subLabel={`截至${summary.latestMonthStr}底实有`}
                        />
                        <MetricCard
                            tier="primary"
                            title="企业缺工率"
                            value={summary.shortage_rate}
                            subLabel="当前紧缺程度"
                        />
                        <MetricCard
                            tier="primary"
                            title="员工增长率"
                            value={growthRate}
                            subLabel="较年初"
                            trend={growthRateNum !== null && growthRateNum >= 0 ? 'up' : 'down'}
                            subValue={growthRateNum !== null ? (growthRateNum >= 0 ? '增长' : '回落') : undefined}
                        />
                    </div>

                    {/* 第二排：人员流动指标（纯白辅卡 + 柔和圆点提示） */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                        <MetricCard
                            tier="secondary"
                            accent="teal"
                            title={`${cumulativePrefix}新招`}
                            value={summary.cumulative_recruited.toLocaleString()}
                            unit="人"
                            subLabel={`截至${summary.latestMonthStr}累计新入职`}
                        />
                        <MetricCard
                            tier="secondary"
                            accent="amber"
                            title={`${cumulativePrefix}流失`}
                            value={summary.cumulative_resigned.toLocaleString()}
                            unit="人"
                            subLabel={`截至${summary.latestMonthStr}累计离职`}
                        />
                        <MetricCard
                            tier="secondary"
                            accent={summary.net_growth >= 0 ? 'brand' : 'rose'}
                            title={isFullYear ? '全年净增长' : '年内净增长'}
                            value={(summary.net_growth > 0 ? '+' : '') + summary.net_growth.toLocaleString()}
                            unit="人"
                            subLabel="累计新招减流失净增量"
                        />
                        <MetricCard
                            tier="secondary"
                            accent="slate"
                            title={isFullYear ? '年流动率' : '累计流动率'}
                            value={summary.turnover_rate}
                            subLabel="累计流失 / 当期在岗"
                        />
                    </div>
                </section>

                {/* 二、供需趋势研判 */}
                <section className="space-y-5">
                    <GovSectionHeader
                        number="二"
                        title="供需趋势研判"
                        subtitle="观察月度在岗规模与缺工人数剪刀差，定位重点行业与乡镇用工需求"
                        unitNote="单位：人"
                    />

                    {/* 月度双轴剪刀差走势 */}
                    <div className="bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-100">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                            <div>
                                <h3 className="text-base md:text-lg font-bold text-slate-800 flex items-center gap-2">
                                    <TrendingUp className="text-blue-600 shrink-0" size={18} />
                                    <span>用工人数 vs 缺工人数 剪刀差分析</span>
                                </h3>
                                <p className="text-xs md:text-sm text-slate-500 mt-0.5 ml-6">
                                    观察“在岗人数”与“缺工人数”的变化趋势，识别结构性缺工风险
                                </p>
                            </div>
                            <div className="flex items-center gap-2 self-start sm:self-center">
                                <ChartUnitBadge text="单位：人" />
                                <Link
                                    href="/analysis/trends"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 px-3 py-1 rounded-full bg-blue-50 transition-colors"
                                >
                                    多年对比 <ArrowRight size={13} />
                                </Link>
                            </div>
                        </div>
                        <div className="h-64 md:h-80">
                            <DualAxisTrendChart data={trends} />
                        </div>
                    </div>

                    {/* 行业 + 乡镇分布并列 */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-100 flex flex-col min-h-[290px] md:min-h-[330px]">
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
                                        <Briefcase size={18} />
                                    </div>
                                    <h3 className="text-sm md:text-base font-bold text-slate-800">
                                        重点行业用工缺工分布 <span className="whitespace-nowrap">TOP 5</span>
                                    </h3>
                                </div>
                                <Link
                                    href="/analysis/industry"
                                    className="text-xs font-medium text-blue-600 hover:text-blue-700 shrink-0 flex items-center gap-0.5"
                                >
                                    行业详情 <ArrowRight size={12} />
                                </Link>
                            </div>
                            <div className="mt-3 flex-1 h-52 md:h-64">
                                <BarChartSection
                                    data={industryDist.slice(0, 5)}
                                    color={GOV_CHART_COLORS.employment}
                                    shortageColor={GOV_CHART_COLORS.shortageBar}
                                    showShortage
                                />
                            </div>
                        </div>

                        <div className="bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-100 flex flex-col min-h-[290px] md:min-h-[330px]">
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-sky-50 text-sky-600">
                                        <MapPin size={18} />
                                    </div>
                                    <h3 className="text-sm md:text-base font-bold text-slate-800">
                                        重点乡镇用工缺工分布 <span className="whitespace-nowrap">TOP 5</span>
                                    </h3>
                                </div>
                                <Link
                                    href="/analysis/geography"
                                    className="text-xs font-medium text-blue-600 hover:text-blue-700 shrink-0 flex items-center gap-0.5"
                                >
                                    乡镇详情 <ArrowRight size={12} />
                                </Link>
                            </div>
                            <div className="mt-3 flex-1 h-52 md:h-64">
                                <BarChartSection
                                    data={regionalDist.slice(0, 5)}
                                    color={GOV_CHART_COLORS.employmentLight}
                                    shortageColor={GOV_CHART_COLORS.shortageBar}
                                    showShortage
                                />
                            </div>
                        </div>
                    </div>
                </section>

                {/* 三、重点关注名单 */}
                <section className="space-y-5">
                    <GovSectionHeader
                        number="三"
                        title="重点关注名单"
                        subtitle="点击企业名称可查看历年月度用工档案与同比曲线"
                    />

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* 1. 重点缺工红名单 */}
                        <FocusListCard
                            title="重点缺工“红名单”"
                            accentBorder="border-l-rose-500"
                            icon={<AlertCircle size={18} className="text-rose-500" />}
                        >
                            {topShortage.map((item: any, idx: number) => (
                                <FocusRankRow
                                    key={idx}
                                    rank={idx + 1}
                                    name={item.name}
                                    industry={item.industry}
                                    rankBadgeClass="bg-rose-100 text-rose-600"
                                    hoverClass="hover:bg-rose-50/60"
                                    primaryMetric={`缺工 ${Number(item.shortage || 0).toLocaleString()} 人`}
                                    primaryColor="text-rose-600"
                                    secondaryMetric="当期急缺"
                                />
                            ))}
                        </FocusListCard>

                        {/* 2. 人员流动预警榜 */}
                        <FocusListCard
                            title="人员流动“预警榜”"
                            accentBorder="border-l-orange-500"
                            icon={<AlertTriangle size={18} className="text-orange-500" />}
                        >
                            {topTurnover.map((item: any, idx: number) => (
                                <FocusRankRow
                                    key={idx}
                                    rank={idx + 1}
                                    name={item.name}
                                    industry={item.industry}
                                    rankBadgeClass="bg-orange-100 text-orange-600"
                                    hoverClass="hover:bg-orange-50/60"
                                    primaryMetric={`流失 ${Number(item.value || 0).toLocaleString()} 人`}
                                    primaryColor="text-rose-500"
                                    secondaryMetric={`新招 +${Number(item.recruited || 0).toLocaleString()} 人`}
                                    secondaryColor="text-emerald-600 font-medium"
                                />
                            ))}
                        </FocusListCard>

                        {/* 3. 稳定增长模范榜 */}
                        <FocusListCard
                            title="稳定增长“模范榜”"
                            accentBorder="border-l-cyan-600"
                            icon={<TrendingUp size={18} className="text-cyan-600" />}
                        >
                            {topGrowth.map((item: any, idx: number) => (
                                <FocusRankRow
                                    key={idx}
                                    rank={idx + 1}
                                    name={item.name}
                                    industry={item.industry}
                                    rankBadgeClass="bg-cyan-100 text-cyan-700"
                                    hoverClass="hover:bg-cyan-50/60"
                                    primaryMetric={item.rateLabel}
                                    primaryColor="text-cyan-600"
                                    secondaryMetric={`净增 +${Number(item.value || 0).toLocaleString()} 人`}
                                    secondaryColor="text-cyan-600/80"
                                />
                            ))}
                        </FocusListCard>
                    </div>
                </section>

                {/* 企业详情档案弹窗 */}
                <Suspense fallback={null}>
                    <EnterpriseDetailModal data={companyHistory} />
                </Suspense>
            </main>
        </div>
    );
}

function FocusListCard({
    title,
    accentBorder,
    icon,
    children,
}: {
    title: string;
    accentBorder: string;
    icon: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div
            className={clsx(
                'bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-100 border-l-4 flex flex-col',
                accentBorder
            )}
        >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <div className="p-1.5 rounded-lg bg-slate-50 shrink-0">{icon}</div>
                <h3 className="text-base md:text-lg font-bold text-slate-800">{title}</h3>
            </div>

            <div className="mt-4 flex-1 flex flex-col gap-3">{children}</div>
        </div>
    );
}

function FocusRankRow({
    rank,
    name,
    industry,
    rankBadgeClass,
    hoverClass,
    primaryMetric,
    primaryColor,
    secondaryMetric,
    secondaryColor = 'text-slate-500',
}: {
    rank: number;
    name: string;
    industry?: string;
    rankBadgeClass: string;
    hoverClass: string;
    primaryMetric: string;
    primaryColor: string;
    secondaryMetric: string;
    secondaryColor?: string;
}) {
    return (
        <div
            className={clsx(
                'flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50/80 transition-colors',
                hoverClass
            )}
        >
            <div className="flex items-center gap-3 min-w-0 flex-1">
                <span
                    className={clsx(
                        'gov-num w-6 h-6 shrink-0 rounded text-xs font-bold flex items-center justify-center',
                        rankBadgeClass
                    )}
                >
                    {rank}
                </span>
                <div className="min-w-0 flex-1">
                    <EnterpriseDetailTrigger
                        name={name}
                        title={name}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline truncate block cursor-pointer"
                    >
                        {name}
                    </EnterpriseDetailTrigger>
                    <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-slate-500 truncate">{industry || '未分类'}</span>
                        <PolicyBadge industry={industry} />
                    </div>
                </div>
            </div>

            <div className="text-right shrink-0 whitespace-nowrap">
                <div className={clsx('gov-num text-sm font-bold', primaryColor)}>{primaryMetric}</div>
                <div className={clsx('gov-num text-xs mt-0.5', secondaryColor)}>{secondaryMetric}</div>
            </div>
        </div>
    );
}
