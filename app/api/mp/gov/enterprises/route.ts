import { NextRequest, NextResponse } from 'next/server';
import {
    requireMpGovUser,
    resolveEffectiveTown,
    getShanghaiMonthContext,
    formatMonthLabel,
} from '@/lib/mp-guard';
import { isAdminRole } from '@/lib/session-utils';
import { INDUSTRY_POLICY_ORDER, getIndustryPolicyMeta } from '@/lib/constants';
import { getRawMonitoringRows } from '@/lib/data';
import { getPgPool, normalizeDateOnly } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';

interface CompanyRow {
    id: string;
    name: string;
    town: string | null;
    industry: string | null;
    manager_id?: string | null;
}

interface ReportSnapshotRow {
    company_id: string;
    report_month: string;
    employees_total: number;
    recruited_new: number;
    resigned_total: number;
    shortage_total: number;
    status: string;
    updated_at: string | null;
}

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const canReview = isAdminRole(user.role);

    try {
        const sp = request.nextUrl.searchParams;
        const q = (sp.get('q') || '').trim();
        const requestedTown = sp.get('town')?.trim();
        const requestedIndustry = (sp.get('industry') || '').trim();
        const scale = (sp.get('scale') || 'all').trim().toLowerCase();
        const shortageFilter = (sp.get('shortage') || 'all').trim().toLowerCase();
        const rawSortKey = (sp.get('sortKey') || 'employees').trim().toLowerCase();
        const sortKey: 'employees' | 'shortage' | 'turnover' =
            rawSortKey === 'shortage' || rawSortKey === 'turnover' ? rawSortKey : 'employees';
        const sortDir: 'desc' | 'asc' =
            (sp.get('sortDir') || 'desc').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
        const rawTab = (sp.get('tab') || 'all').trim();
        const tab: 'all' | 'pending_review' | 'unsubmitted' =
            canReview && (rawTab === 'pending_review' || rawTab === 'unsubmitted')
                ? rawTab
                : 'all';

        const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
        const pageSize = Math.min(50, Math.max(1, parseInt(sp.get('pageSize') || '20', 10) || 20));

        // 辖区强制隔离：TOWN_ADMIN 锁定本乡镇
        const effectiveTown = resolveEffectiveTown(user, requestedTown);
        const { reportMonth, prevReportMonth, monthLabel } = getShanghaiMonthContext();

        const pool = getPgPool();
        let companies: CompanyRow[] = [];
        const currentReportMap = new Map<string, ReportSnapshotRow>();
        const prevReportMap = new Map<string, { employees_total: number }>();
        const latestReportMap = new Map<string, ReportSnapshotRow>();

        if (pool) {
            const cParams: any[] = [];
            const cWhere = ["c.name NOT ILIKE 'Security Test Corp%'"];
            if (user.role === 'TOWN_ADMIN') {
                const userTown = (user.town || '').trim();
                if (userTown) {
                    cParams.push(userTown);
                    cWhere.push(`c.town = $${cParams.length}`);
                } else {
                    cParams.push(user.id);
                    cWhere.push(`c.manager_id = $${cParams.length}`);
                }
            }

            const cRes = await pool.query(
                `SELECT c.id, c.name, c.town, c.industry, c.manager_id
                 FROM companies c
                 WHERE ${cWhere.join(' AND ')}
                 ORDER BY c.name ASC`,
                cParams
            );
            companies = (cRes.rows || []).map((r: any) => ({
                id: String(r.id),
                name: String(r.name || ''),
                town: r.town || null,
                industry: r.industry || null,
                manager_id: r.manager_id || null,
            }));

            const companyIds = companies.map((c) => c.id);
            if (companyIds.length > 0) {
                const [curRes, prevRes, latestRes] = await Promise.all([
                    pool.query(
                        `SELECT company_id, report_month, employees_total, recruited_new,
                                resigned_total, shortage_total, status, updated_at
                         FROM monthly_reports
                         WHERE report_month = $1::date
                           AND company_id = ANY($2::uuid[])`,
                        [reportMonth, companyIds]
                    ),
                    pool.query(
                        `SELECT company_id, employees_total
                         FROM monthly_reports
                         WHERE report_month = $1::date
                           AND company_id = ANY($2::uuid[])
                           AND employees_total IS NOT NULL`,
                        [prevReportMonth, companyIds]
                    ),
                    pool.query(
                        `SELECT DISTINCT ON (company_id)
                                company_id, report_month, employees_total, recruited_new,
                                resigned_total, shortage_total, status, updated_at
                         FROM monthly_reports
                         WHERE company_id = ANY($1::uuid[])
                           AND (status IS NULL OR status != 'PENDING')
                         ORDER BY company_id, report_month DESC`,
                        [companyIds]
                    ),
                ]);

                for (const r of curRes.rows || []) {
                    currentReportMap.set(String(r.company_id), {
                        company_id: String(r.company_id),
                        report_month: normalizeDateOnly(r.report_month),
                        employees_total: Number(r.employees_total) || 0,
                        recruited_new: Number(r.recruited_new) || 0,
                        resigned_total: Number(r.resigned_total) || 0,
                        shortage_total: Number(r.shortage_total) || 0,
                        status: String(r.status || 'SUBMITTED'),
                        updated_at:
                            r.updated_at instanceof Date
                                ? r.updated_at.toISOString()
                                : r.updated_at || null,
                    });
                }

                for (const r of prevRes.rows || []) {
                    prevReportMap.set(String(r.company_id), {
                        employees_total: Number(r.employees_total) || 0,
                    });
                }

                for (const r of latestRes.rows || []) {
                    latestReportMap.set(String(r.company_id), {
                        company_id: String(r.company_id),
                        report_month: normalizeDateOnly(r.report_month),
                        employees_total: Number(r.employees_total) || 0,
                        recruited_new: Number(r.recruited_new) || 0,
                        resigned_total: Number(r.resigned_total) || 0,
                        shortage_total: Number(r.shortage_total) || 0,
                        status: String(r.status || 'APPROVED'),
                        updated_at:
                            r.updated_at instanceof Date
                                ? r.updated_at.toISOString()
                                : r.updated_at || null,
                    });
                }
            }
        } else {
            let cQuery = supabaseAdmin
                .from('companies')
                .select('id, name, town, industry, manager_id')
                .not('name', 'ilike', 'Security Test Corp%')
                .order('name', { ascending: true });

            if (user.role === 'TOWN_ADMIN') {
                const userTown = (user.town || '').trim();
                if (userTown) {
                    cQuery = cQuery.eq('town', userTown);
                } else {
                    cQuery = cQuery.eq('manager_id', user.id);
                }
            }

            const [{ data: compData }, rawHistoryRows] = await Promise.all([
                cQuery,
                getRawMonitoringRows(),
            ]);

            companies = (compData || []).map((r: any) => ({
                id: String(r.id),
                name: String(r.name || ''),
                town: r.town || null,
                industry: r.industry || null,
                manager_id: r.manager_id || null,
            }));

            const companyIds = companies.map((c) => c.id);
            const companyIdSet = new Set(companyIds);

            // Populate latestReportMap from cached monitoring rows
            for (const r of rawHistoryRows) {
                const cid = String(r.company_id || '');
                if (!companyIdSet.has(cid)) continue;
                const rm = normalizeDateOnly(r.report_month);
                const existing = latestReportMap.get(cid);
                if (!existing || rm > existing.report_month) {
                    latestReportMap.set(cid, {
                        company_id: cid,
                        report_month: rm,
                        employees_total: Number(r.employees_total) || 0,
                        recruited_new: Number(r.recruited_new) || 0,
                        resigned_total: Number(r.resigned_total) || 0,
                        shortage_total: Number(r.shortage_total) || 0,
                        status: String(r.status || 'APPROVED'),
                        updated_at: r.updated_at || null,
                    });
                }
            }

            if (companyIds.length > 0) {
                const [{ data: curData }, { data: prevData }] = await Promise.all([
                    supabaseAdmin
                        .from('monthly_reports')
                        .select(
                            'company_id, report_month, employees_total, recruited_new, resigned_total, shortage_total, status, updated_at'
                        )
                        .eq('report_month', reportMonth)
                        .in('company_id', companyIds),
                    supabaseAdmin
                        .from('monthly_reports')
                        .select('company_id, employees_total')
                        .eq('report_month', prevReportMonth)
                        .in('company_id', companyIds)
                        .not('employees_total', 'is', null),
                ]);

                for (const r of curData || []) {
                    const snap: ReportSnapshotRow = {
                        company_id: String(r.company_id),
                        report_month: normalizeDateOnly(r.report_month),
                        employees_total: Number(r.employees_total) || 0,
                        recruited_new: Number(r.recruited_new) || 0,
                        resigned_total: Number(r.resigned_total) || 0,
                        shortage_total: Number(r.shortage_total) || 0,
                        status: String(r.status || 'SUBMITTED'),
                        updated_at: r.updated_at || null,
                    };
                    currentReportMap.set(snap.company_id, snap);
                    const existing = latestReportMap.get(snap.company_id);
                    if (!existing || snap.report_month >= existing.report_month) {
                        latestReportMap.set(snap.company_id, snap);
                    }
                }

                for (const r of prevData || []) {
                    prevReportMap.set(String(r.company_id), {
                        employees_total: Number(r.employees_total) || 0,
                    });
                }
            }
        }

        // 构造筛选选项（TOWN_ADMIN 仅暴露本乡镇，绝不泄露其他乡镇）
        const townCountMap = new Map<string, number>();
        const industryCountMap = new Map<string, number>();
        for (const c of companies) {
            const t = c.town || '其他';
            townCountMap.set(t, (townCountMap.get(t) || 0) + 1);
            if (c.industry) {
                industryCountMap.set(c.industry, (industryCountMap.get(c.industry) || 0) + 1);
            }
        }

        const towns =
            user.role === 'TOWN_ADMIN'
                ? user.town
                    ? [user.town]
                    : Array.from(townCountMap.keys())
                : Array.from(townCountMap.keys()).sort((a, b) => {
                      if (a === '其他') return 1;
                      if (b === '其他') return -1;
                      return (townCountMap.get(b) || 0) - (townCountMap.get(a) || 0);
                  });

        const industries = Array.from(industryCountMap.keys()).sort((a, b) => {
            const idxA = INDUSTRY_POLICY_ORDER.indexOf(a);
            const idxB = INDUSTRY_POLICY_ORDER.indexOf(b);
            const ordA = idxA === -1 ? INDUSTRY_POLICY_ORDER.length : idxA;
            const ordB = idxB === -1 ? INDUSTRY_POLICY_ORDER.length : idxB;
            return ordA - ordB;
        });

        const townCounts: Record<string, number> = {};
        for (const t of towns) {
            townCounts[t] = townCountMap.get(t) || 0;
        }
        const industryCounts: Record<string, number> = {};
        for (const ind of industries) {
            industryCounts[ind] = industryCountMap.get(ind) || 0;
        }

        // 管理员当月进度汇总（在用户完整辖区范围内计算）
        let adminSummary: {
            reportMonth: string;
            monthLabel: string;
            total: number;
            submitted: number;
            pending: number;
            pendingReviewCount: number;
            completionRate: string;
            unsubmittedNames: string[];
        } | null = null;

        if (canReview) {
            let submitted = 0;
            let pendingReviewCount = 0;
            const unsubmittedNames: string[] = [];

            for (const c of companies) {
                const cur = currentReportMap.get(c.id);
                const status = cur?.status || 'PENDING';
                if (status === 'APPROVED' || status === 'SUBMITTED') {
                    submitted++;
                    if (status === 'SUBMITTED') pendingReviewCount++;
                } else {
                    unsubmittedNames.push(c.name);
                }
            }

            const totalScope = companies.length;
            const pending = Math.max(0, totalScope - submitted);
            adminSummary = {
                reportMonth,
                monthLabel,
                total: totalScope,
                submitted,
                pending,
                pendingReviewCount,
                completionRate: totalScope > 0 ? ((submitted / totalScope) * 100).toFixed(1) : '0.0',
                unsubmittedNames,
            };
        }

        // 通用关键词/乡镇/行业过滤器
        const kw = q.toLowerCase();
        const matchesBaseFilters = (c: CompanyRow) => {
            if (effectiveTown !== '全部' && effectiveTown !== '__UNASSIGNED_TOWN__') {
                if ((c.town || '其他') !== effectiveTown) return false;
            }
            if (requestedIndustry && requestedIndustry !== '全部') {
                if ((c.industry || '其他') !== requestedIndustry) return false;
            }
            if (kw && !c.name.toLowerCase().includes(kw)) {
                return false;
            }
            return true;
        };

        // 待审核月报列表 pendingReviews（仅管理员返回）
        const pendingReviews: Array<{
            companyId: string;
            companyName: string;
            town: string;
            industry: string;
            reportMonth: string;
            monthLabel: string;
            employeesTotal: number;
            prevEmployees: number;
            recruitedNew: number;
            resignedTotal: number;
            shortageTotal: number;
            fluctuationPct: number;
            updatedAt: string | null;
        }> = [];

        if (canReview) {
            for (const c of companies) {
                if (!matchesBaseFilters(c)) continue;
                const cur = currentReportMap.get(c.id);
                if (!cur || cur.status !== 'SUBMITTED') continue;

                const prev = prevReportMap.get(c.id);
                const prevEmployees =
                    prev !== undefined
                        ? prev.employees_total
                        : Math.max(0, cur.employees_total - cur.recruited_new + cur.resigned_total);

                const fluctuationPct =
                    prevEmployees > 0
                        ? Number(
                              (((cur.employees_total - prevEmployees) / prevEmployees) * 100).toFixed(
                                  1
                              )
                          )
                        : 0;

                pendingReviews.push({
                    companyId: c.id,
                    companyName: c.name,
                    town: c.town || '未划分乡镇',
                    industry: c.industry || '未分类',
                    reportMonth,
                    monthLabel,
                    employeesTotal: cur.employees_total,
                    prevEmployees,
                    recruitedNew: cur.recruited_new,
                    resignedTotal: cur.resigned_total,
                    shortageTotal: cur.shortage_total,
                    fluctuationPct,
                    updatedAt: cur.updated_at,
                });
            }

            pendingReviews.sort((a, b) => {
                const flucDiff = Math.abs(b.fluctuationPct) - Math.abs(a.fluctuationPct);
                if (flucDiff !== 0) return flucDiff;
                return (b.updatedAt || '').localeCompare(a.updatedAt || '');
            });
        }

        // 构造企业列表 items（结合 tab、用工规模、缺工程度筛选与多维排序）
        const matchedItems = companies
            .filter((c) => {
                if (!matchesBaseFilters(c)) return false;
                const curStatus = currentReportMap.get(c.id)?.status || 'PENDING';
                if (tab === 'pending_review') return curStatus === 'SUBMITTED';
                if (tab === 'unsubmitted') {
                    return curStatus !== 'APPROVED' && curStatus !== 'SUBMITTED';
                }
                return true;
            })
            .map((c) => {
                const cur = currentReportMap.get(c.id);
                const latest = cur || latestReportMap.get(c.id) || null;
                const policyMeta = getIndustryPolicyMeta(c.industry);
                const employeesTotal = latest ? latest.employees_total : 0;
                const shortageTotal = latest ? latest.shortage_total : 0;
                const recruitedNew = latest ? latest.recruited_new : 0;
                const resignedTotal = latest ? latest.resigned_total : 0;
                const turnoverRate =
                    employeesTotal > 0
                        ? parseFloat(((resignedTotal / employeesTotal) * 100).toFixed(1))
                        : 0;

                return {
                    companyId: c.id,
                    name: c.name,
                    town: c.town || '未划分乡镇',
                    industry: c.industry || '未分类',
                    policyTag: policyMeta?.tag || null,
                    employeesTotal,
                    shortageTotal,
                    recruitedNew,
                    resignedTotal,
                    turnoverRate,
                    latestMonth: latest ? formatMonthLabel(latest.report_month) : '暂无报送',
                    currentReportStatus: cur ? cur.status : 'PENDING',
                    currentReportMonth: reportMonth,
                };
            })
            .filter((item) => {
                if (scale === 'small' && item.employeesTotal >= 100) return false;
                if (
                    scale === 'medium' &&
                    (item.employeesTotal < 100 || item.employeesTotal >= 500)
                ) {
                    return false;
                }
                if (scale === 'large' && item.employeesTotal < 500) return false;

                if (shortageFilter !== 'all') {
                    const shortageRatePct =
                        item.employeesTotal > 0
                            ? (item.shortageTotal / item.employeesTotal) * 100
                            : 0;
                    if (shortageFilter === 'low' && shortageRatePct >= 5) return false;
                    if (
                        shortageFilter === 'medium' &&
                        (shortageRatePct < 5 || shortageRatePct >= 15)
                    ) {
                        return false;
                    }
                    if (shortageFilter === 'high' && shortageRatePct < 15) return false;
                }
                return true;
            })
            .sort((a, b) => {
                const aVal =
                    sortKey === 'shortage'
                        ? a.shortageTotal
                        : sortKey === 'turnover'
                          ? a.turnoverRate
                          : a.employeesTotal;
                const bVal =
                    sortKey === 'shortage'
                        ? b.shortageTotal
                        : sortKey === 'turnover'
                          ? b.turnoverRate
                          : b.employeesTotal;
                if (aVal !== bVal) {
                    return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
                }
                return a.name.localeCompare(b.name, 'zh-CN');
            });

        const total = matchedItems.length;
        const summaryEmployees = matchedItems.reduce((s, x) => s + x.employeesTotal, 0);
        const summaryShortage = matchedItems.reduce((s, x) => s + x.shortageTotal, 0);
        const summaryAvgTurnover =
            total > 0
                ? parseFloat(
                      (
                          matchedItems.reduce((s, x) => s + x.turnoverRate, 0) / total
                      ).toFixed(1)
                  )
                : 0;

        const filterSummary = {
            totalCount: total,
            totalEmployees: summaryEmployees,
            totalShortage: summaryShortage,
            avgTurnoverRate: summaryAvgTurnover,
        };

        const start = (page - 1) * pageSize;
        const items = matchedItems.slice(start, start + pageSize);
        const hasMore = start + items.length < total;

        return NextResponse.json({
            filterOptions: { towns, industries, townCounts, industryCounts },
            filterSummary,
            canReview,
            adminSummary,
            items,
            pendingReviews,
            total,
            page,
            hasMore,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '获取企业名录与调度数据失败' },
            { status: 500 }
        );
    }
}
