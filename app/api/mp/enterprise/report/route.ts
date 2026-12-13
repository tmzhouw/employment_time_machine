import { NextRequest, NextResponse } from 'next/server';
import { authenticateMpRequest } from '@/lib/miniprogram-auth';
import { parseShortageDetail } from '@/lib/mp-guard';
import { getPgPool, normalizeDateOnly } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getIndustryPolicyMeta } from '@/lib/constants';
import { invalidateDataCache } from '@/lib/data';
import { writeAuditLog } from '@/lib/audit';
import { revalidatePath } from 'next/cache';

function getShanghaiCurrentMonth(): { prefix: string; reportMonth: string; displayMonth: string } {
    const shParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date());
    const y = shParts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const m =
        shParts.find((p) => p.type === 'month')?.value ||
        String(new Date().getMonth() + 1).padStart(2, '0');
    return {
        prefix: `${y}-${m}`,
        reportMonth: `${y}-${m}-01`,
        displayMonth: `${y}年${m}月`,
    };
}

export async function GET(request: NextRequest) {
    const session = await authenticateMpRequest(request);
    if (!session?.user) {
        return NextResponse.json({ error: '登录状态已过期，请重新登录' }, { status: 401 });
    }
    if (session.user.role !== 'ENTERPRISE' || !session.user.companyId) {
        return NextResponse.json({ error: '当前账号非企业直报账号' }, { status: 403 });
    }

    const companyId = session.user.companyId;
    const pool = getPgPool();
    let company: any = null;
    let recentReports: any[] = [];

    if (pool) {
        const [cRes, rRes] = await Promise.all([
            pool.query(
                'SELECT id, name, town, industry, contact_person, contact_phone FROM companies WHERE id = $1 LIMIT 1',
                [companyId]
            ),
            pool.query(
                `SELECT report_month, employees_total, recruited_new, resigned_total,
                        shortage_total, shortage_detail, planned_recruitment,
                        salary_general, salary_tech, salary_mgmt, status, reject_reason, updated_at
                 FROM monthly_reports
                 WHERE company_id = $1
                 ORDER BY report_month DESC
                 LIMIT 12`,
                [companyId]
            ),
        ]);
        company = cRes.rows[0] || null;
        recentReports = rRes.rows || [];
    } else {
        const [{ data: cData }, { data: rData }] = await Promise.all([
            supabaseAdmin
                .from('companies')
                .select('id, name, town, industry, contact_person, contact_phone')
                .eq('id', companyId)
                .maybeSingle(),
            supabaseAdmin
                .from('monthly_reports')
                .select(
                    'report_month, employees_total, recruited_new, resigned_total, shortage_total, shortage_detail, planned_recruitment, salary_general, salary_tech, salary_mgmt, status, reject_reason, updated_at'
                )
                .eq('company_id', companyId)
                .order('report_month', { ascending: false })
                .limit(12),
        ]);
        company = cData;
        recentReports = rData || [];
    }

    if (!company) {
        return NextResponse.json(
            { error: '未找到关联的企业档案，请联系管理员核对' },
            { status: 404 }
        );
    }

    const { prefix: currentMonthPrefix, reportMonth, displayMonth } = getShanghaiCurrentMonth();
    const lastReport = recentReports[0] || null;

    let alreadySubmitted = false;
    let baseEmployees = 0;
    let rejectReason: string | null = null;
    let currentStatus: 'PENDING' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' = 'PENDING';
    let currentFormValues: any = null;
    let hasHistoricalBase = false;

    if (lastReport) {
        const lastMonthPrefix = normalizeDateOnly(lastReport.report_month).slice(0, 7);
        if (lastMonthPrefix === currentMonthPrefix) {
            const prevMonthReport = recentReports.find(
                (r) => normalizeDateOnly(r.report_month).slice(0, 7) < currentMonthPrefix
            );
            currentStatus = lastReport.status || 'SUBMITTED';
            const sd = parseShortageDetail(lastReport.shortage_detail);
            currentFormValues = {
                employeesTotal: Number(lastReport.employees_total) || 0,
                recruitedNew: Number(lastReport.recruited_new) || 0,
                resignedTotal: Number(lastReport.resigned_total) || 0,
                shortageGeneral: sd.general,
                shortageTech: sd.tech,
                shortageMgmt: sd.mgmt,
                plannedRecruitment: Number(lastReport.planned_recruitment) || 0,
                salaryGeneral: Number(lastReport.salary_general) || 0,
                salaryTech: Number(lastReport.salary_tech) || 0,
                salaryMgmt: Number(lastReport.salary_mgmt) || sd.salaryMgmt || 0,
            };

            if (lastReport.status === 'REJECTED') {
                alreadySubmitted = false;
                rejectReason = lastReport.reject_reason || '数据存在异常波动，请核实修改后重新提交';
                if (prevMonthReport) {
                    baseEmployees = Number(prevMonthReport.employees_total) || 0;
                    hasHistoricalBase = true;
                } else {
                    baseEmployees = Math.max(
                        0,
                        (Number(lastReport.employees_total) || 0) -
                            (Number(lastReport.recruited_new) || 0) +
                            (Number(lastReport.resigned_total) || 0)
                    );
                    hasHistoricalBase = baseEmployees > 0;
                }
            } else {
                alreadySubmitted = true;
                baseEmployees = prevMonthReport
                    ? Number(prevMonthReport.employees_total) || 0
                    : Number(lastReport.employees_total) || 0;
                hasHistoricalBase = true;
            }
        } else {
            baseEmployees = Number(lastReport.employees_total) || 0;
            hasHistoricalBase = true;
        }
    }

    const policyMeta = getIndustryPolicyMeta(company.industry);

    const history = recentReports.slice(0, 12).map((r) => {
        const mStr = normalizeDateOnly(r.report_month);
        const sd = parseShortageDetail(r.shortage_detail);
        return {
            reportMonth: mStr,
            monthLabel: mStr ? `${mStr.slice(0, 4)}年${mStr.slice(5, 7)}月` : '—',
            employeesTotal: Number(r.employees_total) || 0,
            recruitedNew: Number(r.recruited_new) || 0,
            resignedTotal: Number(r.resigned_total) || 0,
            shortageTotal: Number(r.shortage_total) || 0,
            shortageGeneral: sd.general,
            shortageTech: sd.tech,
            shortageMgmt: sd.mgmt,
            plannedRecruitment: Number(r.planned_recruitment) || 0,
            salaryGeneral: Number(r.salary_general) || 0,
            salaryTech: Number(r.salary_tech) || 0,
            salaryMgmt: Number(r.salary_mgmt) || sd.salaryMgmt || 0,
            status: r.status || 'SUBMITTED',
            rejectReason: r.reject_reason || null,
            updatedAt:
                r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at || null,
        };
    });

    return NextResponse.json({
        company: {
            id: company.id,
            name: company.name,
            town: company.town || '未划分乡镇',
            industry: company.industry || '未分类',
            policyTag: policyMeta?.tag || null,
            contactPerson: company.contact_person || null,
        },
        reportMonth,
        displayMonth,
        baseEmployees,
        hasHistoricalBase,
        alreadySubmitted,
        currentStatus,
        rejectReason,
        currentFormValues,
        history,
    });
}

export async function POST(request: NextRequest) {
    const session = await authenticateMpRequest(request);
    if (!session?.user) {
        return NextResponse.json({ error: '登录状态已过期，请重新登录' }, { status: 401 });
    }
    if (session.user.role !== 'ENTERPRISE' || !session.user.companyId) {
        return NextResponse.json({ error: '仅企业直报账号可提交月度报表' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const { reportMonth: currentServerMonth } = getShanghaiCurrentMonth();
    const reportMonth =
        typeof body?.reportMonth === 'string' && /^\d{4}-\d{2}-01$/.test(body.reportMonth)
            ? body.reportMonth
            : currentServerMonth;

    // 仅允许提交当月报表，防止篡改历史归档期次
    if (reportMonth !== currentServerMonth) {
        return NextResponse.json(
            { error: `当前仅开放 ${currentServerMonth.slice(0, 7)} 期次直报` },
            { status: 400 }
        );
    }

    const toNonNegInt = (v: unknown) => {
        const n = parseInt(String(v ?? '0'), 10);
        return Number.isFinite(n) ? n : 0;
    };
    const toNonNegFloat = (v: unknown) => {
        const n = parseFloat(String(v ?? '0'));
        return Number.isFinite(n) ? Math.round(n) : 0;
    };

    const employeesTotal = toNonNegInt(body?.employeesTotal);
    const recruitedNew = toNonNegInt(body?.recruitedNew);
    const resignedTotal = toNonNegInt(body?.resignedTotal);
    const shortageGeneral = toNonNegInt(body?.shortageGeneral);
    const shortageTech = toNonNegInt(body?.shortageTech);
    const shortageMgmt = toNonNegInt(body?.shortageMgmt);
    const plannedRecruitment = toNonNegInt(body?.plannedRecruitment);
    const salaryGeneral = toNonNegFloat(body?.salaryGeneral);
    const salaryTech = toNonNegFloat(body?.salaryTech);
    const salaryMgmt = toNonNegFloat(body?.salaryMgmt);

    if (
        employeesTotal < 0 ||
        recruitedNew < 0 ||
        resignedTotal < 0 ||
        shortageGeneral < 0 ||
        shortageTech < 0 ||
        shortageMgmt < 0 ||
        plannedRecruitment < 0 ||
        salaryGeneral < 0 ||
        salaryTech < 0 ||
        salaryMgmt < 0
    ) {
        return NextResponse.json({ error: '各项填报人数与薪资不能为负数' }, { status: 400 });
    }

    const shortageTotal = shortageGeneral + shortageTech + shortageMgmt;
    const shortageDetail = {
        general: shortageGeneral,
        tech: shortageTech,
        management: shortageMgmt,
        salary_mgmt: salaryMgmt,
    };

    const companyId = session.user.companyId;
    const notes = '通过「天门用工监测」微信小程序直报';
    const pool = getPgPool();

    try {
        if (pool) {
            // 若当月已通过审批（APPROVED）或已提交（SUBMITTED），拦截重复覆盖（REJECTED 允许重报）
            const existRes = await pool.query(
                'SELECT status FROM monthly_reports WHERE company_id = $1 AND report_month = $2::date LIMIT 1',
                [companyId, reportMonth]
            );
            const existingStatus = existRes.rows[0]?.status;
            if (existingStatus === 'APPROVED' || existingStatus === 'SUBMITTED') {
                return NextResponse.json(
                    { error: '本期月报已提交归档，如需修改请联系辖区专干退回后重报' },
                    { status: 409 }
                );
            }

            await pool.query(
                `INSERT INTO monthly_reports
                 (company_id, report_month, employees_total, recruited_new, resigned_total,
                  shortage_total, shortage_detail, planned_recruitment,
                  salary_general, salary_tech, salary_mgmt, status, reject_reason, notes)
                 VALUES ($1, $2::date, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, 'SUBMITTED', NULL, $12)
                 ON CONFLICT (company_id, report_month)
                 DO UPDATE SET
                    employees_total = EXCLUDED.employees_total,
                    recruited_new = EXCLUDED.recruited_new,
                    resigned_total = EXCLUDED.resigned_total,
                    shortage_total = EXCLUDED.shortage_total,
                    shortage_detail = EXCLUDED.shortage_detail,
                    planned_recruitment = EXCLUDED.planned_recruitment,
                    salary_general = EXCLUDED.salary_general,
                    salary_tech = EXCLUDED.salary_tech,
                    salary_mgmt = EXCLUDED.salary_mgmt,
                    status = 'SUBMITTED',
                    reject_reason = NULL,
                    notes = EXCLUDED.notes,
                    updated_at = NOW()`,
                [
                    companyId,
                    reportMonth,
                    employeesTotal,
                    recruitedNew,
                    resignedTotal,
                    shortageTotal,
                    JSON.stringify(shortageDetail),
                    plannedRecruitment,
                    salaryGeneral,
                    salaryTech,
                    salaryMgmt,
                    notes,
                ]
            );
        } else {
            const { data: existRow } = await supabaseAdmin
                .from('monthly_reports')
                .select('status')
                .eq('company_id', companyId)
                .eq('report_month', reportMonth)
                .maybeSingle();

            if (existRow?.status === 'APPROVED' || existRow?.status === 'SUBMITTED') {
                return NextResponse.json(
                    { error: '本期月报已提交归档，如需修改请联系辖区专干退回后重报' },
                    { status: 409 }
                );
            }

            const { error } = await supabaseAdmin.from('monthly_reports').upsert(
                {
                    company_id: companyId,
                    report_month: reportMonth,
                    employees_total: employeesTotal,
                    recruited_new: recruitedNew,
                    resigned_total: resignedTotal,
                    shortage_total: shortageTotal,
                    shortage_detail: shortageDetail,
                    planned_recruitment: plannedRecruitment,
                    salary_general: salaryGeneral,
                    salary_tech: salaryTech,
                    salary_mgmt: salaryMgmt,
                    status: 'SUBMITTED',
                    reject_reason: null,
                    notes,
                },
                { onConflict: 'company_id, report_month' }
            );
            if (error) throw error;
        }

        await writeAuditLog({
            adminId: session.user.id,
            action: 'MP_SUBMIT_REPORT',
            targetCompanyId: companyId,
            details: {
                reportMonth,
                employeesTotal,
                recruitedNew,
                resignedTotal,
                shortageTotal,
                plannedRecruitment,
            },
        });

        invalidateDataCache();
        revalidatePath('/');
        revalidatePath('/analysis', 'layout');
        revalidatePath('/report', 'layout');
        revalidatePath('/portal');
        revalidatePath('/admin');

        return NextResponse.json({
            success: true,
            reportMonth,
            employeesTotal,
            shortageTotal,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '提交月报失败，请稍后重试' },
            { status: 500 }
        );
    }
}
