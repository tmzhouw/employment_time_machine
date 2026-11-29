import 'server-only';
import { getPgPool } from './db';
import { supabaseAdmin } from './supabase-admin';

export interface AuditLogInput {
    adminId: string;
    action: string;
    targetCompanyId?: string | null;
    targetUserId?: string | null;
    details?: Record<string, any>;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
    const pool = getPgPool();
    try {
        if (pool) {
            await pool.query(
                `INSERT INTO admin_audit_logs (admin_id, action, target_company_id, target_user_id, details)
                 VALUES ($1, $2, $3, $4, $5::jsonb)`,
                [
                    input.adminId,
                    input.action,
                    input.targetCompanyId || null,
                    input.targetUserId || null,
                    JSON.stringify(input.details || {}),
                ]
            );
            return;
        }

        await supabaseAdmin.from('admin_audit_logs').insert({
            admin_id: input.adminId,
            action: input.action,
            target_company_id: input.targetCompanyId || null,
            target_user_id: input.targetUserId || null,
            details: input.details || {},
        });
    } catch (err) {
        console.warn('[AuditLog] 写入审计日志失败:', (err as Error).message);
    }
}
