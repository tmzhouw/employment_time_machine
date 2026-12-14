import { NextRequest, NextResponse } from 'next/server';
import { verifyPasswordAsync, hashPasswordAsync } from '@/lib/bcrypt-worker';
import { requireMpUser } from '@/lib/mp-guard';
import { issueMpBearerSession } from '@/lib/miniprogram-auth';
import { revokeAllUserSessions, invalidateUserSessionCache } from '@/lib/security-guard';
import { getPgPool } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { writeAuditLog } from '@/lib/audit';

interface AuthUserPasswordRow {
    id: string;
    password_hash: string;
    must_change_password?: boolean | null;
}

async function fetchUserPasswordRow(userId: string): Promise<AuthUserPasswordRow | null> {
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query(
            'SELECT id, password_hash, must_change_password FROM auth_users WHERE id = $1 LIMIT 1',
            [userId]
        );
        return (res.rows[0] as AuthUserPasswordRow | undefined) || null;
    }

    const { data, error } = await supabaseAdmin
        .from('auth_users')
        .select('id, password_hash, must_change_password')
        .eq('id', userId)
        .maybeSingle();

    if (!error && data) {
        return data as AuthUserPasswordRow;
    }

    // Fallback for Supabase tables without must_change_password column
    const { data: fallbackData } = await supabaseAdmin
        .from('auth_users')
        .select('id, password_hash')
        .eq('id', userId)
        .maybeSingle();

    return (fallbackData as AuthUserPasswordRow | null) || null;
}

export async function POST(request: NextRequest) {
    const auth = await requireMpUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;

    try {
        const body = await request.json().catch(() => ({}));
        const currentPassword =
            typeof body?.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

        if (!newPassword || newPassword.length < 6) {
            return NextResponse.json(
                { error: '新密码长度至少需要 6 位' },
                { status: 400 }
            );
        }
        if (newPassword.length > 128) {
            return NextResponse.json(
                { error: '新密码长度不能超过 128 位' },
                { status: 400 }
            );
        }

        const userRow = await fetchUserPasswordRow(user.id);
        if (!userRow) {
            return NextResponse.json(
                { error: '账号不存在或已被删除' },
                { status: 404 }
            );
        }

        const mustChange = Boolean(
            userRow.must_change_password ?? user.mustChangePassword ?? user.must_change_password
        );

        // 非首次强制改密时，必须提供并校验原密码，防止绕过校验
        if (!mustChange) {
            if (!currentPassword) {
                return NextResponse.json(
                    { error: '请输入当前登录密码' },
                    { status: 400 }
                );
            }
            const matched = await verifyPasswordAsync(currentPassword, userRow.password_hash);
            if (!matched) {
                return NextResponse.json(
                    { error: '当前密码不正确，请核对后重试' },
                    { status: 400 }
                );
            }
        }

        const passwordHash = await hashPasswordAsync(newPassword, 10);
        const pool = getPgPool();

        if (pool) {
            await pool.query(
                'UPDATE auth_users SET password_hash = $1, must_change_password = false WHERE id = $2',
                [passwordHash, user.id]
            );
        } else {
            const { error } = await supabaseAdmin
                .from('auth_users')
                .update({ password_hash: passwordHash, must_change_password: false })
                .eq('id', user.id);

            if (error) {
                // 兼容未迁移 must_change_password 列的云端库
                const { error: fallbackErr } = await supabaseAdmin
                    .from('auth_users')
                    .update({ password_hash: passwordHash })
                    .eq('id', user.id);
                if (fallbackErr) {
                    throw new Error(fallbackErr.message || '更新密码失败');
                }
            }
        }

        // 改密后立即吊销全部旧会话并失效 15s 会话缓存，确保旧 Token (旧 sid) 立即返回 401
        await revokeAllUserSessions(user.id);
        invalidateUserSessionCache(user.id);

        // 为当前改密设备签发全新 sid 的新会话，使当前用户改密后无需二次重登，而旧 Token 依然保持 401 失效
        const refreshedUser = {
            ...user,
            mustChangePassword: false,
            must_change_password: false,
        };
        const issued = await issueMpBearerSession(refreshedUser);

        await writeAuditLog({
            adminId: user.id,
            action: 'MP_CHANGE_PASSWORD',
            targetCompanyId: user.companyId || user.company_id || null,
            targetUserId: user.id,
            details: {
                role: user.role,
                forced: mustChange,
                channel: 'miniprogram',
            },
        });

        return NextResponse.json({
            success: true,
            token: issued.token,
            expires: issued.expires,
            reloginRequired: false,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '修改密码失败，请稍后重试' },
            { status: 500 }
        );
    }
}
