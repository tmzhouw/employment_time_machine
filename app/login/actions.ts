'use server';

import bcrypt from 'bcryptjs';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getPgPool } from '@/lib/db';
import { login, getDefaultHomeForRole } from '@/lib/auth';
import { redirect } from 'next/navigation';

function sanitizeRedirectTarget(raw: string | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/login')) {
        return null;
    }
    return trimmed;
}

export async function authenticateForm(prevState: any, formData: FormData) {
    const username = (formData.get('username') as string)?.trim();
    const password = formData.get('password') as string;
    const rememberMe = formData.get('rememberMe') === 'on';
    const rawRedirect = formData.get('redirect') as string | null;

    if (!username || !password) {
        return { error: '请输入账号和密码' };
    }

    const pool = getPgPool();
    let user: any = null;

    try {
        if (pool) {
            const res = await pool.query('SELECT * FROM auth_users WHERE username = $1', [username]);
            user = res.rows[0];
        } else {
            const { data, error } = await supabaseAdmin
                .from('auth_users')
                .select('*')
                .eq('username', username)
                .single();
            if (error && error.code !== 'PGRST116') {
                console.error('Login Supabase error:', error);
            }
            user = data;
        }

        if (!user) {
            return { error: '账号或密码错误，请核对后重试' };
        }

        if (!user.is_active) {
            return { error: '账号已被停用，请联系相关政府主管单位' };
        }

        const passwordsMatch = await bcrypt.compare(password, user.password_hash);

        if (!passwordsMatch) {
            return { error: '账号或密码错误，请核对后重试' };
        }

        await login(
            {
                id: user.id,
                username: user.username,
                role: user.role,
                companyId: user.company_id ?? null,
                company_id: user.company_id ?? null,
                town: user.town ?? null,
                mustChangePassword: Boolean(user.must_change_password),
                must_change_password: Boolean(user.must_change_password),
            },
            rememberMe
        );

        if (pool) {
            await pool.query('UPDATE auth_users SET last_login = NOW() WHERE id = $1', [user.id]);
        } else {
            await supabaseAdmin
                .from('auth_users')
                .update({ last_login: new Date().toISOString() })
                .eq('id', user.id);
        }
    } catch (err: any) {
        console.error('Authentication error:', err);
        return { error: '系统连接异常，请稍后再试' };
    }

    if (user.must_change_password) {
        redirect('/portal/profile');
    }

    const safeRedirect = sanitizeRedirectTarget(rawRedirect);

    if (user.role === 'ENTERPRISE') {
        if (safeRedirect && (safeRedirect === '/portal' || safeRedirect.startsWith('/portal/'))) {
            redirect(safeRedirect);
        }
        redirect('/portal');
    }

    if (user.role === 'GOV_VIEWER') {
        if (safeRedirect && !safeRedirect.startsWith('/admin') && safeRedirect !== '/portal') {
            redirect(safeRedirect);
        }
        redirect(getDefaultHomeForRole(user.role));
    }

    if (user.role === 'SUPER_ADMIN' || user.role === 'TOWN_ADMIN') {
        if (safeRedirect && safeRedirect !== '/portal') {
            redirect(safeRedirect);
        }
        redirect('/');
    }

    redirect(getDefaultHomeForRole(user.role));
}
