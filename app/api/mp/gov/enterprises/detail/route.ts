import { NextRequest, NextResponse } from 'next/server';
import {
    requireMpGovUser,
    canAccessCompanyInScope,
    resolveCompanyContactPhone,
    resolveEffectiveTown,
    formatMonthLabel,
    parseShortageDetail,
    buildWeakEtag,
    isIfNoneMatchHit,
    createNotModifiedResponse,
    jsonWithEtag,
} from '@/lib/mp-guard';
import { isAdminRole } from '@/lib/session-utils';
import { getIndustryPolicyMeta } from '@/lib/constants';
import { getDataVersion, getCompanySnapshotMap } from '@/lib/data';
import { getPgPool, normalizeDateOnly } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchCompanyById(id: string): Promise<any | null> {
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query(
            `SELECT id, name, town, industry, contact_person, contact_phone, manager_id
             FROM companies
             WHERE id = $1::uuid AND name NOT ILIKE 'Security Test Corp%'
             LIMIT 1`,
            [id]
        );
        return res.rows[0] || null;
    }
    const { data } = await supabaseAdmin
        .from('companies')
        .select('id, name, town, industry, contact_person, contact_phone, manager_id')
        .eq('id', id)
        .not('name', 'ilike', 'Security Test Corp%')
        .maybeSingle();
    return data || null;
}

async function fetchCompanyByName(name: string): Promise<any | null> {
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query(
            `SELECT id, name, town, industry, contact_person, contact_phone, manager_id
             FROM companies
             WHERE name = $1 AND name NOT ILIKE 'Security Test Corp%'
             LIMIT 1`,
            [name]
        );
        return res.rows[0] || null;
    }
    const { data } = await supabaseAdmin
        .from('companies')
        .select('id, name, town, industry, contact_person, contact_phone, manager_id')
        .eq('name', name)
        .not('name', 'ilike', 'Security Test Corp%')
        .maybeSingle();
    return data || null;
}

async function fetchCompanyReportsDesc(companyId: string): Promise<any[]> {
    const pool = getPgPool();
    if (pool) {
        const rRes = await pool.query(
            `SELECT report_month, employees_total, recruited_new, resigned_total,
                    shortage_total, shortage_detail, planned_recruitment,
                    salary_general, salary_tech, salary_mgmt, status
             FROM monthly_reports
             WHERE company_id = $1::uuid
             ORDER BY report_month DESC`,
            [companyId]
        );
        return rRes.rows || [];
    }
    const { data } = await supabaseAdmin
        .from('monthly_reports')
        .select(
            'report_month, employees_total, recruited_new, resigned_total, shortage_total, shortage_detail, planned_recruitment, salary_general, salary_tech, salary_mgmt, status'
        )
        .eq('company_id', companyId)
        .order('report_month', { ascending: false });
    return data || [];
}

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const canReview = isAdminRole(user.role);

    try {
        const sp = request.nextUrl.searchParams;
        const companyId = (sp.get('companyId') || '').trim();
        const name = (sp.get('name') || '').trim();
        const requestedYear = (sp.get('year') || '').trim();
        const revealPhone = sp.get('revealPhone') === '1';

        if (!companyId && !name) {
            return NextResponse.json(
                { error: '请提供企业编号或企业名称' },
                { status: 400 }
            );
        }

        const isValidUuid = Boolean(companyId && UUID_REGEX.test(companyId));
        let resolvedCompanyId: string | null = isValidUuid ? companyId : null;
        const hasIfNoneMatch = Boolean(request.headers.get('if-none-match'));

        // 严禁对 revealPhone=1 返回缓存或 304；仅在非明文且携带 If-None-Match 时提前核验权限并比对弱 ETag
        if (!revealPhone && hasIfNoneMatch) {
            const snapshotMap = await getCompanySnapshotMap();
            let snap = resolvedCompanyId ? snapshotMap.get(resolvedCompanyId) : undefined;
            if (!snap && name) {
                for (const candidate of snapshotMap.values()) {
                    if (candidate.name === name) {
                        snap = candidate;
                        break;
                    }
                }
            }

            if (snap) {
                resolvedCompanyId = snap.id;
                if (!canAccessCompanyInScope(user, snap)) {
                    return NextResponse.json(
                        { error: '无权查看非本辖区企业档案' },
                        { status: 403 }
                    );
                }

                const preEtag = buildWeakEtag({
                    dataVersion: getDataVersion(),
                    route: '/api/mp/gov/enterprises/detail',
                    user,
                    effectiveTown: resolveEffectiveTown(user, snap.town),
                    canReview,
                    params: {
                        companyId: snap.id,
                        year: requestedYear,
                        revealPhone: false,
                        uid: user.id,
                    },
                });
                if (isIfNoneMatchHit(request, preEtag)) {
                    return createNotModifiedResponse(preEtag);
                }
            }
        }

        let company: any = null;
        let allReportsDesc: any[] | null = null;

        // 将企业基础档案与历史月报由串行查询改为 Promise.all 并行
        if (resolvedCompanyId) {
            const [compRow, reportsRows] = await Promise.all([
                fetchCompanyById(resolvedCompanyId),
                fetchCompanyReportsDesc(resolvedCompanyId),
            ]);
            company = compRow;
            allReportsDesc = reportsRows;
        }

        if (!company && name) {
            company = await fetchCompanyByName(name);
            allReportsDesc = null;
        }

        if (!company) {
            return NextResponse.json(
                { error: '未找到对应的企业档案' },
                { status: 404 }
            );
        }

        // 辖区强制隔离：TOWN_ADMIN 越权访问非本镇企业直接返回 403（严禁在校验前写审计日志或返回数据）
        if (!canAccessCompanyInScope(user, company)) {
            return NextResponse.json(
                { error: '无权查看非本辖区企业档案' },
                { status: 403 }
            );
        }

        // 受控查看联系人手机号（默认脱敏，显式请求且有权限时返回明文并写入审计日志）
        const phonePromise = resolveCompanyContactPhone({
            user,
            company: {
                id: String(company.id),
                name: company.name,
                town: company.town,
                manager_id: company.manager_id,
                contact_phone: company.contact_phone,
            },
            revealRequested: revealPhone,
        });

        const [phoneInfo, resolvedReports] = await Promise.all([
            phonePromise,
            allReportsDesc !== null
                ? Promise.resolve(allReportsDesc)
                : fetchCompanyReportsDesc(String(company.id)),
        ]);

        // 归一化所有历史月报（升序）
        const allNormalizedAsc = [...resolvedReports]
            .reverse()
            .map((r) => ({
                ...r,
                _monthStr: normalizeDateOnly(r.report_month),
            }))
            .filter((r) => Boolean(r._monthStr));

        const availableYears = Array.from(
            new Set(
                allNormalizedAsc
                    .map((r) => r._monthStr.slice(0, 4))
                    .filter((y) => /^\d{4}$/.test(y))
            )
        ).sort();

        const activeYear =
            requestedYear && availableYears.includes(requestedYear)
                ? requestedYear
                : availableYears[availableYears.length - 1] || '';

        const currentYearRows = activeYear
            ? allNormalizedAsc.filter((r) => r._monthStr.startsWith(activeYear))
            : [];
        const prevYearStr = activeYear ? String(Number(activeYear) - 1) : '';
        const prevYearRows = prevYearStr
            ? allNormalizedAsc.filter((r) => r._monthStr.startsWith(prevYearStr))
            : [];

        // 1:1 复刻 Web EnterpriseDetailModal.tsx 年度统计与同比算法
        const totalRecruited = currentYearRows.reduce(
            (sum, r) => sum + (Number(r.recruited_new) || 0),
            0
        );
        const totalResigned = currentYearRows.reduce(
            (sum, r) => sum + (Number(r.resigned_total) || 0),
            0
        );
        const netGrowth = totalRecruited - totalResigned;
        const peakShortage =
            currentYearRows.length > 0
                ? Math.max(...currentYearRows.map((r) => Number(r.shortage_total) || 0), 0)
                : 0;

        const prevRecruited = prevYearRows.reduce(
            (sum, r) => sum + (Number(r.recruited_new) || 0),
            0
        );
        const prevResigned = prevYearRows.reduce(
            (sum, r) => sum + (Number(r.resigned_total) || 0),
            0
        );

        const calcYoY = (curr: number, prev: number): number | null => {
            if (!prev || prev <= 0) return null;
            return parseFloat((((curr - prev) / prev) * 100).toFixed(1));
        };

        const yearStats = {
            netGrowth,
            peakShortage,
            totalRecruited,
            totalResigned,
            recruitedYoY: calcYoY(totalRecruited, prevRecruited),
            resignedYoY: calcYoY(totalResigned, prevResigned),
        };

        // 1:1 复刻 Web EnterpriseDetailModal.tsx 智能画像标签算法
        const profilingTags: Array<{ key: string; label: string; tone: 'stable' | 'turnover' | 'seasonal' }> = [];
        const firstEmp = Number(currentYearRows[0]?.employees_total) || 0;
        if (netGrowth > 0 && firstEmp > 0 && netGrowth / firstEmp > 0.05) {
            profilingTags.push({ key: 'stable', label: '稳岗扩岗', tone: 'stable' });
        }
        if (totalResigned > totalRecruited * 1.2 && totalResigned > 0) {
            profilingTags.push({ key: 'turnover', label: '流失偏高', tone: 'turnover' });
        }
        if (currentYearRows.length > 0) {
            const recArr = currentYearRows.map((r) => Number(r.recruited_new) || 0);
            const maxRec = Math.max(...recArr);
            const meanRec = recArr.reduce((a, b) => a + b, 0) / recArr.length;
            if (meanRec > 0 && maxRec > meanRec * 2.5) {
                profilingTags.push({ key: 'seasonal', label: '季节性招工', tone: 'seasonal' });
            }
        }

        // 当年各月配对上年同月 prevYearEmployees（仅保留有当年或上年数据的月份，保持图表整洁）
        const curMonthMap = new Map<string, any>();
        for (const r of currentYearRows) {
            curMonthMap.set(r._monthStr.slice(5, 7), r);
        }
        const prevMonthMap = new Map<string, any>();
        for (const r of prevYearRows) {
            prevMonthMap.set(r._monthStr.slice(5, 7), r);
        }

        const monthlyCompare: Array<{
            month: string;
            employees: number | null;
            prevYearEmployees: number | null;
            shortage: number;
            recruited: number;
            resigned: number;
            netGrowth: number;
        }> = [];

        for (let i = 1; i <= 12; i++) {
            const mm = String(i).padStart(2, '0');
            const cur = curMonthMap.get(mm);
            const prev = prevMonthMap.get(mm);
            if (!cur && !prev) continue;
            const rec = cur ? Number(cur.recruited_new) || 0 : 0;
            const res = cur ? Number(cur.resigned_total) || 0 : 0;
            monthlyCompare.push({
                month: `${i}月`,
                employees: cur ? Number(cur.employees_total) || 0 : null,
                prevYearEmployees: prev ? Number(prev.employees_total) || 0 : null,
                shortage: cur ? Number(cur.shortage_total) || 0 : 0,
                recruited: rec,
                resigned: res,
                netGrowth: rec - res,
            });
        }

        // 保持原有 latest 与近 12 期升序 history 向后兼容
        const latestRow = resolvedReports[0] || null;
        const latestSd = latestRow ? parseShortageDetail(latestRow.shortage_detail) : null;
        const latestMonthStr = latestRow ? normalizeDateOnly(latestRow.report_month) : '';

        const latest = latestRow
            ? {
                  monthLabel: formatMonthLabel(latestMonthStr),
                  employeesTotal: Number(latestRow.employees_total) || 0,
                  recruitedNew: Number(latestRow.recruited_new) || 0,
                  resignedTotal: Number(latestRow.resigned_total) || 0,
                  shortageTotal: Number(latestRow.shortage_total) || 0,
                  shortageGeneral: Number(latestRow.shortage_general ?? latestSd?.general) || 0,
                  shortageTech: Number(latestRow.shortage_tech ?? latestSd?.tech) || 0,
                  shortageMgmt: Number(latestRow.shortage_mgmt ?? latestSd?.mgmt) || 0,
                  plannedRecruitment: Number(latestRow.planned_recruitment) || 0,
                  salaryGeneral: Number(latestRow.salary_general) || 0,
                  salaryTech: Number(latestRow.salary_tech) || 0,
                  salaryMgmt: Number(latestRow.salary_mgmt) || latestSd?.salaryMgmt || 0,
                  status: String(latestRow.status || 'APPROVED'),
              }
            : {
                  monthLabel: '暂无报送',
                  employeesTotal: 0,
                  recruitedNew: 0,
                  resignedTotal: 0,
                  shortageTotal: 0,
                  shortageGeneral: 0,
                  shortageTech: 0,
                  shortageMgmt: 0,
                  plannedRecruitment: 0,
                  salaryGeneral: 0,
                  salaryTech: 0,
                  salaryMgmt: 0,
                  status: 'PENDING',
              };

        const history = allNormalizedAsc.slice(-12).map((r) => ({
            month: r._monthStr,
            monthLabel: formatMonthLabel(r._monthStr),
            employeesTotal: Number(r.employees_total) || 0,
            shortageTotal: Number(r.shortage_total) || 0,
            recruitedNew: Number(r.recruited_new) || 0,
            resignedTotal: Number(r.resigned_total) || 0,
            status: String(r.status || 'APPROVED'),
        }));

        const policyMeta = getIndustryPolicyMeta(company.industry);
        const payload = {
            company: {
                id: String(company.id),
                name: company.name,
                town: company.town || '未划分乡镇',
                industry: company.industry || '未分类',
                policyTag: policyMeta?.tag || null,
                contactPerson: company.contact_person || null,
                contactPhone: phoneInfo.contactPhone,
                canRevealPhone: phoneInfo.canRevealPhone,
                phoneRevealed: phoneInfo.phoneRevealed,
            },
            availableYears,
            activeYear,
            profilingTags,
            yearStats,
            monthlyCompare,
            latest,
            history,
        };

        if (revealPhone) {
            return NextResponse.json(payload, {
                headers: {
                    'Cache-Control': 'no-store',
                    Vary: 'Authorization',
                },
            });
        }

        const finalEtag = buildWeakEtag({
            dataVersion: getDataVersion(),
            route: '/api/mp/gov/enterprises/detail',
            user,
            effectiveTown: resolveEffectiveTown(user, company.town),
            canReview,
            params: {
                companyId: String(company.id),
                year: requestedYear,
                revealPhone: false,
                uid: user.id,
            },
        });
        return jsonWithEtag(payload, finalEtag);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '获取企业档案详情失败' },
            { status: 500 }
        );
    }
}
