import 'server-only';
import type {
    ReportPeriodDescriptor,
    ReportPeriodOption,
    QuarterlyBreakdownRow,
} from './report-engine';
import type { StoredReportConclusion } from './report-conclusion-store';
import { getIndustryPolicyMeta } from './constants';
import { getShanghaiMonthContext } from './mp-guard';

export interface MpReportHighlight {
    label: string;
    value: string;
}

export interface MpReportSection {
    id: string;
    num: string;
    title: string;
    paragraphs: string[];
    highlights: MpReportHighlight[];
}

export interface MpReportIndustryBar {
    name: string;
    policyTag: string | null;
    employees: number;
    sharePct: number;
    shortageRate: string;
}

export interface MpReportTownBar {
    name: string;
    employees: number;
    sharePct: number;
    shortage: number;
}

export interface MpReportIndustryDetail {
    category: string;
    name: string;
    companyCount: number;
    avgEmployees: number;
    endEmployees: number;
    growthRate: number;
    totalNewHires: number;
    netGrowth: number;
    totalVacancy: number;
    monthlyEmployees: number[];
    monthlySeries: Array<{ month: string; employees: number }>;
    topCompanies: Array<{
        name: string;
        avgEmployees: number;
        newHires: number;
        attrition: number;
        vacancy: number;
    }>;
    topTowns: Array<{ name: string; employees: number }>;
}

export interface MpReportSummary {
    totalCompanies: number;
    endEmployees: number;
    avgEmployees: number;
    baselineEmployees: number;
    totalNewHires: number;
    totalResigned: number;
    netGrowth: number;
    growthRate: number;
    yoyEmployees: number;
    yoyGrowthRate: number | null;
    yoyNetDiff: number | null;
    endShortage: number;
    shortageRate: string;
    shortageRateNum: number;
    turnoverRateNum: number;
    topIndustriesShare: number;
    topIndustryName: string;
    topIndustrySharePct: number;
    topTowns: string[];
    topTownsShare: number;
    topShortageIndustry: string;
    topTurnoverIndustry: string;
    talentGeneralTechPct: number;
    industryGrowthRates: { name: string; rate: number }[];
    growthTrend: 'up' | 'down' | 'stable';
}

export interface MpReportPayload {
    orgName: string;
    reportDateLabel: string;
    years: string[];
    activeYear: string;
    activePeriod: string;
    periodOptions: Array<{
        value: string;
        label: string;
        subLabel: string;
        isComplete: boolean;
        statusBadge: string | null;
    }>;
    header: {
        title: string;
        subtitle: string;
        periodLabel: string;
    };
    periodInfo: ReportPeriodDescriptor;
    summary: MpReportSummary;
    quarterlyBreakdown: QuarterlyBreakdownRow[];
    lineTrendData: Array<{
        month: string;
        total: number;
        shortage: number;
        newHires: number;
        attrition: number;
    }>;
    barTrendData: Array<{
        monthNum: number;
        month: string;
        total: number;
        shortage: number;
        newHires: number;
        attrition: number;
    }>;
    distData: Array<{
        name: string;
        value: number;
        percentage: number;
    }>;
    industryData: MpReportIndustryDetail[];
    townData: Array<{
        name: string;
        companies: number;
        employees: number;
        percentage: number;
    }>;
    talentData: Array<{
        type: string;
        count: number;
        percentage: number;
        avgSalary: number;
    }>;
    salaryBenchmarks: {
        generalAvg: number;
        techAvg: number;
        mgmtAvg: number;
        plannedRecruitment: number;
    };
    abstractText: string;
    sections: MpReportSection[];
    industryBars: MpReportIndustryBar[];
    townBars: MpReportTownBar[];
    talent: {
        breakdown: Array<{ type: string; count: number; percentage: number }>;
        salaries: {
            generalAvg: number;
            techAvg: number;
            mgmtAvg: number;
            plannedRecruitment: number;
        };
    };
    conclusion: {
        hasStored: boolean;
        isManuallyEdited: boolean;
        updatedByName: string | null;
        updatedAt: string | null;
        conclusions: Array<{ title: string; content: string }>;
        suggestions: Array<{ title: string; content: string }>;
    };
}

interface PeriodReportBundleLike {
    years: string[];
    periodOptions: ReportPeriodOption[];
    periodInfo: ReportPeriodDescriptor;
    summary: MpReportSummary;
    quarterlyBreakdown: QuarterlyBreakdownRow[];
    lineTrendData: Array<{
        month: string;
        total: number;
        shortage: number;
        newHires: number;
        attrition: number;
    }>;
    barTrendData: Array<{
        monthNum: number;
        month: string;
        total: number;
        shortage: number;
        newHires: number;
        attrition: number;
    }>;
    distData: Array<{ name: string; value: number }>;
    industryData: MpReportIndustryDetail[];
    townData: Array<{
        name: string;
        companies: number;
        employees: number;
        percentage: number;
    }>;
    talentData: Array<{ type: string; count: number; percentage: number }>;
    salaryBenchmarks: {
        generalAvg: number;
        techAvg: number;
        mgmtAvg: number;
        plannedRecruitment: number;
    };
}

function fmtNum(val: number): string {
    return (Number(val) || 0).toLocaleString('en-US');
}

function fmtSignedPct(val: number): string {
    return `${val > 0 ? '+' : ''}${val}%`;
}

/**
 * 与 PC 端 components/TimeMachine/Report/ 口径完全一致的公文报告载荷构造函数
 * 既保留纯文本结构化摘要/章节，又完整透出原版 Web /report 所需的全量图表与统计表数据
 */
export function buildMpReportPayload(params: {
    bundle: PeriodReportBundleLike;
    storedConclusion: StoredReportConclusion | null;
    industryShortageMap: Map<string, number>;
    townShortageMap: Map<string, number>;
}): MpReportPayload {
    const { bundle, storedConclusion, industryShortageMap, townShortageMap } = params;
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

    const { monthLabel: reportDateLabel } = getShanghaiMonthContext();
    const scopeText = periodInfo.shortScopeText || '全年';
    const endLabel = periodInfo.endPointLabel || '期末';
    const baseLabel = periodInfo.baselineLabel || '年初';
    const periodText = periodInfo.periodLabel || `${periodInfo.year}年`;

    // 1. 摘要（严格对齐 ReportSummary.tsx）
    const townText =
        summary.topTowns.length >= 2
            ? `${summary.topTowns[0]}和${summary.topTowns[1]}`
            : summary.topTowns[0] || '重点乡镇';
    const netText =
        summary.netGrowth > 0
            ? `较${baseLabel}净增长`
            : summary.netGrowth < 0
              ? `较${baseLabel}净减少`
              : `较${baseLabel}基本持平，变动`;

    const abstractP1 = `本报告立足${periodText}对天门市${summary.totalCompanies}家重点工业企业的用工情况实时跟踪调查，结合乐业天门、天门直聘网等公共就业服务数据，对全市用工现状、产业特色、人才需求及发展趋势进行了系统分析。`;
    const avgPart =
        summary.avgEmployees > 0 ? `（期内月均在岗${fmtNum(summary.avgEmployees)}人）` : '';
    const yoyPart =
        typeof summary.yoyGrowthRate === 'number'
            ? `，较上年同期${summary.yoyGrowthRate >= 0 ? '增长' : '回落'}${Math.abs(summary.yoyGrowthRate)}%`
            : '';
    const abstractP2 = `调查显示，截至${endLabel}全市重点工业企业用工总规模达${fmtNum(summary.endEmployees)}人${avgPart}。${scopeText}累计新招员工${fmtNum(summary.totalNewHires)}人，离职流失${fmtNum(summary.totalResigned)}人，${netText}${fmtNum(Math.abs(summary.netGrowth))}人，${summary.growthRate >= 0 ? '增幅' : '变化'}达${Math.abs(summary.growthRate)}%${yoyPart}，${endLabel}总体缺工率为${summary.shortageRate}。`;
    const abstractP3 = `按照“一主两新三支撑”产业布局，六大重点产业共吸纳就业超过${summary.topIndustriesShare}%。${townText}作为主要产业集聚区，合计吸纳就业占比达${summary.topTownsShare}%。${periodInfo.seasonalTheme ? periodInfo.seasonalTheme : ''}`;
    const abstractText = [abstractP1, abstractP2, abstractP3].join('\n');

    // 2. 第一章：总体用工概况（严格对齐 ReportOverview.tsx）
    const overviewTrendWord =
        summary.growthRate > 0 ? '稳健增长' : summary.growthRate < -1 ? '调整收缩' : '平稳运行';
    const overviewNetClause =
        summary.netGrowth >= 0
            ? `净增长${fmtNum(summary.netGrowth)}人`
            : `减少${fmtNum(Math.abs(summary.netGrowth))}人`;
    const overviewYoyClause =
        typeof summary.yoyGrowthRate === 'number'
            ? `，较上年同期${summary.yoyGrowthRate >= 0 ? '增长' : '回落'}${Math.abs(summary.yoyGrowthRate)}%`
            : '';
    const overviewTail =
        summary.growthRate >= 0
            ? '稳步巩固，显示出我市工业经济发展的良好韧性。'
            : '出现阶段性波动，需持续关注重点企业订单与用工需求变化。';

    const overviewParagraphs: string[] = [
        `${periodText}，天门市重点工业企业用工市场总体保持${overviewTrendWord}态势。${scopeText}累计新招员工${fmtNum(summary.totalNewHires)}人，较${baseLabel}${overviewNetClause}${overviewYoyClause}。从数据来看，企业用工规模${overviewTail}`,
    ];

    if (!periodInfo.isQuarterly && quarterlyBreakdown.length > 0) {
        const qSummaryParts = quarterlyBreakdown.map((q) => {
            const qoqText = q.qoqRate !== null ? `（环比${fmtSignedPct(q.qoqRate)}）` : '';
            return `${q.label}末在岗${fmtNum(q.endEmployees)}人、新招${fmtNum(q.newHires)}人${qoqText}`;
        });
        overviewParagraphs.push(`分季度来看，${qSummaryParts.join('；')}。`);
    }

    const overviewSection: MpReportSection = {
        id: 'overview',
        num: '一',
        title: '总体用工概况',
        paragraphs: overviewParagraphs,
        highlights: [
            { label: '调查企业数', value: `${summary.totalCompanies}家` },
            { label: `${endLabel}在岗规模`, value: `${fmtNum(summary.endEmployees)}人` },
            { label: `${scopeText}新招人数`, value: `${fmtNum(summary.totalNewHires)}人` },
            { label: `${endLabel}缺工率`, value: summary.shortageRate },
            {
                label: `较${baseLabel}净增长`,
                value: `${summary.netGrowth > 0 ? '+' : ''}${fmtNum(summary.netGrowth)}人（${fmtSignedPct(summary.growthRate)}）`,
            },
            {
                label: '同比变化率',
                value:
                    typeof summary.yoyGrowthRate === 'number'
                        ? fmtSignedPct(summary.yoyGrowthRate)
                        : '基期对照',
            },
        ],
    };

    // 3. 第二章：月度趋势分析（严格对齐 TrendAnalysis.tsx）
    const peakEmpItem =
        barTrendData.length > 0
            ? [...barTrendData].sort((a, b) => (b.total || 0) - (a.total || 0))[0]
            : null;
    const peakHireItem =
        barTrendData.length > 0
            ? [...barTrendData].sort((a, b) => (b.newHires || 0) - (a.newHires || 0))[0]
            : null;

    const trendEmpClause = peakEmpItem
        ? `在岗用工高点出现在${peakEmpItem.month}（达${fmtNum(peakEmpItem.total)}人）`
        : '用工规模保持平稳过渡';
    const trendHireClause =
        peakHireItem && peakHireItem.newHires > 0
            ? `，单月招聘峰值出现在${peakHireItem.month}（新招${fmtNum(peakHireItem.newHires)}人）。`
            : '。';
    const trendSection: MpReportSection = {
        id: 'trend',
        num: '二',
        title: '月度趋势分析',
        paragraphs: [
            `从月度趋势来看，${periodText}内${trendEmpClause}${trendHireClause}结合流失波动规律，建议在关键节点前置开展职业素养与技能提升培训，增强员工稳定性。`,
        ],
        highlights: [
            {
                label: '在岗峰值月',
                value: peakEmpItem ? `${peakEmpItem.month}（${fmtNum(peakEmpItem.total)}人）` : '—',
            },
            {
                label: '招聘峰值月',
                value:
                    peakHireItem && peakHireItem.newHires > 0
                        ? `${peakHireItem.month}（${fmtNum(peakHireItem.newHires)}人）`
                        : '—',
            },
            { label: `${scopeText}累计流失`, value: `${fmtNum(summary.totalResigned)}人` },
            { label: '期内流失率', value: `${summary.turnoverRateNum}%` },
        ],
    };

    // 4. 第三章：行业分布分析（严格对齐 IndustryDistribution.tsx）
    const distWithPct = distData.map((d) => ({
        name: d.name,
        value: d.value,
        percentage:
            summary.endEmployees > 0
                ? parseFloat(((d.value / summary.endEmployees) * 100).toFixed(1))
                : 0,
    }));
    const top1Ind = distWithPct[0];
    const top2Ind = distWithPct[1];
    const indDistParagraph = `从行业分布来看，${
        top1Ind
            ? `${top1Ind.name}产业在岗规模达${fmtNum(top1Ind.value)}人（占比${top1Ind.percentage}%），位居首位`
            : '重点制造产业吸纳就业人数最多'
    }${
        top2Ind
            ? `；${top2Ind.name}产业以${fmtNum(top2Ind.value)}人（占比${top2Ind.percentage}%）紧随其后。`
            : '。'
    }传统优势产业与新兴产业协同发力，产业就业结构持续优化。`;

    const industryDistSection: MpReportSection = {
        id: 'industry_dist',
        num: '三',
        title: '行业分布分析',
        paragraphs: [indDistParagraph],
        highlights: [
            {
                label: '首位用工产业',
                value: top1Ind ? `${top1Ind.name}（${top1Ind.percentage}%）` : '—',
            },
            {
                label: '第二大用工产业',
                value: top2Ind ? `${top2Ind.name}（${top2Ind.percentage}%）` : '—',
            },
            { label: '六大重点产业占比', value: `${summary.topIndustriesShare}%` },
        ],
    };

    // 5. 第四章：“一主两新三支撑”产业详细用工分析（严格对齐 IndustryAnalysis.tsx）
    const pillarIntro = `本章节基于实时跟踪调查数据，对“一主两新三支撑”六大重点产业在${periodText}内的用工情况进行详细分析，包括各产业在岗规模、增长表现与重点集聚乡镇。`;
    const pillarDetails = industryData.map((ind) => {
        const townsStr =
            ind.topTowns.length > 0
                ? `，主要集聚于${ind.topTowns.map((t) => `${t.name}（${fmtNum(t.employees)}人）`).join('、')}`
                : '';
        return `【${ind.category}·${ind.name}】监测企业${ind.companyCount}家，${endLabel}在岗${fmtNum(ind.endEmployees)}人（月均${fmtNum(ind.avgEmployees)}人），较${baseLabel}${fmtSignedPct(ind.growthRate)}，${scopeText}新招${fmtNum(ind.totalNewHires)}人，${endLabel}急缺${fmtNum(ind.totalVacancy)}人${townsStr}。`;
    });

    const fastestIndustry = summary.industryGrowthRates[0];
    const pillarSection: MpReportSection = {
        id: 'pillar_industries',
        num: '四',
        title: '“一主两新三支撑”产业分析',
        paragraphs: [pillarIntro, ...pillarDetails],
        highlights: [
            {
                label: '增速领先产业',
                value: fastestIndustry
                    ? `${fastestIndustry.name}（${fmtSignedPct(fastestIndustry.rate)}）`
                    : '—',
            },
            { label: '缺工率最高产业', value: summary.topShortageIndustry || '—' },
            { label: '流失率最高产业', value: summary.topTurnoverIndustry || '—' },
        ],
    };

    // 6. 第五章：区域分布分析（严格对齐 TownAnalysis.tsx）
    const t1 = townData[0];
    const t2 = townData[1];
    const townParagraph = t1
        ? `从区域分布来看，${t1.name}以${t1.companies}家企业、${endLabel}${fmtNum(t1.employees)}人的用工规模位居首位，占全市用工的${t1.percentage}%。${
              t2
                  ? `${t2.name}位居第二，拥有${t2.companies}家企业，${endLabel}用工${fmtNum(t2.employees)}人（占比${t2.percentage}%）。`
                  : ''
          }前两大集聚区合计吸纳全市${summary.topTownsShare}%的重点工业企业就业人口。`
        : '当期暂无分乡镇区域分布统计数据。';

    const townSection: MpReportSection = {
        id: 'region',
        num: '五',
        title: '区域分布分析',
        paragraphs: [townParagraph],
        highlights: townData.slice(0, 3).map((t, idx) => ({
            label: `第${idx + 1}集聚区·${t.name}`,
            value: `${fmtNum(t.employees)}人（${t.percentage}%）`,
        })),
    };

    // 7. 第六章：人才需求与薪酬参考（严格对齐 TalentAnalysis.tsx）
    const enrichedTalentData = talentData.map((row) => {
        let avgSalary = 0;
        if (row.type.includes('普工')) avgSalary = salaryBenchmarks.generalAvg;
        else if (row.type.includes('技工')) avgSalary = salaryBenchmarks.techAvg;
        else if (row.type.includes('管理')) avgSalary = salaryBenchmarks.mgmtAvg;
        return {
            type: row.type,
            count: row.count,
            percentage: row.percentage,
            avgSalary,
        };
    });

    const totalTalentShortage = talentData.reduce((s, x) => s + x.count, 0);
    const talentParagraphs: string[] = [];
    if (talentData.length === 0) {
        talentParagraphs.push('当期监测企业暂未上报分类岗位缺编明细。');
    } else {
        const breakdownDesc = talentData
            .map((t) => `${t.type}${fmtNum(t.count)}人（占${t.percentage}%）`)
            .join('、');
        talentParagraphs.push(
            `截至${endLabel}，全市上报分类急缺岗位合计${fmtNum(totalTalentShortage)}人，其中${breakdownDesc}。从人才需求结构来看，普工需求依然占据主体地位，反映出重点制造产业的用工特性；技工需求紧随其后，表明企业对技能型人才的需求日益迫切，管理及其他岗位需求相对平稳。`
        );
    }

    const salaryParts: string[] = [];
    if (salaryBenchmarks.generalAvg > 0) {
        salaryParts.push(`普工参考均薪${fmtNum(salaryBenchmarks.generalAvg)}元/月`);
    }
    if (salaryBenchmarks.techAvg > 0) {
        salaryParts.push(`技工参考均薪${fmtNum(salaryBenchmarks.techAvg)}元/月`);
    }
    if (salaryBenchmarks.mgmtAvg > 0) {
        salaryParts.push(`管理/销售参考均薪${fmtNum(salaryBenchmarks.mgmtAvg)}元/月`);
    }
    if (salaryParts.length > 0 || salaryBenchmarks.plannedRecruitment > 0) {
        const planText =
            salaryBenchmarks.plannedRecruitment > 0
                ? `下阶段监测企业计划招募人数合计${fmtNum(salaryBenchmarks.plannedRecruitment)}人`
                : '';
        const salText = salaryParts.length > 0 ? `样本企业报送${salaryParts.join('、')}` : '';
        talentParagraphs.push([planText, salText].filter(Boolean).join('；') + '。');
    }

    const talentHighlights: MpReportHighlight[] = [
        { label: `${endLabel}急缺合计`, value: `${fmtNum(totalTalentShortage || summary.endShortage)}人` },
        { label: '普工+技工占比', value: `${summary.talentGeneralTechPct}%` },
        {
            label: '计划招募人数',
            value: `${fmtNum(salaryBenchmarks.plannedRecruitment)}人`,
        },
    ];
    if (salaryBenchmarks.techAvg > 0) {
        talentHighlights.push({
            label: '技工参考均薪',
            value: `${fmtNum(salaryBenchmarks.techAvg)}元`,
        });
    }

    const talentSection: MpReportSection = {
        id: 'talent',
        num: '六',
        title: '人才需求与薪酬参考',
        paragraphs: talentParagraphs,
        highlights: talentHighlights,
    };

    // Industry Bars
    const industryBars: MpReportIndustryBar[] = distWithPct.map((d) => {
        const shortage = industryShortageMap.get(d.name) || 0;
        const denom = d.value + shortage;
        const sr = denom > 0 ? `${((shortage / denom) * 100).toFixed(1)}%` : '0.0%';
        const meta = getIndustryPolicyMeta(d.name);
        return {
            name: d.name,
            policyTag: meta?.tag || null,
            employees: d.value,
            sharePct: d.percentage,
            shortageRate: sr,
        };
    });

    // Town Bars
    const townBars: MpReportTownBar[] = townData.map((t) => ({
        name: t.name,
        employees: t.employees,
        sharePct: t.percentage,
        shortage: townShortageMap.get(t.name) || 0,
    }));

    // Period Options (only available ones so user switches cleanly)
    const formattedPeriodOptions = periodOptions
        .filter((opt) => opt.available)
        .map((opt) => ({
            value: opt.key,
            label: opt.shortLabel,
            subLabel: opt.subLabel,
            isComplete: opt.isComplete,
            statusBadge: opt.statusBadge,
        }));

    const hasStored = Boolean(
        storedConclusion &&
            (storedConclusion.conclusions.length > 0 || storedConclusion.suggestions.length > 0)
    );

    return {
        orgName: '天门市劳动就业管理局',
        reportDateLabel,
        years,
        activeYear: periodInfo.year,
        activePeriod: periodInfo.period,
        periodOptions: formattedPeriodOptions,
        header: {
            title: periodInfo.reportTitle,
            subtitle: periodInfo.reportSubtitle,
            periodLabel: periodInfo.periodLabel,
        },
        periodInfo,
        summary,
        quarterlyBreakdown,
        lineTrendData,
        barTrendData,
        distData: distWithPct,
        industryData,
        townData,
        talentData: enrichedTalentData,
        salaryBenchmarks,
        abstractText,
        sections: [
            overviewSection,
            trendSection,
            industryDistSection,
            pillarSection,
            townSection,
            talentSection,
        ],
        industryBars,
        townBars,
        talent: {
            breakdown: talentData,
            salaries: salaryBenchmarks,
        },
        conclusion: {
            hasStored,
            isManuallyEdited: Boolean(storedConclusion?.isManuallyEdited),
            updatedByName: storedConclusion?.updatedByName || null,
            updatedAt: storedConclusion?.updatedAt || null,
            conclusions: storedConclusion?.conclusions || [],
            suggestions: storedConclusion?.suggestions || [],
        },
    };
}
