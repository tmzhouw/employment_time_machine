import 'server-only';
import { getRawMonitoringRows, withDerivedCache } from './data';
import { INDUSTRY_POLICY_ORDER } from './constants';

export type ReportPeriodKey = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'annual';

export interface ReportPeriodOption {
    key: ReportPeriodKey;
    shortLabel: string;
    subLabel: string;
    available: boolean;
    isComplete: boolean;
    statusBadge: string | null;
    coveredMonths: number[];
}

export interface ReportPeriodDescriptor {
    year: string;
    period: ReportPeriodKey;
    isQuarterly: boolean;
    quarterNum: 1 | 2 | 3 | 4 | null;
    isComplete: boolean;
    startMonthNum: number;
    endMonthNum: number;
    reportTitle: string;
    reportSubtitle: string;
    exportFilenameBase: string;
    periodLabel: string;
    shortScopeText: string;
    endPointLabel: string;
    baselineLabel: string;
    seasonalTheme: string;
}

export interface QuarterlyBreakdownRow {
    key: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    label: string;
    monthSpan: string;
    isComplete: boolean;
    companyCount: number;
    avgEmployees: number;
    endEmployees: number;
    newHires: number;
    attrition: number;
    netFlow: number;
    endShortage: number;
    shortageRate: string;
    qoqRate: number | null;
}

const QUARTER_MONTHS: Record<'Q1' | 'Q2' | 'Q3' | 'Q4', number[]> = {
    Q1: [1, 2, 3],
    Q2: [4, 5, 6],
    Q3: [7, 8, 9],
    Q4: [10, 11, 12],
};

const QUARTER_CN: Record<1 | 2 | 3 | 4, string> = {
    1: '一',
    2: '二',
    3: '三',
    4: '四',
};

const SEASONAL_THEMES: Record<ReportPeriodKey, string> = {
    Q1: '一季度正值春节后返岗复工与“春风行动”集中招工关键窗口期，企业补员需求集中释放，返乡劳动力就地就近吸纳效应显著。',
    Q2: '二季度全市工业生产进入常态化稳产满产阶段，招工节奏由节后集中补员转向结构性稳岗留工与紧缺技工定向补充。',
    Q3: '三季度叠加高校毕业生就业季、暑期轮换及“金九银十”订单备货启动，重点制造企业阶段性扩产用工需求稳步抬升。',
    Q4: '四季度处于全年工业订单收官冲刺与岁末稳岗留工储备阶段，用工重心聚焦核心产线稳定运行与来年用工需求摸排。',
    annual: '纵观统计周期，全市重点工业企业围绕“一主两新三支撑”现代产业体系稳步推进稳岗扩岗，用工总量与产业集聚度保持较强韧性。',
};

function parseYearMonth(ymStr: string): { year: string; month: number } {
    const clean = (ymStr || '').slice(0, 7);
    const [y, m] = clean.split('-');
    return { year: y || '', month: Number(m) || 1 };
}

function getValidatedMonthsByYear(cleanData: any[]): Map<string, Map<number, string>> {
    // Group rows by year -> monthString, keeping months where >= 50% of that year's companies reported (or fallback if small)
    const yearCompanies = new Map<string, Set<string>>();
    const monthRowsCount = new Map<string, Set<string>>();
    const yearMonthKeyMap = new Map<string, Map<number, string>>();

    cleanData.forEach((r: any) => {
        const { year, month } = parseYearMonth(r.report_month);
        if (!/^\d{4}$/.test(year)) return;
        const cid = String(r.company_id || '');
        if (!cid) return;

        if (!yearCompanies.has(year)) yearCompanies.set(year, new Set());
        yearCompanies.get(year)!.add(cid);

        const fullDate = r.report_month;
        if (!monthRowsCount.has(fullDate)) monthRowsCount.set(fullDate, new Set());
        monthRowsCount.get(fullDate)!.add(cid);
    });

    monthRowsCount.forEach((cidSet, fullDate) => {
        const { year, month } = parseYearMonth(fullDate);
        const yearTotal = yearCompanies.get(year)?.size || 1;
        // Require >= 80% coverage to avoid stray incomplete future drafts
        if (cidSet.size / yearTotal >= 0.8 || yearTotal < 10) {
            if (!yearMonthKeyMap.has(year)) yearMonthKeyMap.set(year, new Map());
            yearMonthKeyMap.get(year)!.set(month, fullDate);
        }
    });

    return yearMonthKeyMap;
}

export async function getReportPeriodNavigation(requestedYear?: string, requestedPeriod?: string) {
    const cleanData = await getRawMonitoringRows();
    const yearMonthMap = getValidatedMonthsByYear(cleanData);

    const years = Array.from(yearMonthMap.keys()).sort((a, b) => Number(b) - Number(a));
    if (years.length === 0) {
        return null;
    }

    const activeYear = requestedYear && years.includes(requestedYear) ? requestedYear : years[0];
    const monthMapForYear = yearMonthMap.get(activeYear) || new Map<number, string>();
    const availableMonths = Array.from(monthMapForYear.keys()).sort((a, b) => a - b);
    const maxMonth = availableMonths[availableMonths.length - 1] || 1;

    const buildQuarterOption = (qKey: 'Q1' | 'Q2' | 'Q3' | 'Q4', qNum: 1 | 2 | 3 | 4): ReportPeriodOption => {
        const qMonths = QUARTER_MONTHS[qKey];
        const covered = qMonths.filter((m) => monthMapForYear.has(m));
        const available = covered.length > 0;
        const isComplete = covered.length === 3;
        const rangeStr = `${qMonths[0]}—${qMonths[2]}月`;

        let statusBadge: string | null = null;
        if (!available) {
            statusBadge = '待入库';
        } else if (!isComplete) {
            statusBadge = `截至${covered[covered.length - 1]}月`;
        }

        return {
            key: qKey,
            shortLabel: `第${QUARTER_CN[qNum]}季度`,
            subLabel: rangeStr,
            available,
            isComplete,
            statusBadge,
            coveredMonths: covered,
        };
    };

    const qOptions: ReportPeriodOption[] = [
        buildQuarterOption('Q1', 1),
        buildQuarterOption('Q2', 2),
        buildQuarterOption('Q3', 3),
        buildQuarterOption('Q4', 4),
    ];

    const annualComplete = availableMonths.includes(12) && availableMonths.length >= 12;
    const annualOption: ReportPeriodOption = {
        key: 'annual',
        shortLabel: annualComplete ? '年度总报告' : '年度阶段汇总',
        subLabel: annualComplete ? '1—12月全年' : `1—${maxMonth}月累计`,
        available: availableMonths.length > 0,
        isComplete: annualComplete,
        statusBadge: annualComplete ? '全年定稿' : `截至${maxMonth}月`,
        coveredMonths: availableMonths,
    };

    const periodOptions = [...qOptions, annualOption];

    // Smart default period selection:
    // - Complete 12-month year -> 'annual'
    // - Incomplete year (e.g. 2026 up to Oct) -> latest completed quarter (e.g. 'Q3'), fallback to latest available quarter
    let defaultPeriod: ReportPeriodKey = 'annual';
    if (!annualComplete) {
        const completedQuarters = qOptions.filter((q) => q.isComplete);
        if (completedQuarters.length > 0) {
            defaultPeriod = completedQuarters[completedQuarters.length - 1].key;
        } else {
            const firstAvailable = qOptions.find((q) => q.available);
            defaultPeriod = firstAvailable ? firstAvailable.key : 'annual';
        }
    }

    const validPeriodKeys: ReportPeriodKey[] = ['Q1', 'Q2', 'Q3', 'Q4', 'annual'];
    let activePeriod: ReportPeriodKey = defaultPeriod;
    if (requestedPeriod && validPeriodKeys.includes(requestedPeriod as ReportPeriodKey)) {
        const candidate = periodOptions.find((o) => o.key === requestedPeriod);
        if (candidate?.available) {
            activePeriod = candidate.key;
        }
    }

    return {
        years,
        activeYear,
        activePeriod,
        defaultPeriod,
        periodOptions,
        yearMonthMap,
    };
}

export async function getPeriodReportBundle(requestedYear?: string, requestedPeriod?: string) {
    return withDerivedCache(
        `periodReportBundle:${requestedYear || 'latest'}:${requestedPeriod || 'latest'}`,
        () => _getPeriodReportBundle(requestedYear, requestedPeriod)
    );
}

async function _getPeriodReportBundle(requestedYear?: string, requestedPeriod?: string) {
    const cleanData = await getRawMonitoringRows();
    if (cleanData.length === 0) return null;

    const nav = await getReportPeriodNavigation(requestedYear, requestedPeriod);
    if (!nav) return null;

    const { years, activeYear, activePeriod, periodOptions, yearMonthMap } = nav;
    const monthMapForYear = yearMonthMap.get(activeYear)!;
    const activeOption = periodOptions.find((o) => o.key === activePeriod)!;
    const coveredMonths = activeOption.coveredMonths;
    if (coveredMonths.length === 0) return null;

    const startMonthNum = coveredMonths[0];
    const endMonthNum = coveredMonths[coveredMonths.length - 1];
    const endMonthDateStr = monthMapForYear.get(endMonthNum)!;
    const startMonthDateStr = monthMapForYear.get(startMonthNum)!;

    const isQuarterly = activePeriod !== 'annual';
    const quarterNum = isQuarterly
        ? (Number(activePeriod.slice(1)) as 1 | 2 | 3 | 4)
        : null;
    const isComplete = activeOption.isComplete;

    // Determine baseline month for QoQ / Period growth:
    // - For Q2/Q3/Q4: previous quarter's last available month in same year (e.g. Q3 compares against June)
    // - For Q1: previous year's December if available, else January of Q1
    // - For Annual: January of the same year (年初在岗) as standard within-year start baseline
    let baselineDateStr = startMonthDateStr;
    let baselineLabel = '年初';
    if (isQuarterly && quarterNum) {
        if (quarterNum > 1) {
            const prevQEndMonth = (quarterNum - 1) * 3;
            const prevDate = monthMapForYear.get(prevQEndMonth);
            if (prevDate) {
                baselineDateStr = prevDate;
                baselineLabel = '上季末';
            } else {
                baselineLabel = '季初';
            }
        } else {
            const prevYearMap = yearMonthMap.get(String(Number(activeYear) - 1));
            const prevDec = prevYearMap?.get(12);
            if (prevDec) {
                baselineDateStr = prevDec;
                baselineLabel = '上年末';
            } else {
                baselineLabel = '季初';
            }
        }
    } else {
        baselineLabel = '年初';
    }

    // YoY same-month last year (e.g. 2026-09 vs 2025-09, or 2025-12 vs 2024-12)
    const prevYearStr = String(Number(activeYear) - 1);
    const yoyDateStr = yearMonthMap.get(prevYearStr)?.get(endMonthNum) || null;

    // Build Period Descriptor (all titles & labels adapt seamlessly)
    let reportTitle = '';
    let periodLabel = '';
    let shortScopeText = '';
    let endPointLabel = '';
    let exportFilenameBase = '';

    if (isQuarterly && quarterNum) {
        const qCn = QUARTER_CN[quarterNum];
        const qMonths = QUARTER_MONTHS[activePeriod as 'Q1' | 'Q2' | 'Q3' | 'Q4'];
        if (isComplete) {
            reportTitle = `天门市${activeYear}年第${qCn}季度用工情况分析报告`;
            periodLabel = `${activeYear}年第${qCn}季度（${qMonths[0]}—${qMonths[2]}月）`;
            shortScopeText = '本季度';
            endPointLabel = '季末';
            exportFilenameBase = `天门市${activeYear}年第${qCn}季度用工情况分析报告`;
        } else {
            const span =
                startMonthNum === endMonthNum
                    ? `${endMonthNum}月`
                    : `${startMonthNum}—${endMonthNum}月`;
            reportTitle = `天门市${activeYear}年第${qCn}季度（截至${endMonthNum}月）用工分析报告`;
            periodLabel = `${activeYear}年第${qCn}季度（截至${span}）`;
            shortScopeText = `本季（${span}）`;
            endPointLabel = `${endMonthNum}月末`;
            exportFilenameBase = `天门市${activeYear}年第${qCn}季度_截至${endMonthNum}月_用工分析报告`;
        }
    } else {
        if (isComplete) {
            reportTitle = `天门市${activeYear}年度用工情况分析报告`;
            periodLabel = `${activeYear}年全年（1—12月）`;
            shortScopeText = '全年';
            endPointLabel = '年末';
            exportFilenameBase = `天门市${activeYear}年度用工情况分析报告`;
        } else {
            const span = endMonthNum === 1 ? '1月' : `1—${endMonthNum}月`;
            reportTitle = `天门市${activeYear}年（${span}）用工情况阶段性分析报告`;
            periodLabel = `${activeYear}年${span}（阶段汇总）`;
            shortScopeText = `年内（${span}）`;
            endPointLabel = `${endMonthNum}月末`;
            exportFilenameBase = `天门市${activeYear}年1-${endMonthNum}月用工阶段性分析报告`;
        }
    }

    const periodInfo: ReportPeriodDescriptor = {
        year: activeYear,
        period: activePeriod,
        isQuarterly,
        quarterNum,
        isComplete,
        startMonthNum,
        endMonthNum,
        reportTitle,
        reportSubtitle: `统计范围：${periodLabel} · 全市重点工业企业直报监测`,
        exportFilenameBase,
        periodLabel,
        shortScopeText,
        endPointLabel,
        baselineLabel,
        seasonalTheme: SEASONAL_THEMES[activePeriod],
    };

    // Filter rows belonging to the selected period
    const coveredDateSet = new Set(coveredMonths.map((m) => monthMapForYear.get(m)!));
    const periodRows = cleanData.filter((r: any) => coveredDateSet.has(r.report_month));
    const endSnapshotRows = cleanData.filter((r: any) => r.report_month === endMonthDateStr);
    const baselineRows = cleanData.filter((r: any) => r.report_month === baselineDateStr);
    const yoyRows = yoyDateStr ? cleanData.filter((r: any) => r.report_month === yoyDateStr) : [];

    // Monthly totals inside period
    const monthlyAggregateMap = new Map<
        number,
        {
            monthNum: number;
            month: string;
            total: number;
            shortage: number;
            newHires: number;
            attrition: number;
        }
    >();
    coveredMonths.forEach((m) => {
        monthlyAggregateMap.set(m, {
            monthNum: m,
            month: `${m}月`,
            total: 0,
            shortage: 0,
            newHires: 0,
            attrition: 0,
        });
    });

    periodRows.forEach((r: any) => {
        const { month } = parseYearMonth(r.report_month);
        const slot = monthlyAggregateMap.get(month);
        if (!slot) return;
        slot.total += r.employees_total || 0;
        slot.shortage += r.shortage_total || 0;
        slot.newHires += r.recruited_new || 0;
        slot.attrition += r.resigned_total || 0;
    });

    const barTrendData = coveredMonths.map((m) => monthlyAggregateMap.get(m)!);

    // Line trend data: for quarterly (or 1-month partial quarter), prepend baseline point so trajectory from previous quarter-end is visible
    const baselineEmployees = baselineRows.reduce(
        (sum: number, r: any) => sum + (r.employees_total || 0),
        0
    );
    const lineTrendData =
        isQuarterly && baselineDateStr !== startMonthDateStr && baselineEmployees > 0
            ? [
                  {
                      month:
                          baselineLabel === '上年末'
                              ? '上年末'
                              : `${parseYearMonth(baselineDateStr).month}月末`,
                      total: baselineEmployees,
                      shortage: baselineRows.reduce(
                          (s: number, r: any) => s + (r.shortage_total || 0),
                          0
                      ),
                      newHires: 0,
                      attrition: 0,
                  },
                  ...barTrendData,
              ]
            : barTrendData;

    const totalCompanies = new Set(endSnapshotRows.map((r: any) => r.company_id)).size;
    const endEmployees = endSnapshotRows.reduce(
        (sum: number, r: any) => sum + (r.employees_total || 0),
        0
    );
    const avgEmployees = Math.round(
        barTrendData.reduce((sum, item) => sum + item.total, 0) / (barTrendData.length || 1)
    );
    const endShortage = endSnapshotRows.reduce(
        (sum: number, r: any) => sum + (r.shortage_total || 0),
        0
    );
    const totalNewHires = barTrendData.reduce((sum, item) => sum + item.newHires, 0);
    const totalResigned = barTrendData.reduce((sum, item) => sum + item.attrition, 0);

    const netGrowth = endEmployees - baselineEmployees;
    const growthRate =
        baselineEmployees > 0
            ? parseFloat(((netGrowth / baselineEmployees) * 100).toFixed(1))
            : 0;

    const yoyEmployees = yoyRows.reduce(
        (sum: number, r: any) => sum + (r.employees_total || 0),
        0
    );
    const yoyGrowthRate =
        yoyEmployees > 0
            ? parseFloat((((endEmployees - yoyEmployees) / yoyEmployees) * 100).toFixed(1))
            : null;
    const yoyNetDiff = yoyEmployees > 0 ? endEmployees - yoyEmployees : null;

    const shortageRateNum =
        endEmployees + endShortage > 0
            ? parseFloat(((endShortage / (endEmployees + endShortage)) * 100).toFixed(2))
            : 0;
    const shortageRate = `${shortageRateNum.toFixed(2)}%`;

    const turnoverRateNum =
        endEmployees > 0 ? parseFloat(((totalResigned / endEmployees) * 100).toFixed(1)) : 0;

    // Quarterly Breakdown Table (for Annual synthesis & cross-quarter reference)
    const quarterlyBreakdown: QuarterlyBreakdownRow[] = (
        ['Q1', 'Q2', 'Q3', 'Q4'] as const
    )
        .map((qKey, idx) => {
            const qNum = (idx + 1) as 1 | 2 | 3 | 4;
            const qMonths = QUARTER_MONTHS[qKey];
            const covered = qMonths.filter((m) => monthMapForYear.has(m));
            if (covered.length === 0) return null;

            const qEndMonth = covered[covered.length - 1];
            const qEndDate = monthMapForYear.get(qEndMonth)!;
            const qDateSet = new Set(covered.map((m) => monthMapForYear.get(m)!));
            const qRows = cleanData.filter((r: any) => qDateSet.has(r.report_month));
            const qEndRows = cleanData.filter((r: any) => r.report_month === qEndDate);

            const qMonthTotals = covered.map((m) => {
                const dStr = monthMapForYear.get(m)!;
                return qRows
                    .filter((r: any) => r.report_month === dStr)
                    .reduce((s: number, r: any) => s + (r.employees_total || 0), 0);
            });
            const qAvgEmp = Math.round(
                qMonthTotals.reduce((a, b) => a + b, 0) / (qMonthTotals.length || 1)
            );
            const qEndEmp = qEndRows.reduce(
                (s: number, r: any) => s + (r.employees_total || 0),
                0
            );
            const qNew = qRows.reduce((s: number, r: any) => s + (r.recruited_new || 0), 0);
            const qAtt = qRows.reduce((s: number, r: any) => s + (r.resigned_total || 0), 0);
            const qShort = qEndRows.reduce(
                (s: number, r: any) => s + (r.shortage_total || 0),
                0
            );
            const qShortRate =
                qEndEmp + qShort > 0
                    ? `${((qShort / (qEndEmp + qShort)) * 100).toFixed(2)}%`
                    : '0.00%';

            // Previous quarter end for QoQ
            let prevBaseDate: string | undefined;
            if (qNum > 1) {
                prevBaseDate = monthMapForYear.get((qNum - 1) * 3);
            } else {
                prevBaseDate = yearMonthMap.get(prevYearStr)?.get(12);
            }
            let qoqRate: number | null = null;
            if (prevBaseDate) {
                const prevEmp = cleanData
                    .filter((r: any) => r.report_month === prevBaseDate)
                    .reduce((s: number, r: any) => s + (r.employees_total || 0), 0);
                if (prevEmp > 0) {
                    qoqRate = parseFloat((((qEndEmp - prevEmp) / prevEmp) * 100).toFixed(1));
                }
            }

            const qComplete = covered.length === 3;
            const spanText = qComplete
                ? `${qMonths[0]}—${qMonths[2]}月`
                : covered.length === 1
                  ? `截至${covered[0]}月`
                  : `${covered[0]}—${qEndMonth}月`;

            return {
                key: qKey,
                label: `第${QUARTER_CN[qNum]}季度`,
                monthSpan: spanText,
                isComplete: qComplete,
                companyCount: new Set(qEndRows.map((r: any) => r.company_id)).size,
                avgEmployees: qAvgEmp,
                endEmployees: qEndEmp,
                newHires: qNew,
                attrition: qAtt,
                netFlow: qNew - qAtt,
                endShortage: qShort,
                shortageRate: qShortRate,
                qoqRate,
            };
        })
        .filter(Boolean) as QuarterlyBreakdownRow[];

    // Section 3: Industry Distribution (at period end snapshot, ordered by policy/scale)
    const indDistMap = new Map<string, number>();
    endSnapshotRows.forEach((r: any) => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || '其他';
        indDistMap.set(ind, (indDistMap.get(ind) || 0) + (r.employees_total || 0));
    });
    const distData = Array.from(indDistMap.entries())
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

    // Top 6 Policy Industries Share ("一主两新三支撑")
    const SIX_PILLARS = [
        '纺织服装',
        '生物医药化工',
        '电子信息',
        '装备制造',
        '新能源新材料',
        '农副产品深加工',
    ];
    let sixPillarsEmp = 0;
    endSnapshotRows.forEach((r: any) => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || '';
        if (SIX_PILLARS.some((p) => ind.includes(p))) {
            sixPillarsEmp += r.employees_total || 0;
        }
    });
    const topIndustriesShare =
        endEmployees > 0 ? parseFloat(((sixPillarsEmp / endEmployees) * 100).toFixed(1)) : 0;

    const nonOtherDist = distData.filter((d) => d.name !== '其他' && d.name !== '未知');
    const topIndustryName = nonOtherDist[0]?.name || '重点制造';
    const topIndustrySharePct =
        endEmployees > 0 && nonOtherDist[0]
            ? parseFloat(((nonOtherDist[0].value / endEmployees) * 100).toFixed(1))
            : 0;

    // Section 4: Detailed "一主两新三支撑" Industry Analysis (strictly scoped to period!)
    const CATEGORIES: Record<string, string[]> = {
        一主: ['纺织服装'],
        两新: ['生物医药化工', '电子信息'],
        三支撑: ['装备制造', '新能源新材料', '农副产品深加工'],
    };
    const getCategory = (indName: string) => {
        for (const [cat, list] of Object.entries(CATEGORIES)) {
            if (list.some((item) => indName.includes(item))) return cat;
        }
        return '其他';
    };
    const normalizePillar = (indName: string) => {
        if (!indName) return '其他';
        for (const target of SIX_PILLARS) {
            if (indName.includes(target)) return target;
        }
        return indName;
    };

    const industryData = SIX_PILLARS.map((pillarName) => {
        const indPeriodRows = periodRows.filter((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            return normalizePillar(comp?.industry || '') === pillarName;
        });
        const indEndRows = endSnapshotRows.filter((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            return normalizePillar(comp?.industry || '') === pillarName;
        });
        const indBaseRows = baselineRows.filter((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            return normalizePillar(comp?.industry || '') === pillarName;
        });

        if (indPeriodRows.length === 0 && indEndRows.length === 0) return null;

        const companyCount = new Set(indEndRows.map((r: any) => r.company_id)).size;

        const monthlySeries = coveredMonths.map((m) => {
            const dStr = monthMapForYear.get(m)!;
            const emp = indPeriodRows
                .filter((r: any) => r.report_month === dStr)
                .reduce((s: number, r: any) => s + (r.employees_total || 0), 0);
            return { month: `${m}月`, employees: emp };
        });
        const monthlyEmployees = monthlySeries.map((s) => s.employees);

        const indAvgEmp = Math.round(
            monthlyEmployees.reduce((a, b) => a + b, 0) / (monthlyEmployees.length || 1)
        );
        const indEndEmp = indEndRows.reduce(
            (s: number, r: any) => s + (r.employees_total || 0),
            0
        );
        const indBaseEmp = indBaseRows.reduce(
            (s: number, r: any) => s + (r.employees_total || 0),
            0
        );
        const indNetGrowth = indEndEmp - indBaseEmp;
        const indGrowthRate =
            indBaseEmp > 0
                ? parseFloat(((indNetGrowth / indBaseEmp) * 100).toFixed(1))
                : 0;
        const indNewHires = indPeriodRows.reduce(
            (s: number, r: any) => s + (r.recruited_new || 0),
            0
        );
        const indVacancy = indEndRows.reduce(
            (s: number, r: any) => s + (r.shortage_total || 0),
            0
        );

        const topCompanies = [...indEndRows]
            .sort((a: any, b: any) => (b.employees_total || 0) - (a.employees_total || 0))
            .slice(0, 5)
            .map((r: any) => {
                const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
                const compRows = indPeriodRows.filter(
                    (pr: any) => pr.company_id === r.company_id
                );
                return {
                    name: comp?.name || '未知',
                    avgEmployees: r.employees_total || 0,
                    newHires: compRows.reduce(
                        (s: number, x: any) => s + (x.recruited_new || 0),
                        0
                    ),
                    attrition: compRows.reduce(
                        (s: number, x: any) => s + (x.resigned_total || 0),
                        0
                    ),
                    vacancy: r.shortage_total || 0,
                };
            });

        const townMap = new Map<string, number>();
        indEndRows.forEach((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            const t = comp?.town || '其他';
            townMap.set(t, (townMap.get(t) || 0) + (r.employees_total || 0));
        });
        const topTownsForInd = Array.from(townMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name, employees]) => ({ name, employees }));

        return {
            category: getCategory(pillarName),
            name: pillarName,
            companyCount,
            avgEmployees: indAvgEmp,
            endEmployees: indEndEmp,
            growthRate: indGrowthRate,
            totalNewHires: indNewHires,
            netGrowth: indNetGrowth,
            totalVacancy: indVacancy,
            monthlyEmployees,
            monthlySeries,
            topCompanies,
            topTowns: topTownsForInd,
        };
    }).filter(Boolean) as any[];

    // Industry shortage & turnover rankings for Conclusion
    let topShortageIndustry = '制造业';
    let maxIndShortRate = -1;
    let topTurnoverIndustry = '纺织服装';
    let maxIndTurnRate = -1;

    INDUSTRY_POLICY_ORDER.filter((n) => n !== '其他').forEach((indName) => {
        const endR = endSnapshotRows.filter((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            return (comp?.industry || '') === indName;
        });
        const perR = periodRows.filter((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            return (comp?.industry || '') === indName;
        });
        const emp = endR.reduce((s: number, r: any) => s + (r.employees_total || 0), 0);
        const sh = endR.reduce((s: number, r: any) => s + (r.shortage_total || 0), 0);
        const res = perR.reduce((s: number, r: any) => s + (r.resigned_total || 0), 0);
        if (emp > 0) {
            const sr = (sh / (emp + sh)) * 100;
            const tr = (res / emp) * 100;
            if (sr > maxIndShortRate) {
                maxIndShortRate = sr;
                topShortageIndustry = indName;
            }
            if (tr > maxIndTurnRate) {
                maxIndTurnRate = tr;
                topTurnoverIndustry = indName;
            }
        }
    });

    const industryGrowthRates = industryData
        .map((item) => ({ name: item.name, rate: item.growthRate }))
        .sort((a, b) => b.rate - a.rate);

    // Section 5: Town Analysis (at period end snapshot)
    const townGroupMap = new Map<string, { companies: number; employees: number }>();
    endSnapshotRows.forEach((r: any) => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const town = comp?.town || '其他';
        const cur = townGroupMap.get(town) || { companies: 0, employees: 0 };
        cur.companies += 1;
        cur.employees += r.employees_total || 0;
        townGroupMap.set(town, cur);
    });

    const sortedTownStats = Array.from(townGroupMap.entries())
        .map(([name, stat]) => ({ name, ...stat }))
        .sort((a, b) => b.employees - a.employees);

    const top10Towns = sortedTownStats.slice(0, 10);
    const restTowns = sortedTownStats.slice(10);
    const townData = top10Towns.map((t) => ({
        name: t.name,
        companies: t.companies,
        employees: t.employees,
        percentage:
            endEmployees > 0
                ? parseFloat(((t.employees / endEmployees) * 100).toFixed(1))
                : 0,
    }));
    if (restTowns.length > 0) {
        const otherEmp = restTowns.reduce((s, t) => s + t.employees, 0);
        const otherComp = restTowns.reduce((s, t) => s + t.companies, 0);
        townData.push({
            name: '其他乡镇',
            companies: otherComp,
            employees: otherEmp,
            percentage:
                endEmployees > 0
                    ? parseFloat(((otherEmp / endEmployees) * 100).toFixed(1))
                    : 0,
        });
    }

    const topTowns = sortedTownStats.slice(0, 2).map((t) => t.name);
    const topTownsEmp = sortedTownStats
        .slice(0, 2)
        .reduce((s, t) => s + t.employees, 0);
    const topTownsShare =
        endEmployees > 0 ? parseFloat(((topTownsEmp / endEmployees) * 100).toFixed(1)) : 0;

    // Section 6: Talent Demand & Salary Benchmarks (at period end snapshot)
    let generalShort = 0;
    let techShort = 0;
    let mgmtShort = 0;
    let plannedTotal = 0;
    const genSalaries: number[] = [];
    const techSalaries: number[] = [];
    const mgmtSalaries: number[] = [];

    endSnapshotRows.forEach((r: any) => {
        const detail =
            typeof r.shortage_detail === 'string'
                ? JSON.parse(r.shortage_detail)
                : r.shortage_detail || {};
        generalShort += Number(r.shortage_general) || Number(detail.general) || 0;
        techShort += Number(r.shortage_tech) || Number(detail.tech) || 0;
        mgmtShort +=
            Number(r.shortage_mgmt) ||
            Number(detail.mgmt) ||
            Number(detail.management) ||
            Number(detail.sales) ||
            0;
        plannedTotal += Number(r.planned_recruitment) || 0;

        if (Number(r.salary_general) > 0) genSalaries.push(Number(r.salary_general));
        if (Number(r.salary_tech) > 0) techSalaries.push(Number(r.salary_tech));
        if (Number(r.salary_mgmt) > 0) mgmtSalaries.push(Number(r.salary_mgmt));
    });

    const totalCategorizedShort = generalShort + techShort + mgmtShort;
    const rawTalentItems = [
        { type: '普工/操作工', count: generalShort },
        { type: '技能人才（技工）', count: techShort },
        { type: '管理/销售岗位', count: mgmtShort },
    ].filter((x) => x.count > 0);

    const talentData = rawTalentItems
        .map((x) => ({
            type: x.type,
            count: x.count,
            percentage:
                totalCategorizedShort > 0
                    ? parseFloat(((x.count / totalCategorizedShort) * 100).toFixed(1))
                    : 0,
        }))
        .sort((a, b) => b.count - a.count);

    const avgArr = (arr: number[]) =>
        arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

    const salaryBenchmarks = {
        generalAvg: avgArr(genSalaries),
        techAvg: avgArr(techSalaries),
        mgmtAvg: avgArr(mgmtSalaries),
        plannedRecruitment: plannedTotal,
    };

    const talentGeneralTechPct =
        totalCategorizedShort > 0
            ? parseFloat(
                  (((generalShort + techShort) / totalCategorizedShort) * 100).toFixed(0)
              )
            : 0;

    const growthTrend: 'up' | 'down' | 'stable' =
        growthRate > 1 ? 'up' : growthRate < -1 ? 'down' : 'stable';

    return {
        years,
        periodOptions,
        periodInfo,
        summary: {
            totalCompanies,
            endEmployees,
            avgEmployees,
            baselineEmployees,
            totalNewHires,
            totalResigned,
            netGrowth,
            growthRate,
            yoyEmployees,
            yoyGrowthRate,
            yoyNetDiff,
            endShortage,
            shortageRate,
            shortageRateNum,
            turnoverRateNum,
            topIndustriesShare,
            topIndustryName,
            topIndustrySharePct,
            topTowns,
            topTownsShare,
            topShortageIndustry,
            topTurnoverIndustry,
            talentGeneralTechPct,
            industryGrowthRates,
            growthTrend,
        },
        quarterlyBreakdown,
        lineTrendData,
        barTrendData,
        distData,
        industryData,
        townData,
        talentData,
        salaryBenchmarks,
    };
}
