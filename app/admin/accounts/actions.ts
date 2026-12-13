'use server';

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getPgPool } from '@/lib/db';
import { getSession, login, maskPhone, type UserRole } from '@/lib/auth';
import { ensureMpAuthColumns, clearUserOpenId } from '@/lib/miniprogram-auth';
import { revokeAllUserSessions, invalidateUserSessionCache } from '@/lib/security-guard';
import { hashPasswordAsync, verifyPasswordAsync } from '@/lib/bcrypt-worker';
import { writeAuditLog } from '@/lib/audit';
import { revalidatePath } from 'next/cache';

async function checkUsernameExists(username: string): Promise<boolean> {
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query('SELECT id FROM auth_users WHERE username = $1 LIMIT 1', [username]);
        return res.rows.length > 0;
    }
    const { data } = await supabaseAdmin.from('auth_users').select('id').eq('username', username).single();
    return Boolean(data);
}

async function insertAuthUser(params: {
    username: string;
    passwordHash: string;
    role: UserRole;
    town?: string | null;
}): Promise<string> {
    const pool = getPgPool();
    if (pool) {
        const res = await pool.query(
            `INSERT INTO auth_users (username, password_hash, role, town, must_change_password)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [params.username, params.passwordHash, params.role, params.town || null, params.role !== 'SUPER_ADMIN']
        );
        return res.rows[0].id;
    }

    const { data, error } = await supabaseAdmin
        .from('auth_users')
        .insert({
            username: params.username,
            password_hash: params.passwordHash,
            role: params.role,
        })
        .select('id')
        .single();

    if (error || !data) throw new Error(error?.message || '创建用户失败');
    return data.id;
}

async function resetRoleUserPassword(userId: string, role: UserRole) {
    const hash = await hashPasswordAsync('123456', 10);
    const pool = getPgPool();
    if (pool) {
        await pool.query(
            'UPDATE auth_users SET password_hash = $1, must_change_password = true WHERE id = $2 AND role = $3',
            [hash, userId, role]
        );
    } else {
        const { error } = await supabaseAdmin
            .from('auth_users')
            .update({ password_hash: hash })
            .eq('id', userId)
            .eq('role', role);
        if (error) throw new Error(error.message);
    }
    await revokeAllUserSessions(userId);
    invalidateUserSessionCache(userId);
}

export async function getAccountData() {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('只有超级管理员可以访问此页面');
    }

    const pool = getPgPool();
    if (pool) {
        await ensureMpAuthColumns();
        const [managersRes, viewersRes, enterprisesRes, adminsRes] = await Promise.all([
            pool.query(
                `SELECT id, username, town, is_active, last_login, (wx_openid IS NOT NULL) AS wx_bound FROM auth_users WHERE role = 'TOWN_ADMIN' ORDER BY created_at DESC`
            ),
            pool.query(
                `SELECT id, username, is_active, last_login, (wx_openid IS NOT NULL) AS wx_bound FROM auth_users WHERE role = 'GOV_VIEWER' ORDER BY created_at DESC`
            ),
            pool.query(
                `SELECT u.id, u.username, u.is_active, u.last_login, u.company_id, (u.wx_openid IS NOT NULL) AS wx_bound, c.name AS company_name
                 FROM auth_users u
                 LEFT JOIN companies c ON u.company_id = c.id
                 WHERE u.role = 'ENTERPRISE'
                 ORDER BY u.created_at DESC`
            ),
            pool.query(
                `SELECT id, username, is_active, last_login, (wx_openid IS NOT NULL) AS wx_bound FROM auth_users WHERE role = 'SUPER_ADMIN' ORDER BY created_at DESC`
            ),
        ]);

        const normalizeDate = (rows: any[]) =>
            rows.map(r => ({
                ...r,
                wx_bound: Boolean(r.wx_bound),
                last_login: r.last_login instanceof Date ? r.last_login.toISOString() : r.last_login,
            }));

        return {
            managers: normalizeDate(managersRes.rows),
            viewers: normalizeDate(viewersRes.rows),
            enterprises: normalizeDate(enterprisesRes.rows).map(e => ({
                ...e,
                username: maskPhone(e.username),
                companyName: e.company_name || '未关联',
            })),
            admins: normalizeDate(adminsRes.rows),
        };
    }

    const [managersResp, viewersResp, enterprisesResp, adminsResp] = await Promise.all([
        supabaseAdmin
            .from('auth_users')
            .select('*')
            .eq('role', 'TOWN_ADMIN')
            .order('created_at', { ascending: false }),

        supabaseAdmin
            .from('auth_users')
            .select('*')
            .eq('role', 'GOV_VIEWER')
            .order('created_at', { ascending: false }),

        supabaseAdmin
            .from('auth_users')
            .select('*')
            .eq('role', 'ENTERPRISE')
            .order('created_at', { ascending: false }),

        supabaseAdmin
            .from('auth_users')
            .select('*')
            .eq('role', 'SUPER_ADMIN')
            .order('created_at', { ascending: false }),
    ]);

    if (managersResp.error) throw new Error(managersResp.error.message);
    if (viewersResp.error) throw new Error(viewersResp.error.message);
    if (enterprisesResp.error) throw new Error(enterprisesResp.error.message);
    if (adminsResp.error) throw new Error(adminsResp.error.message);

    const sanitizeUser = (r: any) => ({
        id: r.id,
        username: r.username,
        town: r.town ?? null,
        is_active: r.is_active,
        last_login: r.last_login,
        company_id: r.company_id ?? null,
        wx_bound: Boolean(r.wx_openid),
    });

    const managers = (managersResp.data || []).map(sanitizeUser);
    const viewers = (viewersResp.data || []).map(sanitizeUser);
    const enterprises = (enterprisesResp.data || []).map(sanitizeUser);
    const admins = (adminsResp.data || []).map(sanitizeUser);

    const companyIds = enterprises.map(e => e.company_id).filter(Boolean);
    let companyMap = new Map<string, string>();
    if (companyIds.length > 0) {
        const { data: companies } = await supabaseAdmin
            .from('companies')
            .select('id, name')
            .in('id', companyIds);
        companyMap = new Map((companies || []).map(c => [c.id, c.name]));
    }

    return {
        managers,
        viewers,
        enterprises: enterprises.map(e => ({
            ...e,
            username: maskPhone(e.username),
            companyName: companyMap.get(e.company_id) || '未关联',
        })),
        admins,
    };
}

export async function createManager(prevState: any, formData: FormData) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        return { error: '未授权' };
    }

    const username = (formData.get('username') as string)?.trim();
    const desc = (formData.get('desc') as string)?.trim();

    if (!username || username.length < 4) {
        return { error: '账号名称必须至少4个字符' };
    }

    try {
        if (await checkUsernameExists(username)) {
            return { error: '该管理员账号已存在' };
        }

        const hash = await hashPasswordAsync('123456', 10);
        const newUserId = await insertAuthUser({ username, passwordHash: hash, role: 'TOWN_ADMIN' });

        await writeAuditLog({
            adminId: session.user.id,
            action: 'CREATE_MANAGER',
            targetUserId: newUserId,
            details: { username, desc, role: 'TOWN_ADMIN' },
        });

        revalidatePath('/admin/accounts');
        return { success: true, message: `专员账号 ${username} 创建成功，初始密码 123456` };
    } catch (e: any) {
        return { error: e.message || '创建失败' };
    }
}

export async function createViewer(prevState: any, formData: FormData) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        return { error: '仅超级管理员可创建决策查阅账号' };
    }

    const username = (formData.get('username') as string)?.trim();
    const desc = (formData.get('desc') as string)?.trim();

    if (!username || username.length < 4) {
        return { error: '账号名称必须至少4个字符' };
    }

    try {
        if (await checkUsernameExists(username)) {
            return { error: '该账号名称已存在' };
        }

        const hash = await hashPasswordAsync('123456', 10);
        const newUserId = await insertAuthUser({ username, passwordHash: hash, role: 'GOV_VIEWER' });

        await writeAuditLog({
            adminId: session.user.id,
            action: 'CREATE_VIEWER',
            targetUserId: newUserId,
            details: { username, desc, role: 'GOV_VIEWER' },
        });

        revalidatePath('/admin/accounts');
        return { success: true, message: `决策查阅账号 ${username} 创建成功，初始密码 123456` };
    } catch (e: any) {
        return { error: e.message || '创建失败' };
    }
}

export async function toggleUserActive(userId: string, nextActive: boolean) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权');
    }
    if (userId === session.user.id) {
        throw new Error('不能停用当前登录的账号');
    }

    const pool = getPgPool();
    if (pool) {
        await pool.query('UPDATE auth_users SET is_active = $1 WHERE id = $2', [nextActive, userId]);
    } else {
        const { error } = await supabaseAdmin
            .from('auth_users')
            .update({ is_active: nextActive })
            .eq('id', userId);
        if (error) throw new Error(error.message);
    }

    if (!nextActive) {
        await revokeAllUserSessions(userId);
    }
    invalidateUserSessionCache(userId);

    await writeAuditLog({
        adminId: session.user.id,
        action: nextActive ? 'ENABLE_USER' : 'DISABLE_USER',
        targetUserId: userId,
        details: { is_active: nextActive },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}

export async function resetManagerPassword(userId: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权');
    }

    await resetRoleUserPassword(userId, 'TOWN_ADMIN');
    await writeAuditLog({
        adminId: session.user.id,
        action: 'RESET_PASSWORD',
        targetUserId: userId,
        details: { action: 'Force reset to 123456', role: 'TOWN_ADMIN' },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}

export async function resetViewerPassword(userId: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权');
    }

    await resetRoleUserPassword(userId, 'GOV_VIEWER');
    await writeAuditLog({
        adminId: session.user.id,
        action: 'RESET_PASSWORD',
        targetUserId: userId,
        details: { action: 'Force reset to 123456', role: 'GOV_VIEWER' },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}

export async function resetEnterprisePassword(userId: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权');
    }

    await resetRoleUserPassword(userId, 'ENTERPRISE');
    await writeAuditLog({
        adminId: session.user.id,
        action: 'RESET_PASSWORD',
        targetUserId: userId,
        details: { action: 'Force reset to 123456', role: 'ENTERPRISE' },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}

export async function changeAdminPassword(oldRaw: string, newRaw: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权');
    }

    if (!newRaw || newRaw.length < 6) {
        throw new Error('新密码太短 (至少6位)');
    }

    const pool = getPgPool();
    let currentHash: string | null = null;
    if (pool) {
        const res = await pool.query('SELECT password_hash FROM auth_users WHERE id = $1 LIMIT 1', [session.user.id]);
        currentHash = res.rows[0]?.password_hash || null;
    } else {
        const { data: user } = await supabaseAdmin
            .from('auth_users')
            .select('password_hash')
            .eq('id', session.user.id)
            .single();
        currentHash = user?.password_hash || null;
    }

    if (!currentHash) throw new Error('用户不存在');

    const isValid = await verifyPasswordAsync(oldRaw, currentHash);
    if (!isValid) throw new Error('原密码错误');

    const newHash = await hashPasswordAsync(newRaw, 10);
    if (pool) {
        await pool.query('UPDATE auth_users SET password_hash = $1 WHERE id = $2', [newHash, session.user.id]);
    } else {
        const { error } = await supabaseAdmin
            .from('auth_users')
            .update({ password_hash: newHash })
            .eq('id', session.user.id);
        if (error) throw new Error(error.message);
    }

    // 吊销所有旧会话并刷新当前管理员 Web 会话，使旧设备/旧 MP Token 立即失效
    await revokeAllUserSessions(session.user.id);
    invalidateUserSessionCache(session.user.id);
    await login(session.user);

    await writeAuditLog({
        adminId: session.user.id,
        action: 'CHANGE_OWN_PASSWORD',
        details: { action: 'Changed self password' },
    });

    return { success: true };
}

export async function createAdmin(prevState: any, formData: FormData) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        return { error: '只有市级总管可以创建超级管理员账号' };
    }

    const username = (formData.get('username') as string)?.trim();

    if (!username || username.length < 4) {
        return { error: '账号名称必须至少4个字符' };
    }

    try {
        if (await checkUsernameExists(username)) {
            return { error: '该账号已存在' };
        }

        const hash = await hashPasswordAsync('123456', 10);
        const newUserId = await insertAuthUser({ username, passwordHash: hash, role: 'SUPER_ADMIN' });

        await writeAuditLog({
            adminId: session.user.id,
            action: 'CREATE_ADMIN',
            targetUserId: newUserId,
            details: { username, role: 'SUPER_ADMIN' },
        });

        revalidatePath('/admin/accounts');
        return { success: true, message: `管理员账号 ${username} 创建成功，初始密码 123456` };
    } catch (e: any) {
        return { error: e.message || '创建失败' };
    }
}

export async function resetAdminPassword(userId: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('只有市级总管可以重置管理员密码');
    }

    if (userId === session.user.id) {
        throw new Error('不能通过此方式重置自己的密码，请使用修改密码功能');
    }

    await resetRoleUserPassword(userId, 'SUPER_ADMIN');
    await writeAuditLog({
        adminId: session.user.id,
        action: 'RESET_PASSWORD',
        targetUserId: userId,
        details: { action: 'Force reset to 123456', role: 'SUPER_ADMIN' },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}

export async function unbindUserWeChat(userId: string) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('只有市级总管可以解绑账号微信');
    }

    await clearUserOpenId(userId);
    await revokeAllUserSessions(userId);
    invalidateUserSessionCache(userId);
    await writeAuditLog({
        adminId: session.user.id,
        action: 'UNBIND_WECHAT',
        targetUserId: userId,
        details: { action: 'Admin force unbind WeChat openid' },
    });

    revalidatePath('/admin/accounts');
    return { success: true };
}
