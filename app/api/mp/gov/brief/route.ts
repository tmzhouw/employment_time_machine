import { NextRequest } from 'next/server';
import {
    requireMpGovUser,
    assertTownScope,
    resolveEffectiveTown,
    getShanghaiMonthContext,
    buildWeakEtag,
    isIfNoneMatchHit,
    createNotModifiedResponse,
    jsonWithEtag,
} from '@/lib/mp-guard';
import { isAdminRole, ROLE_LABELS, type SessionUser } from '@/lib/session-utils';
import {
    getCockpitFilterMeta,
    getReportSummary,
    getRawMonitoringRows,
    getDataVersion,
    getCompanySnapshotMap,
    type CompanySnapshot,
} from '@/lib/data';
import {
    INDUSTRY_POLICY_ORDER,
    getIndustryPolicyMeta,
} from '@/lib/constants';

const zhCollator = new Intl.Collator('zh-CN');
const BRIEF_DERIVED_CACHE_MAX = 64;

interface BriefDerivedCache {
    version: string;
    entries: Map<string, Record<string, any>>;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmMpBriefDerivedCache: BriefDerivedCache | undefined;
}

function getBriefDerivedCache(version: string): Map<string, Record<string, any>> {
    if (
        !globalThis.__etmMpBriefDerivedCache ||
        globalThis.__etmMpBriefDerivedCache.version !== version
    ) {
        globalThis.__etmMpBriefDerivedCache = {
            version,
            entries: new Map(),
        };
    }
    return globalThis.__etmMpBriefDerivedCache.entries;
}

function unwrapCompany(row: any): { name?: string; industry?: string; town?: string } {
    return (Array.isArray(row?.companies) ? row.companies[0] : row?.companies) || {};
}

function getValidatedMonthForRows(rows: any[]): string | null {
    if (rows.length === 0) return null;
    const totalEnterprises = new Set(rows.map((d) => String(d.company_id))).size;
    const allSortedDates = [...new Set(rows.map((d) => String(d.report_month || '')))]
        .filter(Boolean)
        .sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));

    for (let i = 0; i < allSortedDates.length; i++) {
        const candidate = allSortedDates[i];
        const submittedCount = new Set(
            rows.filter((d) => d.report_month === candidate).map((d) => String(d.company_id))
        ).size;
        if (totalEnterprises === 0 || submittedCount / totalEnterprises >= 0.9 || i === allSortedDates.length - 1) {
            return candidate;
        }
    }
    return null;
}

async function fetchAdminCurrentProgress(
    user: SessionUser,
    reportMonth: string,
    monthLabel: string
) {
    const snapshotMap = await getCompanySnapshotMap(reportMonth);
    const userTown = (user.town || '').trim();

    const companies: CompanySnapshot[] = [];
    for (const snap of snapshotMap.values()) {
        if (/^security test corp/i.test(snap.name || '')) continue;
        if (user.role === 'TOWN_ADMIN') {
            if (userTown) {
                if ((snap.town || '').trim() !== userTown) continue;
            } else if (snap.manager_id !== user.id) {
                continue;
            }
        }
        companies.push(snap);
    }

    companies.sort((a, b) => {
        const townCmp = zhCollator.compare(a.town || '', b.town || '');
        if (townCmp !== 0) return townCmp;
        return zhCollator.compare(a.name, b.name);
    });

    const total = companies.length;
    let submitted = 0;
    let pendingReviewCount = 0;
    const unsubmittedList: Array<{
        id: string;
        name: string;
        town: string;
        contactPerson: string | null;
    }> = [];

    for (const c of companies) {
        const status = c.currentReport?.status;
        if (status === 'APPROVED' || status === 'SUBMITTED') {
            submitted++;
            if (status === 'SUBMITTED') {
                pendingReviewCount++;
            }
        } else if (unsubmittedList.length < 50) {
            unsubmittedList.push({
                id: c.id,
                name: c.name,
                town: c.town || '未划分乡镇',
                contactPerson: c.contact_person || null,
            });
        }
    }

    const pending = Math.max(0, total - submitted);
    return {
        reportMonth,
        monthLabel,
        total,
        submitted,
        pending,
        pendingReviewCount,
        completionRate: total > 0 ? ((submitted / total) * 100).toFixed(1) : '0.0',
        unsubmittedList,
    };
}

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const requestedTown = request.nextUrl.searchParams.get('town')?.trim();
    const scopeError = assertTownScope(user, requestedTown);
    if (scopeError) return scopeError;

    const canAccessAdmin = isAdminRole(user.role);
    const requestedYear = request.nextUrl.searchParams.get('year')?.trim() || '';
    const townLocked = user.role === 'TOWN_ADMIN';
    const effectiveTown = resolveEffectiveTown(user, requestedTown);
    const { reportMonth, monthLabel } = getShanghaiMonthContext();
    const mustChangePassword = Boolean(user.mustChangePassword ?? user.must_change_password);

    const etagParams = {
        year: requestedYear,
        town: effectiveTown,
        reportMonth,
        uid: user.id,
        mcp: mustChangePassword,
    };

    const preVersion = getDataVersion();
    const preEtag = buildWeakEtag({
        dataVersion: preVersion,
        route: '/api/mp/gov/brief',
        user,
        effectiveTown,
        canReview: canAccessAdmin,
        params: etagParams,
    });
    if (isIfNoneMatchHit(request, preEtag)) {
        return createNotModifiedResponse(preEtag);
    }

    const clientUser = {
        id: user.id,
        username: user.username,
        role: user.role,
        roleLabel: ROLE_LABELS[user.role] || user.role,
        town: user.town || null,
        canAccessAdmin,
        mustChangePassword,
    };

    const cacheKey = `${requestedYear}|${effectiveTown}|${townLocked ? (user.town || '').trim() : ''}`;
    const preDerivedMap = getBriefDerivedCache(preVersion);
    const cachedDerived = preDerivedMap.get(cacheKey);

    if (cachedDerived) {
        const adminProgress = canAccessAdmin
            ? await fetchAdminCurrentProgress(user, reportMonth, monthLabel)
            : null;
        const postVersion = getDataVersion();
        const finalEtag =
            postVersion === preVersion
                ? preEtag
                : buildWeakEtag({
                      dataVersion: postVersion,
                      route: '/api/mp/gov/brief',
                      user,
                      effectiveTown,
                      canReview: canAccessAdmin,
                      params: etagParams,
                  });
        return jsonWithEtag(
            {
                user: clientUser,
                ...cachedDerived,
                adminProgress,
            },
            finalEtag
        );
    }

    const cockpitMeta = await getCockpitFilterMeta(requestedYear || undefined);
    const hasExplicitYear = Boolean(requestedYear && cockpitMeta.years.includes(requestedYear));
    const year = hasExplicitYear ? requestedYear : cockpitMeta.defaultYear;

    const activeTown = townLocked
        ? (user.town || '').trim() || '本辖区'
        : effectiveTown === '全部'
          ? '全部'
          : effectiveTown;

    const townCounts: Record<string, number> = townLocked
        ? user.town
            ? { [user.town]: cockpitMeta.townCounts[user.town] || 0 }
            : {}
        : cockpitMeta.townCounts;

    const filterMeta = {
        years: cockpitMeta.years,
        defaultYear: cockpitMeta.defaultYear,
        towns: townLocked ? (user.town ? [user.town] : []) : cockpitMeta.towns,
        townCounts,
        activeYear: year,
        activeTown,
        townLocked,
    };

    const filters = { year, town: effectiveTown };
    const [summary, rawRows, adminProgress] = await Promise.all([
        getReportSummary(filters),
        getRawMonitoringRows(),
        canAccessAdmin
            ? fetchAdminCurrentProgress(user, reportMonth, monthLabel)
            : Promise.resolve(null),
    ]);

    const scopeLabel =
        effectiveTown === '全部'
            ? '全市'
            : effectiveTown === '__UNASSIGNED_TOWN__'
              ? '本辖区'
              : effectiveTown;

    let derivedBody: Record<string, any>;

    if (!summary) {
        derivedBody = {
            filterMeta,
            scopeLabel,
            periodLabel: `${year}年`,
            latestMonthStr: null,
            isFallback: false,
            skippedMonthStr: null,
            latestMonthRatePct: null,
            hasData: false,
            kpis: null,
            trends: [],
            rankings: {
                shortage: [],
                turnover: [],
                growth: [],
            },
            topShortage: [],
            townStats: [],
            industryStats: [],
        };
    } else {
        // 与 getReportSummary 保持严格一致的辖区/年份切分
        const scopedAllRows = rawRows.filter((row: any) => {
            if (effectiveTown === '全部') return true;
            const comp = unwrapCompany(row);
            return (comp.town || '其他') === effectiveTown;
        });

        const scopedYearRows = scopedAllRows.filter((row: any) =>
            String(row.report_month || '').startsWith(summary.dataYear)
        );
        const validatedMonth = getValidatedMonthForRows(scopedYearRows) || `${summary.dataYear}-01-01`;
        const latestMonthRows = scopedYearRows.filter((r: any) => r.report_month === validatedMonth);
        const yearUpToValidatedRows = scopedYearRows.filter((r: any) => r.report_month <= validatedMonth);

        // 1. 近 12 期时序趋势 trends
        const trendCandidateRows = hasExplicitYear
            ? yearUpToValidatedRows
            : scopedAllRows.filter((r: any) => String(r.report_month || '') <= validatedMonth);

        const monthAggMap = new Map<
            string,
            {
                rawMonth: string;
                companyIds: Set<string>;
                employees: number;
                shortage: number;
                recruited: number;
                resigned: number;
            }
        >();

        // 按年统计每年的企业总数，避免在跨年趋势中纳入未达门槛的残缺期次
        const yearCompanySets = new Map<string, Set<string>>();
        for (const r of trendCandidateRows) {
            const rm = String(r.report_month || '');
            if (!rm) continue;
            const y = rm.slice(0, 4);
            if (!yearCompanySets.has(y)) yearCompanySets.set(y, new Set());
            yearCompanySets.get(y)!.add(String(r.company_id));

            let slot = monthAggMap.get(rm);
            if (!slot) {
                slot = {
                    rawMonth: rm,
                    companyIds: new Set(),
                    employees: 0,
                    shortage: 0,
                    recruited: 0,
                    resigned: 0,
                };
                monthAggMap.set(rm, slot);
            }
            slot.companyIds.add(String(r.company_id));
            slot.employees += Number(r.employees_total) || 0;
            slot.shortage += Number(r.shortage_total) || 0;
            slot.recruited += Number(r.recruited_new) || 0;
            slot.resigned += Number(r.resigned_total) || 0;
        }

        const sortedTrendSlots = Array.from(monthAggMap.values())
            .filter((slot) => {
                if (slot.rawMonth === validatedMonth) return true;
                const yTotal = yearCompanySets.get(slot.rawMonth.slice(0, 4))?.size || 1;
                return slot.companyIds.size / yTotal >= 0.8 || yTotal < 10;
            })
            .sort((a, b) => (a.rawMonth < b.rawMonth ? -1 : a.rawMonth > b.rawMonth ? 1 : 0))
            .slice(-12);

        const trendYears = new Set(sortedTrendSlots.map((s) => s.rawMonth.slice(0, 4)));
        const multiYearTrend = trendYears.size > 1;

        const trends = sortedTrendSlots.map((slot) => {
            const y = slot.rawMonth.slice(2, 4);
            const mNum = parseInt(slot.rawMonth.slice(5, 7), 10) || 1;
            return {
                month: multiYearTrend ? `${y}/${mNum}月` : `${mNum}月`,
                employees: slot.employees,
                shortage: slot.shortage,
                recruited: slot.recruited,
                resigned: slot.resigned,
            };
        });

        // 2. 三大重点榜单 rankings (各 TOP 5)
        const shortageRanking = latestMonthRows
            .filter((r: any) => (Number(r.shortage_total) || 0) > 0)
            .sort((a: any, b: any) => (Number(b.shortage_total) || 0) - (Number(a.shortage_total) || 0))
            .slice(0, 5)
            .map((r: any, idx: number) => {
                const comp = unwrapCompany(r);
                const emp = Number(r.employees_total) || 0;
                const sh = Number(r.shortage_total) || 0;
                const rateStr = emp + sh > 0 ? `${((sh / (emp + sh)) * 100).toFixed(1)}%` : '0.0%';
                return {
                    rank: idx + 1,
                    companyId: String(r.company_id),
                    name: comp.name || '未知企业',
                    industry: comp.industry || '未分类',
                    policyTag: getIndustryPolicyMeta(comp.industry)?.tag || null,
                    town: comp.town || '其他',
                    shortage: sh,
                    metricLabel: `急缺 ${sh}人 (${rateStr})`,
                };
            });

        const turnoverAgg = new Map<
            string,
            {
                companyId: string;
                name: string;
                industry: string;
                town: string;
                resigned: number;
                recruited: number;
                latestEmp: number;
                latestMonth: string;
            }
        >();
        for (const r of yearUpToValidatedRows) {
            const cid = String(r.company_id);
            const comp = unwrapCompany(r);
            if (!comp.name) continue;
            const cur = turnoverAgg.get(cid) || {
                companyId: cid,
                name: comp.name,
                industry: comp.industry || '未分类',
                town: comp.town || '其他',
                resigned: 0,
                recruited: 0,
                latestEmp: 0,
                latestMonth: '',
            };
            cur.resigned += Number(r.resigned_total) || 0;
            cur.recruited += Number(r.recruited_new) || 0;
            const rm = String(r.report_month || '');
            if (rm >= cur.latestMonth) {
                cur.latestMonth = rm;
                cur.latestEmp = Number(r.employees_total) || 0;
            }
            turnoverAgg.set(cid, cur);
        }

        const turnoverRanking = Array.from(turnoverAgg.values())
            .filter((x) => x.resigned > 0)
            .sort((a, b) => b.resigned - a.resigned)
            .slice(0, 5)
            .map((item, idx) => {
                const rateStr =
                    item.latestEmp > 0 ? ` (${((item.resigned / item.latestEmp) * 100).toFixed(1)}%)` : '';
                return {
                    rank: idx + 1,
                    companyId: item.companyId,
                    name: item.name,
                    industry: item.industry,
                    policyTag: getIndustryPolicyMeta(item.industry)?.tag || null,
                    town: item.town,
                    resigned: item.resigned,
                    recruited: item.recruited,
                    metricLabel: `流失 ${item.resigned}人${rateStr}`,
                };
            });

        const companyRecordsMap = new Map<string, any[]>();
        for (const r of yearUpToValidatedRows) {
            const cid = String(r.company_id);
            if (!companyRecordsMap.has(cid)) companyRecordsMap.set(cid, []);
            companyRecordsMap.get(cid)!.push(r);
        }

        const growthCandidates: Array<{
            companyId: string;
            name: string;
            industry: string;
            town: string;
            netGrowth: number;
            rate: number;
        }> = [];
        companyRecordsMap.forEach((records, cid) => {
            records.sort((a, b) =>
                String(a.report_month || '') < String(b.report_month || '') ? -1 : 1
            );
            const first = records[0];
            const last = records[records.length - 1];
            const startEmp = Number(first.employees_total) || 0;
            const endEmp = Number(last.employees_total) || 0;
            const comp = unwrapCompany(last);
            if (startEmp > 0 && comp.name) {
                const net = endEmp - startEmp;
                const rate = (net / startEmp) * 100;
                growthCandidates.push({
                    companyId: cid,
                    name: comp.name,
                    industry: comp.industry || '未分类',
                    town: comp.town || '其他',
                    netGrowth: net,
                    rate,
                });
            }
        });

        const growthRanking = growthCandidates
            .sort((a, b) => b.rate - a.rate)
            .slice(0, 5)
            .map((item, idx) => ({
                rank: idx + 1,
                companyId: item.companyId,
                name: item.name,
                industry: item.industry,
                policyTag: getIndustryPolicyMeta(item.industry)?.tag || null,
                town: item.town,
                metricLabel: `${item.rate > 0 ? '+' : ''}${item.rate.toFixed(1)}% (${item.netGrowth >= 0 ? '+' : ''}${item.netGrowth}人)`,
            }));

        // 3. 乡镇分布 townStats (TOP 8，TOWN_ADMIN 仅本乡镇)
        const totalLatestEmp = latestMonthRows.reduce(
            (sum: number, r: any) => sum + (Number(r.employees_total) || 0),
            0
        );

        const townAgg = new Map<
            string,
            { companies: Set<string>; employees: number; shortage: number }
        >();
        for (const r of latestMonthRows) {
            const comp = unwrapCompany(r);
            const t = comp.town || '其他';
            if (!townAgg.has(t)) {
                townAgg.set(t, { companies: new Set(), employees: 0, shortage: 0 });
            }
            const cur = townAgg.get(t)!;
            cur.companies.add(String(r.company_id));
            cur.employees += Number(r.employees_total) || 0;
            cur.shortage += Number(r.shortage_total) || 0;
        }

        const townStats = Array.from(townAgg.entries())
            .map(([name, stat]) => {
                const denom = stat.employees + stat.shortage;
                return {
                    name,
                    enterprises: stat.companies.size,
                    employees: stat.employees,
                    shortage: stat.shortage,
                    shortageRate: denom > 0 ? `${((stat.shortage / denom) * 100).toFixed(1)}%` : '0.0%',
                    sharePct:
                        totalLatestEmp > 0
                            ? parseFloat(((stat.employees / totalLatestEmp) * 100).toFixed(1))
                            : 0,
                };
            })
            .sort((a, b) => b.employees - a.employees)
            .slice(0, 8);

        // 4. “一主两新三支撑”行业排行 industryStats
        const indAgg = new Map<
            string,
            { companies: Set<string>; employees: number; shortage: number }
        >();
        for (const r of latestMonthRows) {
            const comp = unwrapCompany(r);
            const ind = comp.industry || '其他';
            if (!indAgg.has(ind)) {
                indAgg.set(ind, { companies: new Set(), employees: 0, shortage: 0 });
            }
            const cur = indAgg.get(ind)!;
            cur.companies.add(String(r.company_id));
            cur.employees += Number(r.employees_total) || 0;
            cur.shortage += Number(r.shortage_total) || 0;
        }

        const getIndOrder = (name: string) => {
            const idx = INDUSTRY_POLICY_ORDER.findIndex((k) => name === k || name.includes(k));
            return idx === -1 ? INDUSTRY_POLICY_ORDER.length : idx;
        };

        const industryStats = Array.from(indAgg.entries())
            .map(([name, stat]) => ({
                name,
                policyTag: getIndustryPolicyMeta(name)?.tag || null,
                enterprises: stat.companies.size,
                employees: stat.employees,
                shortage: stat.shortage,
                sharePct:
                    totalLatestEmp > 0
                        ? parseFloat(((stat.employees / totalLatestEmp) * 100).toFixed(1))
                        : 0,
            }))
            .sort((a, b) => {
                const diff = getIndOrder(a.name) - getIndOrder(b.name);
                if (diff !== 0) return diff;
                return b.employees - a.employees;
            });

        // 5. KPI 汇总字段
        const startOfYear =
            summary.start_employment || (summary.avg_employment || 0) - (summary.net_growth || 0);
        const growthRateNum = startOfYear > 0 ? (summary.net_growth / startOfYear) * 100 : null;
        const growthRate =
            growthRateNum !== null
                ? `${growthRateNum > 0 ? '+' : ''}${growthRateNum.toFixed(2)}%`
                : '—';

        const isFullYear = summary.latestMonthStr === '12月';
        const periodLabel = isFullYear
            ? `${summary.dataYear}全年`
            : summary.latestMonthStr === '1月'
              ? `${summary.dataYear}年1月`
              : `${summary.dataYear}年1–${summary.latestMonthStr}`;

        const avgEmployment = Number(summary.avg_employment) || 0;
        const shortageCount = Number(summary.current_total_shortage) || 0;
        const cumulativeRecruited = Number(summary.cumulative_recruited) || 0;
        const cumulativeResigned = Number(summary.cumulative_resigned) || 0;
        const netGrowth = Number(summary.net_growth) || 0;

        derivedBody = {
            filterMeta,
            scopeLabel,
            periodLabel,
            latestMonthStr: summary.latestMonthStr,
            isFallback: Boolean(summary.isFallback),
            skippedMonthStr: summary.skippedMonthStr || null,
            latestMonthRatePct: summary.latestMonthRatePct ?? null,
            hasData: true,
            kpis: {
                totalEnterprises: summary.total_enterprises,
                avgEmployment,
                avgEmploymentFormatted: avgEmployment.toLocaleString('en-US'),
                shortageCount,
                shortageCountFormatted: shortageCount.toLocaleString('en-US'),
                shortageRate: summary.shortage_rate,
                growthRate,
                growthPositive: growthRateNum === null || growthRateNum >= 0,
                cumulativeRecruited,
                recruitedFormatted: cumulativeRecruited.toLocaleString('en-US'),
                cumulativeResigned,
                resignedFormatted: cumulativeResigned.toLocaleString('en-US'),
                netGrowth,
                netGrowthFormatted:
                    (netGrowth > 0 ? '+' : '') + netGrowth.toLocaleString('en-US'),
                turnoverRate: summary.turnover_rate,
            },
            trends,
            rankings: {
                shortage: shortageRanking,
                turnover: turnoverRanking,
                growth: growthRanking,
            },
            topShortage: shortageRanking,
            townStats,
            industryStats,
        };
    }

    const postVersion = getDataVersion();
    const postDerivedMap = getBriefDerivedCache(postVersion);
    if (postDerivedMap.size >= BRIEF_DERIVED_CACHE_MAX) {
        const oldestKey = postDerivedMap.keys().next().value;
        if (oldestKey !== undefined) postDerivedMap.delete(oldestKey);
    }
    postDerivedMap.set(cacheKey, derivedBody);

    const finalEtag =
        postVersion === preVersion
            ? preEtag
            : buildWeakEtag({
                  dataVersion: postVersion,
                  route: '/api/mp/gov/brief',
                  user,
                  effectiveTown,
                  canReview: canAccessAdmin,
                  params: etagParams,
              });

    return jsonWithEtag(
        {
            user: clientUser,
            ...derivedBody,
            adminProgress,
        },
        finalEtag
    );
}
