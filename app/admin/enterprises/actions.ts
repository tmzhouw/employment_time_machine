'use server';

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getPgPool } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { invalidateDataCache } from '@/lib/data';
import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';

export async function getEnterprises(page: number = 1, search: string = '') {
    const session = await getSession();
    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        throw new Error('Unauthorized');
    }

    const pageSize = 15;
    const offset = (page - 1) * pageSize;
    const isTownAdmin = session.user.role === 'TOWN_ADMIN';
    const cleanSearch = search.trim();
    const pool = getPgPool();

    if (pool) {
        const conditions: string[] = ["c.name NOT ILIKE 'Security Test Corp%'"];
        const params: any[] = [];

        if (isTownAdmin) {
            if (session.user.town) {
                params.push(session.user.id, session.user.town);
                conditions.push(`(c.manager_id = $${params.length - 1} OR c.town = $${params.length})`);
            } else {
                params.push(session.user.id);
                conditions.push(`c.manager_id = $${params.length}`);
            }
        }

        if (cleanSearch) {
            params.push(`%${cleanSearch}%`);
            conditions.push(`(c.name ILIKE $${params.length} OR c.contact_phone ILIKE $${params.length})`);
        }

        const whereClause = `WHERE ${conditions.join(' AND ')}`;
        const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM companies c ${whereClause}`, params);
        const totalCount = countRes.rows[0]?.total || 0;

        if (totalCount === 0) {
            return { companies: [], managers: [], totalCount: 0 };
        }

        const listParams = [...params, pageSize, offset];
        const compRes = await pool.query(
            `SELECT c.*, m.username AS manager_username
             FROM companies c
             LEFT JOIN auth_users m ON c.manager_id = m.id
             ${whereClause}
             ORDER BY c.created_at DESC
             LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
            listParams
        );

        const companies = compRes.rows;
        const companyIds = companies.map((c: any) => c.id);

        const [usersRes, managersRes] = await Promise.all([
            companyIds.length > 0
                ? pool.query(
                      `SELECT id, company_id, username, is_active, last_login
                       FROM auth_users
                       WHERE role = 'ENTERPRISE' AND company_id = ANY($1::uuid[])`,
                      [companyIds]
                  )
                : Promise.resolve({ rows: [] }),
            pool.query(
                `SELECT id, username FROM auth_users WHERE role = 'TOWN_ADMIN' AND is_active = true ORDER BY username ASC`
            ),
        ]);

        const userMap = new Map(usersRes.rows.map((u: any) => [u.company_id, u]));
        return {
            companies: companies.map((c: any) => ({
                ...c,
                created_at: c.created_at instanceof Date ? c.created_at.toISOString() : c.created_at,
                manager_username: c.manager_username || '未分配',
                auth: userMap.get(c.id) || null,
            })),
            managers: managersRes.rows,
            totalCount,
        };
    }

    const from = offset;
    const to = from + pageSize - 1;

    let query = supabaseAdmin
        .from('companies')
        .select(
            `
            *,
            auth_users!companies_manager_id_fkey(username)
        `,
            { count: 'exact' }
        )
        .not('name', 'ilike', 'Security Test Corp%');

    if (isTownAdmin) {
        if (session.user.town) {
            query = query.or(`manager_id.eq.${session.user.id},town.eq.${session.user.town}`);
        } else {
            query = query.eq('manager_id', session.user.id);
        }
    }

    if (cleanSearch) {
        query = query.or(`name.ilike.%${cleanSearch}%,contact_phone.ilike.%${cleanSearch}%`);
    }

    const { data: companies, count, error } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

    if (error) throw new Error(error.message);

    if (!companies || companies.length === 0) {
        return { companies: [], managers: [], totalCount: count || 0 };
    }

    const companyIds = companies.map(c => c.id);

    const [usersResp, managersResp] = await Promise.all([
        supabaseAdmin
            .from('auth_users')
            .select('id, company_id, username, is_active, last_login')
            .eq('role', 'ENTERPRISE')
            .in('company_id', companyIds),

        supabaseAdmin
            .from('auth_users')
            .select('id, username')
            .eq('role', 'TOWN_ADMIN')
            .eq('is_active', true),
    ]);

    if (usersResp.error) throw new Error(usersResp.error.message);
    if (managersResp.error) throw new Error(managersResp.error.message);

    const userMap = new Map((usersResp.data || []).map(u => [u.company_id, u]));
    const managers = managersResp.data || [];

    return {
        companies: companies.map(c => ({
            ...c,
            manager_username: c.auth_users?.username || '未分配',
            auth: userMap.get(c.id) || null,
        })),
        managers,
        totalCount: count || 0,
    };
}

export async function createEnterprise(prevState: any, formData: FormData) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        return { error: '仅超级管理员可新增企业' };
    }

    const name = (formData.get('name') as string)?.trim();
    const town = (formData.get('town') as string)?.trim();
    const industry = (formData.get('industry') as string)?.trim();
    const contactPerson = (formData.get('contactPerson') as string)?.trim();
    const phone = (formData.get('contactPhone') as string)?.trim();

    if (!name || !town || !industry || !contactPerson || !phone || phone.length < 11) {
        return { error: '带 * 号字段为必填项且需有效' };
    }

    const pool = getPgPool();
    try {
        const defaultPasswordHash = await bcrypt.hash('123456', 10);
        let newCompanyId: string;

        if (pool) {
            const dup = await pool.query('SELECT id FROM auth_users WHERE username = $1 LIMIT 1', [phone]);
            if (dup.rows.length > 0) {
                return { error: '该手机号已被其他企业绑定，请更换。' };
            }

            const compRes = await pool.query(
                `INSERT INTO companies (name, town, industry, contact_person, contact_phone)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id`,
                [name, town, industry, contactPerson, phone]
            );
            newCompanyId = compRes.rows[0].id;

            await pool.query(
                `INSERT INTO auth_users (company_id, username, password_hash, role, must_change_password)
                 VALUES ($1, $2, $3, 'ENTERPRISE', true)`,
                [newCompanyId, phone, defaultPasswordHash]
            );
        } else {
            const { data: existingUser } = await supabaseAdmin
                .from('auth_users')
                .select('id')
                .eq('username', phone)
                .single();

            if (existingUser) {
                return { error: '该手机号已被其他企业绑定，请更换。' };
            }

            const { data: newCompany, error: compErr } = await supabaseAdmin
                .from('companies')
                .insert({ name, town, industry, contact_person: contactPerson, contact_phone: phone })
                .select()
                .single();

            if (compErr) {
                console.error('Create company error:', compErr);
                return { error: '创建企业失败: ' + compErr.message };
            }
            newCompanyId = newCompany.id;

            const { error: authErr } = await supabaseAdmin
                .from('auth_users')
                .insert({
                    company_id: newCompanyId,
                    username: phone,
                    password_hash: defaultPasswordHash,
                    role: 'ENTERPRISE',
                });

            if (authErr) {
                console.error('Create auth error:', authErr);
                return { error: '企业已建，但生成账号失败: ' + authErr.message };
            }
        }

        await writeAuditLog({
            adminId: session.user.id,
            action: 'CREATE_ENTERPRISE',
            targetCompanyId: newCompanyId,
            details: { name, phone },
        });

        invalidateDataCache();
        revalidatePath('/');
        revalidatePath('/analysis', 'layout');
        revalidatePath('/admin/enterprises');
        return { success: true, message: `企业建立成功！登录账号为: ${phone} (初始密码: 123456)` };
    } catch (e: any) {
        return { error: e.message || '创建失败，发生未知错误。' };
    }
}

export async function updateEnterpriseData(
    companyId: string,
    payload: {
        name: string;
        town: string;
        industry: string;
        contact_person: string;
        contact_phone: string;
        manager_id: string | null;
        is_active: boolean;
    }
) {
    const session = await getSession();
    if (!session || session.user.role !== 'SUPER_ADMIN') {
        throw new Error('未授权操作');
    }

    if (!payload.contact_phone || payload.contact_phone.length < 11) {
        throw new Error('手机号无效');
    }

    const pool = getPgPool();
    if (pool) {
        const dup = await pool.query(
            'SELECT id FROM auth_users WHERE username = $1 AND (company_id IS DISTINCT FROM $2::uuid) LIMIT 1',
            [payload.contact_phone, companyId]
        );
        if (dup.rows.length > 0) {
            throw new Error('该手机号已经被其他企业占用');
        }

        await pool.query(
            `UPDATE companies
             SET name = $1, town = $2, industry = $3, contact_person = $4, contact_phone = $5, manager_id = $6
             WHERE id = $7`,
            [
                payload.name,
                payload.town,
                payload.industry,
                payload.contact_person,
                payload.contact_phone,
                payload.manager_id || null,
                companyId,
            ]
        );

        await pool.query(
            `UPDATE auth_users
             SET username = $1, is_active = $2
             WHERE company_id = $3 AND role = 'ENTERPRISE'`,
            [payload.contact_phone, payload.is_active, companyId]
        );
    } else {
        const { data: duplicate } = await supabaseAdmin
            .from('auth_users')
            .select('id')
            .eq('username', payload.contact_phone)
            .neq('company_id', companyId)
            .single();

        if (duplicate) throw new Error('该手机号已经被其他企业占用');

        const { error: compErr } = await supabaseAdmin
            .from('companies')
            .update({
                name: payload.name,
                town: payload.town,
                industry: payload.industry,
                contact_person: payload.contact_person,
                contact_phone: payload.contact_phone,
                manager_id: payload.manager_id || null,
            })
            .eq('id', companyId);

        if (compErr) throw new Error(compErr.message);

        const { error: authErr } = await supabaseAdmin
            .from('auth_users')
            .update({
                username: payload.contact_phone,
                is_active: payload.is_active,
            })
            .eq('company_id', companyId)
            .eq('role', 'ENTERPRISE');

        if (authErr) throw new Error(authErr.message);
    }

    await writeAuditLog({
        adminId: session.user.id,
        action: 'UPDATE_ENTERPRISE',
        targetCompanyId: companyId,
        details: { action: 'Comprehensive Update', payload },
    });

    invalidateDataCache();
    revalidatePath('/');
    revalidatePath('/analysis', 'layout');
    revalidatePath('/report', 'layout');
    revalidatePath('/admin/enterprises');
    return { success: true };
}
