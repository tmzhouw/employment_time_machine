'use server';

import { getSession, login } from '@/lib/auth';
import { getPgPool } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { hashPasswordAsync } from '@/lib/bcrypt-worker';
import { revokeAllUserSessions, invalidateUserSessionCache } from '@/lib/security-guard';

export async function changePassword(prevState: any, formData: FormData) {
    const session = await getSession();

    if (!session || !session.user.id) {
        return { error: '未授权或登录已过期，请重新登录。' };
    }

    const newPassword = formData.get('newPassword') as string;
    const confirmPassword = formData.get('confirmPassword') as string;

    if (!newPassword || newPassword.length < 6) {
        return { error: '密码长度至少需要6位。' };
    }

    if (newPassword !== confirmPassword) {
        return { error: '两次输入的密码不一致。' };
    }

    try {
        const passwordHash = await hashPasswordAsync(newPassword, 10);
        const pool = getPgPool();

        if (pool) {
            await pool.query(
                'UPDATE auth_users SET password_hash = $1, must_change_password = false WHERE id = $2',
                [passwordHash, session.user.id]
            );
        } else {
            // Supabase 线上表结构无 must_change_password 字段，仅更新 password_hash
            const { error } = await supabaseAdmin
                .from('auth_users')
                .update({ password_hash: passwordHash })
                .eq('id', session.user.id);

            if (error) {
                console.error('Change password DB error:', error);
                return { error: '由于系统原因修改失败，请稍后重试。' };
            }
        }

        // 改密后先吊销全部旧会话并立即失效缓存，再为当前 Web 设备签发新会话
        await revokeAllUserSessions(session.user.id);
        invalidateUserSessionCache(session.user.id);

        await login({
            ...session.user,
            mustChangePassword: false,
            must_change_password: false,
        });

        return { success: true };
    } catch (e: any) {
        console.error('Change password error:', e);
        return { error: '修改密码时发生未知错误。' };
    }
}
