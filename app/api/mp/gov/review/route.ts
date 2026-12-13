import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireMpAdminUser, canAccessCompanyInScope } from '@/lib/mp-guard';
import { getPgPool } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { writeAuditLog } from '@/lib/audit';
import { invalidateDataCache } from '@/lib/data';

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
    const auth = await requireMpAdminUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;

    try {
        const body = await request.json().catch(() => ({}));
        const companyId = typeof body?.companyId === 'string' ? body.companyId.trim() : '';
        const rawMonth = typeof body?.reportMonth === 'string' ? body.reportMonth.trim() : '';
        const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
        const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

        if (!companyId || !UUID_REGEX.test(companyId)) {
            return NextResponse.json({ error: '无效的企业编号' }, { status: 400 });
        }

        let reportMonth = rawMonth;
        if (/^\d{4}-\d{2}$/.test(reportMonth)) {
            reportMonth = `${reportMonth}-01`;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(reportMonth)) {
            return NextResponse.json({ error: '无效的报送月份格式' }, { status: 400 });
        }

        if (action !== 'APPROVE' && action !== 'REJECT') {
            return NextResponse.json({ error: '无效的审核动作，仅支持 APPROVE 或 REJECT' }, { status: 400 });
        }

        if (action === 'REJECT' && !reason) {
            return NextResponse.json({ error: '退回重报必须填写退回原因' }, { status: 400 });
        }

        const pool = getPgPool();
        let company: { id: string; name: string; town: string | null; manager_id: string | null } | null =
            null;

        if (pool) {
            const cRes = await pool.query(
                'SELECT id, name, town, manager_id FROM companies WHERE id = $1::uuid LIMIT 1',
                [companyId]
            );
            company = cRes.rows[0] || null;
        } else {
            const { data } = await supabaseAdmin
                .from('companies')
                .select('id, name, town, manager_id')
                .eq('id', companyId)
                .maybeSingle();
            company = data || null;
        }

        if (!company) {
            return NextResponse.json({ error: '目标企业不存在' }, { status: 404 });
        }

        // 辖区强制隔离：TOWN_ADMIN 严禁跨乡镇审核
        if (!canAccessCompanyInScope(user, company)) {
            return NextResponse.json(
                { error: '无权审核非本辖区企业月报' },
                { status: 403 }
            );
        }

        const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        const nextRejectReason = action === 'REJECT' ? reason : null;

        if (pool) {
            const updateRes = await pool.query(
                `UPDATE monthly_reports
                 SET status = $1, reject_reason = $2, updated_at = NOW()
                 WHERE company_id = $3::uuid AND report_month = $4::date`,
                [nextStatus, nextRejectReason, companyId, reportMonth]
            );
            if (!updateRes.rowCount) {
                return NextResponse.json(
                    { error: '未找到该企业对应月份的报送记录' },
                    { status: 404 }
                );
            }
        } else {
            const { data: updatedRows, error } = await supabaseAdmin
                .from('monthly_reports')
                .update({
                    status: nextStatus,
                    reject_reason: nextRejectReason,
                })
                .eq('company_id', companyId)
                .eq('report_month', reportMonth)
                .select('id');

            if (error) {
                throw new Error(error.message || '更新审核状态失败');
            }
            if (!updatedRows || updatedRows.length === 0) {
                return NextResponse.json(
                    { error: '未找到该企业对应月份的报送记录' },
                    { status: 404 }
                );
            }
        }

        await writeAuditLog({
            adminId: user.id,
            action: action === 'APPROVE' ? 'MP_APPROVE_REPORT' : 'MP_REJECT_REPORT',
            targetCompanyId: companyId,
            details: {
                companyName: company.name,
                town: company.town,
                reportMonth,
                action,
                reason: nextRejectReason,
                channel: 'miniprogram',
            },
        });

        invalidateDataCache();
        revalidatePath('/');
        revalidatePath('/analysis', 'layout');
        revalidatePath('/report', 'layout');
        revalidatePath('/admin');
        revalidatePath('/portal');

        return NextResponse.json({ success: true });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '月报审核处理失败，请稍后重试' },
            { status: 500 }
        );
    }
}
