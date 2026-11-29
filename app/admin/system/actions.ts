'use server';

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getPgPool } from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function getSystemData() {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('只有超级管理员可以访问系统设置');
    }

    const pool = getPgPool();
    if (pool) {
        const res = await pool.query(`
            SELECT
                al.id,
                al.action,
                al.details,
                al.created_at,
                a.username AS admin_name,
                tu.username AS target_user_name,
                c.name AS target_company_name
            FROM admin_audit_logs al
            LEFT JOIN auth_users a ON al.admin_id = a.id
            LEFT JOIN auth_users tu ON al.target_user_id = tu.id
            LEFT JOIN companies c ON al.target_company_id = c.id
            ORDER BY al.created_at DESC
            LIMIT 100
        `);

        return {
            logs: res.rows.map((l: any) => ({
                ...l,
                created_at: l.created_at instanceof Date ? l.created_at.toISOString() : l.created_at,
                admin_name: l.admin_name || '系统',
            })),
        };
    }

    const { data: logs, error: logErr } = await supabaseAdmin
        .from('admin_audit_logs')
        .select(`
            id, action, details, created_at,
            admin:auth_users!admin_audit_logs_admin_id_fkey(username),
            target_user:auth_users!admin_audit_logs_target_user_id_fkey(username),
            target_company:companies(name)
        `)
        .order('created_at', { ascending: false })
        .limit(100);

    if (logErr) throw new Error(logErr.message);

    return {
        logs: (logs || []).map((l: any) => ({
            ...l,
            admin_name: l.admin?.username || '系统',
            target_user_name: l.target_user?.username,
            target_company_name: l.target_company?.name,
        })),
    };
}
