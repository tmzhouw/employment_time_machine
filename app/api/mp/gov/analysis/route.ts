import { NextRequest, NextResponse } from 'next/server';
import {
    requireMpGovUser,
    assertTownScope,
    resolveEffectiveTown,
    parseShortageDetail,
    buildWeakEtag,
    isIfNoneMatchHit,
    createNotModifiedResponse,
    jsonWithEtag,
} from '@/lib/mp-guard';
import { isAdminRole } from '@/lib/session-utils';
import {
    getMultiYearTrendData,
    getYearOverYearComparison,
    getQuarterlyBreakdown,
    getSeasonalStats,
    getTownStats,
    getTownDetail,
    getIndustryStats,
    getIndustryDetail,
    getRawMonitoringRows,
    filterToValidatedMonths,
    getDataVersion,
    getCompanySnapshotMap,
} from '@/lib/data';
import { getIndustryPolicyMeta } from '@/lib/constants';

const VALID_DIMS = new Set([
    'trends',
    'geography',
    'town_detail',
    'industry',
    'industry_detail',
    'talent',
    'comparison',
]);

interface IndustryRecruitedCache {
    version: string;
    byScope: Map<string, Map<string, number>>;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmMpIndustryRecruitedCache: IndustryRecruitedCache | undefined;
}

function getIndustryRecruitedMapCache(version: string): Map<string, Map<string, number>> {
    if (
        !globalThis.__etmMpIndustryRecruitedCache ||
        globalThis.__etmMpIndustryRecruitedCache.version !== version
    ) {
        globalThis.__etmMpIndustryRecruitedCache = {
            version,
            byScope: new Map(),
        };
    }
    return globalThis.__etmMpIndustryRecruitedCache.byScope;
}

function unwrapCompany(row: any): { name?: string; industry?: string; town?: string } {
    return (Array.isArray(row?.companies) ? row.companies[0] : row?.companies) || {};
}

async function buildCompanyIdLookup(): Promise<Map<string, string>> {
    const snapshotMap = await getCompanySnapshotMap();
    const map = new Map<string, string>();
    for (const comp of snapshotMap.values()) {
        if (comp.name && comp.id && !map.has(comp.name)) {
            map.set(comp.name, comp.id);
        }
    }
    return map;
}

/**
 * 乡镇专干查看行业详情时，仅汇总本乡镇范围内的该行业监测数据，防止泄露外镇企业信息
 */
async function getScopedIndustryDetail(industryName: string, townName: string) {
    const allRows = filterToValidatedMonths(await getRawMonitoringRows());
    const rows = allRows.filter((r: any) => {
        const comp = unwrapCompany(r);
        return comp.industry === industryName && (comp.town || '其他') === townName;
    });

    if (rows.length === 0) {
        return {
            name: industryName,
            policyTag: getIndustryPolicyMeta(industryName)?.tag || null,
            companyCount: 0,
            avgMonthlyEmployees: 0,
            yearGrowthRate: 0,
            annualGrowthRate: 0,
            totalRecruited: 0,
            totalResigned: 0,
            netGrowth: 0,
            monthlyTrend: [],
            monthlySeries: [],
            topCompanies: [],
            townDistribution: [],
            talentStructure: { general: 0, tech: 0, mgmt: 0 },
        };
    }

    rows.sort((a: any, b: any) =>
        String(a.report_month || '').localeCompare(String(b.report_month || ''))
    );

    const monthMap = new Map<
        string,
        { employees: number; recruited: number; resigned: number; shortage: number }
    >();
    const companyMap = new Map<
        string,
        {
            companyId: string;
            months: number;
            totalEmployees: number;
            totalRecruited: number;
            totalResigned: number;
            latestShortage: number;
            latestRow: any;
        }
    >();

    for (const r of rows) {
        const month = String(r.report_month || '').slice(0, 7);
        const comp = unwrapCompany(r);
        const compName = comp.name || '未知';

        if (!monthMap.has(month)) {
            monthMap.set(month, { employees: 0, recruited: 0, resigned: 0, shortage: 0 });
        }
        const m = monthMap.get(month)!;
        m.employees += Number(r.employees_total) || 0;
        m.recruited += Number(r.recruited_new) || 0;
        m.resigned += Number(r.resigned_total) || 0;
        m.shortage += Number(r.shortage_total) || 0;

        if (!companyMap.has(compName)) {
            companyMap.set(compName, {
                companyId: String(r.company_id || ''),
                months: 0,
                totalEmployees: 0,
                totalRecruited: 0,
                totalResigned: 0,
                latestShortage: 0,
                latestRow: r,
            });
        }
        const c = companyMap.get(compName)!;
        c.months += 1;
        c.totalEmployees += Number(r.employees_total) || 0;
        c.totalRecruited += Number(r.recruited_new) || 0;
        c.totalResigned += Number(r.resigned_total) || 0;
        c.latestShortage = Number(r.shortage_total) || 0;
        c.latestRow = r;
    }

    const monthlyTrend = Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, d]) => ({
            month,
            monthLabel: `${parseInt(month.split('-')[1], 10) || 1}月`,
            ...d,
        }));
    const recentTrend = monthlyTrend.slice(-12);

    const avgMonthlyEmployees =
        monthlyTrend.length > 0
            ? Math.round(
                  monthlyTrend.reduce((s, m) => s + m.employees, 0) / monthlyTrend.length
              )
            : 0;
    const firstEmp = monthlyTrend[0]?.employees || 0;
    const lastEmp = monthlyTrend[monthlyTrend.length - 1]?.employees || 0;
    const yearGrowthRate =
        firstEmp > 0 ? parseFloat((((lastEmp - firstEmp) / firstEmp) * 100).toFixed(1)) : 0;
    const totalRecruited = monthlyTrend.reduce((s, m) => s + m.recruited, 0);
    const totalResigned = monthlyTrend.reduce((s, m) => s + m.resigned, 0);

    const talentStructure = { general: 0, tech: 0, mgmt: 0 };
    const topCompanies = Array.from(companyMap.entries())
        .map(([name, c]) => {
            const sd = parseShortageDetail(c.latestRow?.shortage_detail);
            talentStructure.general += sd.general;
            talentStructure.tech += sd.tech;
            talentStructure.mgmt += sd.mgmt;
            return {
                companyId: c.companyId,
                name,
                avgEmployees: Math.round(c.totalEmployees / Math.max(c.months, 1)),
                totalRecruited: c.totalRecruited,
                totalResigned: c.totalResigned,
                currentShortage: c.latestShortage,
                talentStructure: {
                    general: sd.general,
                    tech: sd.tech,
                    mgmt: sd.mgmt,
                },
            };
        })
        .sort((a, b) => b.avgEmployees - a.avgEmployees)
        .slice(0, 5);

    return {
        name: industryName,
        policyTag: getIndustryPolicyMeta(industryName)?.tag || null,
        companyCount: companyMap.size,
        avgMonthlyEmployees,
        yearGrowthRate,
        annualGrowthRate: yearGrowthRate,
        totalRecruited,
        totalResigned,
        netGrowth: totalRecruited - totalResigned,
        monthlyTrend: recentTrend,
        monthlySeries: recentTrend,
        topCompanies,
        townDistribution: [{ town: townName, avgEmployees: avgMonthlyEmployees }],
        talentStructure,
    };
}

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const isTownAdmin = user.role === 'TOWN_ADMIN';
    const lockedTown = isTownAdmin ? (user.town || '').trim() : '';
    const canReview = isAdminRole(user.role);

    try {
        const sp = request.nextUrl.searchParams;
        const dim = (sp.get('dim') || 'trends').trim().toLowerCase();
        const requestedTown = sp.get('town')?.trim();

        // 辖区越权显式拦截：TOWN_ADMIN 传入非本镇 town 一律返回 403
        const townScopeErr = assertTownScope(user, requestedTown);
        if (townScopeErr) return townScopeErr;

        if (!VALID_DIMS.has(dim)) {
            return NextResponse.json(
                { error: `不支持的分析维度: ${dim}` },
                { status: 400 }
            );
        }

        const requestedName = (sp.get('name') || '').trim();
        if (dim === 'town_detail') {
            if (!requestedName) {
                return NextResponse.json({ error: '请提供乡镇名称' }, { status: 400 });
            }
            const detailScopeErr = assertTownScope(user, requestedName);
            if (detailScopeErr) return detailScopeErr;
        } else if (dim === 'industry_detail' && !requestedName) {
            return NextResponse.json({ error: '请提供行业名称' }, { status: 400 });
        }

        const effectiveTown = resolveEffectiveTown(user, requestedTown);
        const etagParams = {
            dim,
            town: effectiveTown,
            industry: (sp.get('industry') || '').trim(),
            name: requestedName,
            mode: (sp.get('mode') || '').trim(),
            items: (sp.get('items') || '').trim(),
        };

        const preVersion = getDataVersion();
        const preEtag = buildWeakEtag({
            dataVersion: preVersion,
            route: '/api/mp/gov/analysis',
            user,
            effectiveTown,
            canReview,
            params: etagParams,
        });
        if (isIfNoneMatchHit(request, preEtag)) {
            return createNotModifiedResponse(preEtag);
        }

        const respond = (payload: unknown) => {
            const postVersion = getDataVersion();
            const finalEtag =
                postVersion === preVersion
                    ? preEtag
                    : buildWeakEtag({
                          dataVersion: postVersion,
                          route: '/api/mp/gov/analysis',
                          user,
                          effectiveTown,
                          canReview,
                          params: etagParams,
                      });
            return jsonWithEtag(payload, finalEtag);
        };

        // 1. 跨年趋势维度
        if (dim === 'trends') {
            const requestedIndustry = sp.get('industry')?.trim();

            const filters: { town?: string; industry?: string } = {};
            if (effectiveTown !== '全部') filters.town = effectiveTown;
            if (requestedIndustry && requestedIndustry !== '全部') {
                filters.industry = requestedIndustry;
            }

            const [multiYearSeries, yoyRaw, rawQuarterlyData, rawSeasonalData] = await Promise.all([
                getMultiYearTrendData(filters),
                getYearOverYearComparison(filters),
                getQuarterlyBreakdown(filters),
                getSeasonalStats(filters),
            ]);

            const yearComparison = Object.keys(yoyRaw)
                .sort()
                .map((year) => ({
                    year,
                    ...yoyRaw[year],
                    netGrowth: (yoyRaw[year]?.totalRecruited || 0) - (yoyRaw[year]?.totalResigned || 0),
                }));

            // 最新年度 YTD 汇总（供多年趋势图底部 4 格汇总条使用）
            const latestPoint =
                multiYearSeries.length > 0 ? multiYearSeries[multiYearSeries.length - 1] : null;
            const latestYear = latestPoint ? latestPoint.month.slice(0, 4) : '';
            const latestYearSeries = latestYear
                ? multiYearSeries.filter((p) => p.month.startsWith(latestYear))
                : [];
            const firstOfYearPoint = latestYearSeries[0] || null;
            const latestEmployees = latestPoint?.employees || 0;
            const firstEmployees = firstOfYearPoint?.employees || 0;
            const empChangeFromYearStart = latestEmployees - firstEmployees;
            const empChangePct =
                firstEmployees > 0
                    ? parseFloat(((empChangeFromYearStart / firstEmployees) * 100).toFixed(1))
                    : 0;
            const ytdRecruited = latestYearSeries.reduce((s, p) => s + (p.recruited || 0), 0);
            const ytdResigned = latestYearSeries.reduce((s, p) => s + (p.resigned || 0), 0);

            const ytdSummary = {
                latestYear,
                latestMonthLabel: latestPoint?.monthLabel || '—',
                latestEmployees,
                latestShortage: latestPoint?.shortage || 0,
                empChangeFromYearStart,
                empChangePct,
                ytdRecruited,
                ytdResigned,
                ytdNetGrowth: ytdRecruited - ytdResigned,
            };

            // 季度数据补 avgShortage 与 label，并计算 3 项极值卡
            const quarterlyData = rawQuarterlyData.map((q) => ({
                ...q,
                label: `${q.year} ${q.quarter}`,
                avgShortage: q.shortage,
            }));

            const pickPeak = (field: 'recruited' | 'resigned' | 'avgShortage') => {
                if (quarterlyData.length === 0) return null;
                const best = [...quarterlyData].sort((a, b) => b[field] - a[field])[0];
                return {
                    label: best.label,
                    year: best.year,
                    quarter: best.quarter,
                    value: best[field],
                };
            };

            const quarterlyPeaks = {
                peakRecruit: pickPeak('recruited'),
                peakResign: pickPeak('resigned'),
                peakShortage: pickPeak('avgShortage'),
            };

            // 季节性数据与 3 张研判建议卡（1:1 对齐 Web SeasonalAnalysis.tsx）
            const seasonalData = rawSeasonalData.map((s) => ({
                ...s,
                label: `${s.month}月`,
            }));

            const peakRecSeason =
                seasonalData.length > 0
                    ? [...seasonalData].sort((a, b) => b.avgRecruited - a.avgRecruited)[0]
                    : null;
            const peakResSeason =
                seasonalData.length > 0
                    ? [...seasonalData].sort((a, b) => b.avgResigned - a.avgResigned)[0]
                    : null;

            const seasonalInsights = {
                goldenPeriod: peakRecSeason
                    ? {
                          month: peakRecSeason.month,
                          label: `${peakRecSeason.month}月`,
                          avgRecruited: peakRecSeason.avgRecruited,
                          description: `平均招工达 ${peakRecSeason.avgRecruited.toLocaleString('en-US')} 人，是全年招聘最活跃的窗口期。`,
                      }
                    : null,
                riskPeriod: peakResSeason
                    ? {
                          month: peakResSeason.month,
                          label: `${peakResSeason.month}月`,
                          avgResigned: peakResSeason.avgResigned,
                          description: `平均流失达 ${peakResSeason.avgResigned.toLocaleString('en-US')} 人，建议提前1个月启动储备招聘或留人预案。`,
                      }
                    : null,
                advice: '上半年招聘活跃度普遍高于下半年，建议在春节前后（一季度）集中开展春风行动专场招聘，并在流失高峰前前置稳岗留人措施。',
            };

            return respond({
                dim: 'trends',
                multiYearSeries,
                ytdSummary,
                yearComparison,
                quarterlyData,
                quarterlyPeaks,
                seasonalData,
                seasonalInsights,
            });
        }

        // 2. 地域分布维度
        if (dim === 'geography') {
            const rawTownStats = await getTownStats();
            const townStats =
                isTownAdmin && lockedTown
                    ? rawTownStats.filter((t) => t.name === lockedTown)
                    : rawTownStats;

            const totalEmployees = townStats.reduce((sum, t) => sum + t.totalEmployees, 0);
            const totalShortage = townStats.reduce((sum, t) => sum + t.shortageCount, 0);
            const maxShortageTown =
                [...townStats].sort((a, b) => b.shortageCount - a.shortageCount)[0] || null;
            const maxCompanyTown =
                [...townStats].sort((a, b) => b.companyCount - a.companyCount)[0] || null;

            return respond({
                dim: 'geography',
                summary: {
                    totalTowns: townStats.length,
                    totalEmployees,
                    totalShortage,
                    maxShortageTown: maxShortageTown
                        ? {
                              name: maxShortageTown.name,
                              shortageCount: maxShortageTown.shortageCount,
                              shortageRate: maxShortageTown.shortageRate,
                          }
                        : null,
                    maxCompanyTown: maxCompanyTown
                        ? {
                              name: maxCompanyTown.name,
                              companyCount: maxCompanyTown.companyCount,
                              totalEmployees: maxCompanyTown.totalEmployees,
                          }
                        : null,
                },
                townStats,
            });
        }

        // 3. 乡镇详情半屏抽屉
        if (dim === 'town_detail') {
            const name = requestedName;
            const [rawDetail, companyIdMap] = await Promise.all([
                getTownDetail(name),
                buildCompanyIdLookup(),
            ]);

            const detail = {
                ...rawDetail,
                annualGrowthRate: rawDetail.yearGrowthRate,
                monthlySeries: rawDetail.monthlyTrend,
                topCompanies: rawDetail.topCompanies.map((c) => ({
                    ...c,
                    companyId: companyIdMap.get(c.name) || null,
                })),
            };

            return respond({ dim: 'town_detail', detail });
        }

        // 4. 行业洞察维度
        if (dim === 'industry') {
            const filters = isTownAdmin && lockedTown ? { town: lockedTown } : undefined;
            const scopeKey = isTownAdmin && lockedTown ? lockedTown : 'ALL';
            const recCachePre = getIndustryRecruitedMapCache(preVersion);
            let recruitedByIndustry = recCachePre.get(scopeKey);

            let rawStats: Awaited<ReturnType<typeof getIndustryStats>>;
            if (recruitedByIndustry) {
                rawStats = await getIndustryStats(filters);
            } else {
                const [statsResult, unvalidatedRows] = await Promise.all([
                    getIndustryStats(filters),
                    getRawMonitoringRows(),
                ]);
                const rawRows = filterToValidatedMonths(unvalidatedRows);
                rawStats = statsResult;
                recruitedByIndustry = new Map<string, number>();
                for (const r of rawRows) {
                    const comp = unwrapCompany(r);
                    if (isTownAdmin && lockedTown && (comp.town || '其他') !== lockedTown) {
                        continue;
                    }
                    const indName = comp.industry || '其他';
                    recruitedByIndustry.set(
                        indName,
                        (recruitedByIndustry.get(indName) || 0) + (Number(r.recruited_new) || 0)
                    );
                }
                const recCachePost = getIndustryRecruitedMapCache(getDataVersion());
                recCachePost.set(scopeKey, recruitedByIndustry);
            }

            const industryStats = rawStats.map((item) => ({
                ...item,
                avgCompanySize: item.avgEmployeesPerCompany,
                totalRecruited: recruitedByIndustry!.get(item.name) || 0,
                policyTag: getIndustryPolicyMeta(item.name)?.tag || null,
            }));

            const totalEmployees = industryStats.reduce((sum, x) => sum + x.totalEmployees, 0);
            const totalShortage = industryStats.reduce((sum, x) => sum + x.shortageCount, 0);
            const highestShortage =
                [...industryStats].sort((a, b) => b.shortageRate - a.shortageRate)[0] || null;
            const highestTurnover =
                [...industryStats].sort((a, b) => b.turnoverRate - a.turnoverRate)[0] || null;

            return respond({
                dim: 'industry',
                summary: {
                    totalIndustries: industryStats.length,
                    totalEmployees,
                    totalShortage,
                    highestShortage: highestShortage
                        ? {
                              name: highestShortage.name,
                              shortageRate: highestShortage.shortageRate,
                              policyTag: highestShortage.policyTag,
                          }
                        : null,
                    highestTurnover: highestTurnover
                        ? {
                              name: highestTurnover.name,
                              turnoverRate: highestTurnover.turnoverRate,
                              policyTag: highestTurnover.policyTag,
                          }
                        : null,
                },
                industryStats,
            });
        }

        // 5. 行业详情半屏抽屉
        if (dim === 'industry_detail') {
            const name = requestedName;

            if (isTownAdmin && lockedTown) {
                const detail = await getScopedIndustryDetail(name, lockedTown);
                return respond({ dim: 'industry_detail', detail });
            }

            const [rawDetail, companyIdMap] = await Promise.all([
                getIndustryDetail(name),
                buildCompanyIdLookup(),
            ]);

            const detail = {
                ...rawDetail,
                annualGrowthRate: rawDetail.yearGrowthRate,
                policyTag: getIndustryPolicyMeta(rawDetail.name)?.tag || null,
                monthlySeries: rawDetail.monthlyTrend,
                topCompanies: rawDetail.topCompanies.map((c) => ({
                    ...c,
                    companyId: companyIdMap.get(c.name) || null,
                })),
            };

            return respond({ dim: 'industry_detail', detail });
        }

        // 6. 人才需求与薪酬维度（对齐 Web TalentAnalysisClient.tsx）
        if (dim === 'talent') {
            const filters = isTownAdmin && lockedTown ? { town: lockedTown } : undefined;
            const stats = await getIndustryStats(filters);

            let shortage = 0;
            let general = 0;
            let tech = 0;
            let mgmt = 0;
            let planned = 0;

            let genSalSum = 0;
            let genSalWeight = 0;
            let techSalSum = 0;
            let techSalWeight = 0;
            let mgmtSalSum = 0;
            let mgmtSalWeight = 0;

            for (const s of stats) {
                shortage += s.shortageCount || 0;
                general += s.talentStructure?.general || 0;
                tech += s.talentStructure?.tech || 0;
                mgmt += s.talentStructure?.mgmt || 0;
                planned += s.plannedRecruitment || 0;

                const weight = Math.max(1, s.salarySampleCount || 1);
                if (s.salaryGeneralAvg > 0) {
                    genSalSum += s.salaryGeneralAvg * weight;
                    genSalWeight += weight;
                }
                if (s.salaryTechAvg > 0) {
                    techSalSum += s.salaryTechAvg * weight;
                    techSalWeight += weight;
                }
                if (s.salaryMgmtAvg > 0) {
                    mgmtSalSum += s.salaryMgmtAvg * weight;
                    mgmtSalWeight += weight;
                }
            }

            const totals = {
                shortage,
                general,
                tech,
                mgmt,
                planned,
                generalSalaryAvg: genSalWeight > 0 ? Math.round(genSalSum / genSalWeight) : 0,
                techSalaryAvg: techSalWeight > 0 ? Math.round(techSalSum / techSalWeight) : 0,
                mgmtSalaryAvg: mgmtSalWeight > 0 ? Math.round(mgmtSalSum / mgmtSalWeight) : 0,
            };

            const pieData = [
                { name: '普工/操作工', value: general, color: '#2563EB' },
                { name: '技能人才（技工）', value: tech, color: '#0EA5E9' },
                { name: '管理/销售岗位', value: mgmt, color: '#10B981' },
            ];

            const topShortageIndustries = [...stats]
                .sort((a, b) => b.shortageCount - a.shortageCount)
                .slice(0, 8)
                .map((s) => ({
                    name: s.name,
                    policyTag: getIndustryPolicyMeta(s.name)?.tag || null,
                    shortageCount: s.shortageCount,
                    general: s.talentStructure?.general || 0,
                    tech: s.talentStructure?.tech || 0,
                    mgmt: s.talentStructure?.mgmt || 0,
                }));

            const salaryByIndustry = stats
                .filter(
                    (s) => s.salaryGeneralAvg > 0 || s.salaryTechAvg > 0 || s.salaryMgmtAvg > 0
                )
                .map((s) => ({
                    name: s.name,
                    policyTag: getIndustryPolicyMeta(s.name)?.tag || null,
                    generalAvg: s.salaryGeneralAvg || 0,
                    techAvg: s.salaryTechAvg || 0,
                    mgmtAvg: s.salaryMgmtAvg || 0,
                    sampleCount: s.salarySampleCount || 0,
                }));

            const plannedByIndustry = [...stats]
                .filter((s) => (s.plannedRecruitment || 0) > 0)
                .sort((a, b) => b.plannedRecruitment - a.plannedRecruitment)
                .slice(0, 8)
                .map((s) => ({
                    name: s.name,
                    policyTag: getIndustryPolicyMeta(s.name)?.tag || null,
                    plannedRecruitment: s.plannedRecruitment,
                }));

            const industryTable = [...stats]
                .sort((a, b) => b.shortageCount - a.shortageCount)
                .map((s) => {
                    const g = s.talentStructure?.general || 0;
                    const t = s.talentStructure?.tech || 0;
                    const m = s.talentStructure?.mgmt || 0;
                    const denom = s.shortageCount > 0 ? s.shortageCount : g + t + m;
                    const techSharePct =
                        denom > 0 ? parseFloat(((t / denom) * 100).toFixed(1)) : 0;
                    return {
                        name: s.name,
                        policyTag: getIndustryPolicyMeta(s.name)?.tag || null,
                        shortageTotal: s.shortageCount || 0,
                        general: g,
                        tech: t,
                        mgmt: m,
                        techSharePct,
                        plannedRecruitment: s.plannedRecruitment || 0,
                        salaryGeneral: s.salaryGeneralAvg || 0,
                        salaryTech: s.salaryTechAvg || 0,
                        salaryMgmt: s.salaryMgmtAvg || 0,
                    };
                });

            return respond({
                dim: 'talent',
                totals,
                pieData,
                topShortageIndustries,
                salaryByIndustry,
                salarySampleCount: salaryByIndustry.length,
                plannedByIndustry,
                industryTable,
            });
        }

        // 7. 横向对比维度（行业对比 / 乡镇对比）
        if (dim === 'comparison') {
            const mode: 'industry' | 'town' =
                sp.get('mode') === 'town' ? 'town' : 'industry';

            const [industryStats, rawTownStats] = await Promise.all([
                getIndustryStats(isTownAdmin && lockedTown ? { town: lockedTown } : undefined),
                getTownStats(),
            ]);

            const townStats =
                isTownAdmin && lockedTown
                    ? rawTownStats.filter((t) => t.name === lockedTown)
                    : rawTownStats;

            const allIndustries = industryStats.map((i) => i.name);
            const allTowns = townStats.map((t) => t.name);
            const validPool = mode === 'industry' ? allIndustries : allTowns;
            const validSet = new Set(validPool);

            const rawItemsParam = (sp.get('items') || '').trim();
            let selectedItems = rawItemsParam
                ? Array.from(
                      new Set(
                          rawItemsParam
                              .split(',')
                              .map((s) => s.trim())
                              .filter((s) => s && validSet.has(s))
                      )
                  ).slice(0, 5)
                : [];

            if (selectedItems.length === 0) {
                selectedItems = validPool.slice(0, 2);
            }

            const detailedItems = await Promise.all(
                selectedItems.map(async (itemName) => {
                    if (mode === 'industry') {
                        const detail =
                            isTownAdmin && lockedTown
                                ? await getScopedIndustryDetail(itemName, lockedTown)
                                : await getIndustryDetail(itemName);
                        const stat = industryStats.find((s) => s.name === itemName);
                        const latestShortage =
                            stat?.shortageCount ??
                            detail.monthlyTrend[detail.monthlyTrend.length - 1]?.shortage ??
                            0;
                        const totalEmployees =
                            stat?.totalEmployees ??
                            detail.monthlyTrend[detail.monthlyTrend.length - 1]?.employees ??
                            detail.avgMonthlyEmployees;
                        const shortageRate =
                            stat?.shortageRate ??
                            (totalEmployees + latestShortage > 0
                                ? parseFloat(
                                      (
                                          (latestShortage / (totalEmployees + latestShortage)) *
                                          100
                                      ).toFixed(2)
                                  )
                                : 0);
                        const turnoverRate =
                            stat?.turnoverRate ??
                            (detail.avgMonthlyEmployees > 0
                                ? parseFloat(
                                      (
                                          (detail.totalResigned / detail.avgMonthlyEmployees) *
                                          100
                                      ).toFixed(2)
                                  )
                                : 0);

                        return {
                            name: itemName,
                            mode: 'industry' as const,
                            policyTag: getIndustryPolicyMeta(itemName)?.tag || null,
                            companyCount: detail.companyCount,
                            avgMonthlyEmployees: detail.avgMonthlyEmployees,
                            totalEmployees,
                            yearGrowthRate: detail.yearGrowthRate,
                            annualGrowthRate: detail.yearGrowthRate,
                            totalRecruited: detail.totalRecruited,
                            totalResigned: detail.totalResigned,
                            netGrowth: detail.netGrowth,
                            shortageCount: latestShortage,
                            shortageRate,
                            turnoverRate,
                            monthlySeries: detail.monthlyTrend,
                        };
                    } else {
                        const detail = await getTownDetail(itemName);
                        const stat = townStats.find((s) => s.name === itemName);
                        const latestShortage =
                            stat?.shortageCount ??
                            detail.monthlyTrend[detail.monthlyTrend.length - 1]?.shortage ??
                            0;
                        const totalEmployees =
                            stat?.totalEmployees ??
                            detail.monthlyTrend[detail.monthlyTrend.length - 1]?.employees ??
                            detail.avgMonthlyEmployees;
                        const shortageRate =
                            stat?.shortageRate ??
                            (totalEmployees > 0
                                ? parseFloat(((latestShortage / totalEmployees) * 100).toFixed(2))
                                : 0);
                        const turnoverRate =
                            stat?.turnoverRate ??
                            (detail.avgMonthlyEmployees > 0
                                ? parseFloat(
                                      (
                                          (detail.totalResigned / detail.avgMonthlyEmployees) *
                                          100
                                      ).toFixed(2)
                                  )
                                : 0);

                        return {
                            name: itemName,
                            mode: 'town' as const,
                            policyTag: null,
                            companyCount: detail.companyCount,
                            avgMonthlyEmployees: detail.avgMonthlyEmployees,
                            totalEmployees,
                            yearGrowthRate: detail.yearGrowthRate,
                            annualGrowthRate: detail.yearGrowthRate,
                            totalRecruited: detail.totalRecruited,
                            totalResigned: detail.totalResigned,
                            netGrowth: detail.netGrowth,
                            shortageCount: latestShortage,
                            shortageRate,
                            turnoverRate,
                            monthlySeries: detail.monthlyTrend,
                        };
                    }
                })
            );

            // 归一化 0-100 五维能力雷达：[规模承载, 企业集聚, 招工活跃, 队伍稳定, 供需均衡]
            const poolForScale = mode === 'industry' ? industryStats : townStats;
            const maxEmp = Math.max(
                ...poolForScale.map((x) => x.totalEmployees),
                ...detailedItems.map((x) => x.totalEmployees),
                1
            );
            const maxComp = Math.max(
                ...poolForScale.map((x) => x.companyCount),
                ...detailedItems.map((x) => x.companyCount),
                1
            );
            const maxRecruited = Math.max(...detailedItems.map((x) => x.totalRecruited), 1);

            const results = detailedItems.map((item) => {
                const scaleScore = Math.round(
                    Math.min(100, Math.max(8, (item.totalEmployees / maxEmp) * 100))
                );
                const clusterScore = Math.round(
                    Math.min(100, Math.max(8, (item.companyCount / maxComp) * 100))
                );
                const recruitScore = Math.round(
                    Math.min(100, Math.max(8, (item.totalRecruited / maxRecruited) * 100))
                );
                const stabilityScore = Math.round(
                    Math.min(100, Math.max(10, 100 - (item.turnoverRate || 0) * 3))
                );
                const balanceScore = Math.round(
                    Math.min(100, Math.max(10, 100 - (item.shortageRate || 0) * 4))
                );

                return {
                    ...item,
                    radarScores: [
                        scaleScore,
                        clusterScore,
                        recruitScore,
                        stabilityScore,
                        balanceScore,
                    ],
                };
            });

            return respond({
                dim: 'comparison',
                allIndustries,
                allTowns,
                mode,
                selectedItems,
                radarIndicators: ['规模承载', '企业集聚', '招工活跃', '队伍稳定', '供需均衡'],
                results,
            });
        }

        return NextResponse.json(
            { error: `不支持的分析维度: ${dim}` },
            { status: 400 }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '获取全景分析数据失败，请稍后重试' },
            { status: 500 }
        );
    }
}
