'use server';

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getPgPool } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { invalidateDataCache } from '@/lib/data';
import { revalidatePath } from 'next/cache';
import type { ParsedExcelReportRow } from '@/lib/excel-parser';

function normalizePgDate(val: any): string | null {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return String(val);
}

async function fetchAuthorizedCompanies(sessionUser: { id: string; role: string; town?: string | null }) {
    const pool = getPgPool();
    let companies: any[] = [];

    if (pool) {
        const res = await pool.query(
            `SELECT id, name, town, manager_id FROM companies WHERE name NOT ILIKE 'Security Test Corp%'`
        );
        companies = res.rows;
    } else {
        const { data, error } = await supabaseAdmin
            .from('companies')
            .select('id, name, town, manager_id')
            .not('name', 'ilike', 'Security Test Corp%');
        if (error) throw new Error(error.message);
        companies = data || [];
    }

    if (sessionUser.role === 'TOWN_ADMIN') {
        return companies.filter(
            (comp) => comp.manager_id === sessionUser.id || (sessionUser.town && comp.town === sessionUser.town)
        );
    }
    return companies;
}

async function assertCompanyWritable(companyId: string, sessionUser: { id: string; role: string; town?: string | null }) {
    if (sessionUser.role === 'SUPER_ADMIN') return;
    const pool = getPgPool();
    let comp: any = null;
    if (pool) {
        const res = await pool.query('SELECT id, town, manager_id FROM companies WHERE id = $1 LIMIT 1', [companyId]);
        comp = res.rows[0];
    } else {
        const { data } = await supabaseAdmin
            .from('companies')
            .select('id, town, manager_id')
            .eq('id', companyId)
            .single();
        comp = data;
    }
    if (!comp) throw new Error('企业不存在');
    const allowed =
        comp.manager_id === sessionUser.id || (sessionUser.town && comp.town === sessionUser.town);
    if (!allowed) {
        throw new Error('无权审核或修改非本辖区企业报表');
    }
}

export async function getReportingStatus(reportMonth: string) {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    const [yearStr, monthStr] = reportMonth.split('-');
    let prevMonthNum = parseInt(monthStr, 10) - 1;
    let prevYearNum = parseInt(yearStr, 10);
    if (prevMonthNum === 0) {
        prevMonthNum = 12;
        prevYearNum -= 1;
    }
    const prevMonthStr = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}-01`;

    const shParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date());
    const shYear = shParts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const shMonth = shParts.find((p) => p.type === 'month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    const currentMonthKey = `${shYear}-${shMonth}`;
    const selectedMonthKey = `${yearStr}-${monthStr}`;
    const isCurrentMonth = currentMonthKey === selectedMonthKey;

    const pool = getPgPool();

    if (pool) {
        const params: any[] = [reportMonth, prevMonthStr];
        const whereParts: string[] = ["c.name NOT ILIKE 'Security Test Corp%'"];

        if (session.user.role === 'TOWN_ADMIN') {
            if (session.user.town) {
                params.push(session.user.id, session.user.town);
                whereParts.push(`(c.manager_id = $${params.length - 1} OR c.town = $${params.length})`);
            } else {
                params.push(session.user.id);
                whereParts.push(`c.manager_id = $${params.length}`);
            }
        }

        const joinType = isCurrentMonth ? 'LEFT JOIN' : 'INNER JOIN';
        const res = await pool.query(
            `SELECT
                c.id,
                c.name,
                c.town,
                cur.status,
                cur.employees_total,
                cur.recruited_new,
                cur.resigned_total,
                cur.shortage_total,
                cur.shortage_detail,
                cur.planned_recruitment,
                cur.updated_at,
                cur.reject_reason,
                (cur.company_id IS NOT NULL) AS has_current_report,
                prev.employees_total AS prev_employees_total
             FROM companies c
             ${joinType} monthly_reports cur
               ON cur.company_id = c.id AND cur.report_month = $1::date
             LEFT JOIN monthly_reports prev
               ON prev.company_id = c.id AND prev.report_month = $2::date AND prev.employees_total IS NOT NULL
             WHERE ${whereParts.join(' AND ')}`,
            params
        );

        return res.rows.map((row: any) => {
            const hasReport = Boolean(row.has_current_report);
            const currentEmployees = hasReport ? Number(row.employees_total) || 0 : 0;
            const hasPrev = row.prev_employees_total !== null && row.prev_employees_total !== undefined;
            const prevEmployeesVal = hasPrev ? Number(row.prev_employees_total) : undefined;

            let hasWarning = false;
            let warningDetails = '';

            if (hasReport && row.employees_total !== null && row.employees_total !== undefined && hasPrev && (prevEmployeesVal || 0) > 0) {
                const changePercent = Math.abs((currentEmployees - prevEmployeesVal!) / prevEmployeesVal!);
                if (changePercent >= 0.3) {
                    hasWarning = true;
                    warningDetails = `总人数上月 ${prevEmployeesVal} 人，本月 ${currentEmployees} 人，波动达 ${(changePercent * 100).toFixed(0)}%`;
                }
            }

            return {
                id: row.id,
                name: row.name,
                town: row.town,
                status: hasReport ? row.status || 'SUBMITTED' : 'PENDING',
                updatedAt: hasReport ? normalizePgDate(row.updated_at) : null,
                hasWarning,
                warningDetails,
                currentEmployees,
                prevEmployees:
                    prevEmployeesVal !== undefined
                        ? prevEmployeesVal
                        : hasReport
                        ? currentEmployees - (Number(row.recruited_new) || 0) + (Number(row.resigned_total) || 0)
                        : 0,
                recruitedNew: hasReport ? Number(row.recruited_new) || 0 : 0,
                resignedTotal: hasReport ? Number(row.resigned_total) || 0 : 0,
                shortageDetail: (hasReport && row.shortage_detail) || { general: 0, tech: 0, management: 0 },
                plannedRecruitment: hasReport ? Number(row.planned_recruitment) || 0 : 0,
                rejectReason: hasReport ? row.reject_reason || null : null,
            };
        });
    }

    const filteredCompanies = await fetchAuthorizedCompanies(session.user);
    const companyIds = filteredCompanies.map((c) => c.id);

    if (companyIds.length === 0) return [];

    let currentReports: any[] = [];
    let prevReports: any[] = [];

    {
        const [currentReportsResp, prevReportsResp] = await Promise.all([
            supabaseAdmin
                .from('monthly_reports')
                .select(
                    'company_id, status, employees_total, recruited_new, resigned_total, shortage_total, shortage_detail, planned_recruitment, updated_at, reject_reason'
                )
                .eq('report_month', reportMonth)
                .in('company_id', companyIds),

            supabaseAdmin
                .from('monthly_reports')
                .select('company_id, employees_total')
                .eq('report_month', prevMonthStr)
                .in('company_id', companyIds)
                .not('employees_total', 'is', null),
        ]);

        if (currentReportsResp.error) {
            console.error('[DEBUG] Error fetching current reports:', currentReportsResp.error);
        }
        currentReports = currentReportsResp.data || [];
        prevReports = prevReportsResp.data || [];
    }

    const reportMap = new Map(currentReports.map((r) => [r.company_id, r]));
    const prevReportMap = new Map(prevReports.map((r) => [r.company_id, r]));

    const displayCompanies = isCurrentMonth
        ? filteredCompanies
        : filteredCompanies.filter((comp) => reportMap.has(comp.id));

    return displayCompanies.map((comp) => {
        const report = reportMap.get(comp.id);
        const prevReport = prevReportMap.get(comp.id);

        let hasWarning = false;
        let warningDetails = '';

        if (
            report &&
            report.employees_total !== undefined &&
            prevReport &&
            prevReport.employees_total !== undefined &&
            prevReport.employees_total > 0
        ) {
            const current = report.employees_total;
            const previous = prevReport.employees_total;
            const changePercent = Math.abs((current - previous) / previous);

            if (changePercent >= 0.3) {
                hasWarning = true;
                warningDetails = `总人数上月 ${previous} 人，本月 ${current} 人，波动达 ${(changePercent * 100).toFixed(0)}%`;
            }
        }

        return {
            id: comp.id,
            name: comp.name,
            town: comp.town,
            status: report ? report.status || 'SUBMITTED' : 'PENDING',
            updatedAt: report ? report.updated_at : null,
            hasWarning,
            warningDetails,
            currentEmployees: report?.employees_total || 0,
            prevEmployees:
                prevReport?.employees_total !== undefined
                    ? prevReport.employees_total
                    : report
                    ? report.employees_total - (report.recruited_new || 0) + (report.resigned_total || 0)
                    : 0,
            recruitedNew: report?.recruited_new || 0,
            resignedTotal: report?.resigned_total || 0,
            shortageDetail: report?.shortage_detail || { general: 0, tech: 0, management: 0 },
            plannedRecruitment: report?.planned_recruitment || 0,
            rejectReason: report?.reject_reason || null,
        };
    });
}

export async function approveReport(
    companyId: string,
    reportMonth: string,
    correctedEmployees?: number,
    recruitedNew?: number,
    resignedTotal?: number,
    shortageDetail?: { general: number; tech: number; management: number },
    plannedRecruitment?: number
) {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    await assertCompanyWritable(companyId, session.user);

    const updates: any = { status: 'APPROVED' };
    if (correctedEmployees !== undefined) updates.employees_total = correctedEmployees;
    if (recruitedNew !== undefined) updates.recruited_new = recruitedNew;
    if (resignedTotal !== undefined) updates.resigned_total = resignedTotal;

    if (shortageDetail !== undefined) {
        const total = (shortageDetail.general || 0) + (shortageDetail.tech || 0) + (shortageDetail.management || 0);
        updates.shortage_detail = shortageDetail;
        updates.shortage_total = total;
    }
    if (plannedRecruitment !== undefined) updates.planned_recruitment = plannedRecruitment;

    const pool = getPgPool();
    if (pool) {
        const setClauses: string[] = ['status = $1', 'updated_at = NOW()'];
        const values: any[] = ['APPROVED'];

        const pushField = (col: string, val: any, cast = '') => {
            if (val !== undefined) {
                values.push(val);
                setClauses.push(`${col} = $${values.length}${cast}`);
            }
        };

        pushField('employees_total', updates.employees_total);
        pushField('recruited_new', updates.recruited_new);
        pushField('resigned_total', updates.resigned_total);
        if (updates.shortage_detail !== undefined) {
            pushField('shortage_detail', JSON.stringify(updates.shortage_detail), '::jsonb');
            pushField('shortage_total', updates.shortage_total);
        }
        pushField('planned_recruitment', updates.planned_recruitment);

        values.push(companyId, reportMonth);
        await pool.query(
            `UPDATE monthly_reports SET ${setClauses.join(', ')}
             WHERE company_id = $${values.length - 1}::uuid AND report_month = $${values.length}::date`,
            values
        );
    } else {
        const { error } = await supabaseAdmin
            .from('monthly_reports')
            .update(updates)
            .eq('company_id', companyId)
            .eq('report_month', reportMonth);

        if (error) throw new Error(error.message);
    }

    await writeAuditLog({
        adminId: session.user.id,
        action: 'EDIT_REPORT_DATA',
        targetCompanyId: companyId,
        details: { reportMonth, correctedEmployees, action: 'APPROVED' },
    });

    invalidateDataCache();
    revalidatePath('/');
    revalidatePath('/analysis', 'layout');
    revalidatePath('/report', 'layout');
    revalidatePath('/admin');
    return { success: true };
}

export async function rejectReport(companyId: string, reportMonth: string, reason: string) {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    if (!reason || reason.trim().length === 0) {
        throw new Error('必须填写驳回原因');
    }

    await assertCompanyWritable(companyId, session.user);
    const trimmedReason = reason.trim();
    const pool = getPgPool();

    if (pool) {
        await pool.query(
            `UPDATE monthly_reports
             SET status = 'REJECTED', reject_reason = $1, updated_at = NOW()
             WHERE company_id = $2::uuid AND report_month = $3::date`,
            [trimmedReason, companyId, reportMonth]
        );
    } else {
        const { error } = await supabaseAdmin
            .from('monthly_reports')
            .update({
                status: 'REJECTED',
                reject_reason: trimmedReason,
            })
            .eq('company_id', companyId)
            .eq('report_month', reportMonth);

        if (error) throw new Error(error.message);
    }

    await writeAuditLog({
        adminId: session.user.id,
        action: 'REJECT_REPORT',
        targetCompanyId: companyId,
        details: { reportMonth, reason: trimmedReason },
    });

    invalidateDataCache();
    revalidatePath('/');
    revalidatePath('/analysis', 'layout');
    revalidatePath('/report', 'layout');
    revalidatePath('/admin');
    return { success: true };
}

export async function matchCompaniesForImport(companyNames: string[]) {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    const authorizedCompanies = await fetchAuthorizedCompanies(session.user);
    const nameSet = new Map<string, { id: string; name: string; town: string }>();
    for (const c of authorizedCompanies) {
        nameSet.set((c.name || '').trim(), { id: c.id, name: c.name, town: c.town || '未知' });
    }

    const matched: string[] = [];
    const unmatched: string[] = [];
    for (const rawName of companyNames) {
        const cleaned = rawName.trim();
        if (!cleaned) continue;
        if (nameSet.has(cleaned)) {
            matched.push(cleaned);
        } else {
            unmatched.push(cleaned);
        }
    }

    return { matchedCount: matched.length, unmatchedNames: unmatched };
}

export async function importExcelReports(reportMonth: string, rows: ParsedExcelReportRow[]) {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(reportMonth)) {
        throw new Error('无效的报表月份格式');
    }

    const authorizedCompanies = await fetchAuthorizedCompanies(session.user);
    const companyMap = new Map<string, string>();
    for (const c of authorizedCompanies) {
        companyMap.set((c.name || '').trim(), c.id);
    }

    const payloads: any[] = [];
    const unmatchedNames: string[] = [];

    for (const row of rows) {
        const companyId = companyMap.get((row.companyName || '').trim());
        if (!companyId) {
            if (row.companyName) unmatchedNames.push(row.companyName.trim());
            continue;
        }
        const shortageTotal = row.shortageGeneral + row.shortageTech + row.shortageMgmt;
        payloads.push({
            company_id: companyId,
            report_month: reportMonth,
            employees_total: Math.max(0, row.employeesTotal),
            recruited_new: Math.max(0, row.recruitedNew),
            resigned_total: Math.max(0, row.resignedTotal),
            shortage_total: Math.max(0, shortageTotal),
            shortage_detail: {
                general: Math.max(0, row.shortageGeneral),
                tech: Math.max(0, row.shortageTech),
                management: Math.max(0, row.shortageMgmt),
                salary_mgmt: Math.max(0, row.salaryMgmt),
            },
            planned_recruitment: Math.max(0, row.plannedRecruitment),
            salary_general: Math.max(0, row.salaryGeneral),
            salary_tech: Math.max(0, row.salaryTech),
            salary_mgmt: Math.max(0, row.salaryMgmt),
            status: 'APPROVED',
            notes: '管理员 Excel 批量导入',
        });
    }

    if (payloads.length === 0) {
        throw new Error('未匹配到任何当前账号有权限的企业记录');
    }

    const pool = getPgPool();
    if (pool) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            for (const p of payloads) {
                await client.query(
                    `INSERT INTO monthly_reports
                     (company_id, report_month, employees_total, recruited_new, resigned_total,
                      shortage_total, shortage_detail, planned_recruitment, salary_general, salary_tech, salary_mgmt, status, notes)
                     VALUES ($1, $2::date, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13)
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
                        status = EXCLUDED.status,
                        notes = EXCLUDED.notes,
                        updated_at = NOW()`,
                    [
                        p.company_id,
                        p.report_month,
                        p.employees_total,
                        p.recruited_new,
                        p.resigned_total,
                        p.shortage_total,
                        JSON.stringify(p.shortage_detail),
                        p.planned_recruitment,
                        p.salary_general,
                        p.salary_tech,
                        p.salary_mgmt,
                        p.status,
                        p.notes,
                    ]
                );
            }
            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } else {
        const { error } = await supabaseAdmin
            .from('monthly_reports')
            .upsert(payloads, { onConflict: 'company_id, report_month' });
        if (error) throw new Error(error.message);
    }

    await writeAuditLog({
        adminId: session.user.id,
        action: 'IMPORT_EXCEL_REPORTS',
        details: {
            reportMonth,
            importedCount: payloads.length,
            unmatchedCount: unmatchedNames.length,
        },
    });

    invalidateDataCache();
    revalidatePath('/');
    revalidatePath('/analysis', 'layout');
    revalidatePath('/report', 'layout');
    revalidatePath('/admin');

    return {
        success: true,
        importedCount: payloads.length,
        unmatchedNames,
    };
}
