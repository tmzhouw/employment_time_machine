import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error('❌ 缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

function sqlLiteral(val: any): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    if (typeof val === 'object') {
        const json = JSON.stringify(val).replace(/'/g, "''");
        return `'${json}'::jsonb`;
    }
    const escaped = String(val).replace(/'/g, "''");
    return `'${escaped}'`;
}

async function fetchAllPaginated(table: string, orderCol = 'id') {
    const rows: any[] = [];
    let from = 0;
    const step = 1000;
    while (true) {
        const { data, error } = await supabase
            .from(table)
            .select('*')
            .order(orderCol, { ascending: true })
            .range(from, from + step - 1);
        if (error) throw new Error(`读取 ${table} 失败: ${error.message}`);
        if (!data || data.length === 0) break;
        rows.push(...data);
        if (data.length < step) break;
        from += step;
    }
    return rows;
}

async function cleanTestData() {
    const { data: testCorps, error } = await supabase
        .from('companies')
        .select('id, name')
        .ilike('name', 'Security Test Corp%');

    if (error) throw new Error(`查询测试企业失败: ${error.message}`);

    if (testCorps && testCorps.length > 0) {
        const ids = testCorps.map((c) => c.id);
        console.log(`🧹 发现 ${testCorps.length} 条测试企业脏数据，正在清理:`, testCorps.map((c) => c.name));

        await supabase.from('admin_audit_logs').delete().in('target_company_id', ids);
        await supabase.from('monthly_reports').delete().in('company_id', ids);
        await supabase.from('auth_users').delete().in('company_id', ids);
        const { error: delErr } = await supabase.from('companies').delete().in('id', ids);
        if (delErr) throw new Error(`删除测试企业失败: ${delErr.message}`);
        console.log('✅ 已清理全部 Security Test Corp 测试数据');
    } else {
        console.log('✅ Supabase 中已无 Security Test Corp 测试脏数据');
    }
}

async function main() {
    await cleanTestData();

    const [rawCompanies, rawUsers, rawReports] = await Promise.all([
        fetchAllPaginated('companies', 'name'),
        fetchAllPaginated('auth_users', 'username'),
        fetchAllPaginated('monthly_reports', 'report_month'),
    ]);

    // 二次防御过滤测试账号与测试企业
    const companies = rawCompanies.filter((c) => !/^security test corp/i.test(c.name || ''));
    const validCompanyIds = new Set(companies.map((c) => c.id));
    const users = rawUsers.filter(
        (u) =>
            !(u.username || '').startsWith('_verify_') &&
            (!u.company_id || validCompanyIds.has(u.company_id))
    );
    const reports = rawReports.filter((r) => validCompanyIds.has(r.company_id));

    const lines: string[] = [
        '-- 天门市企业用工时序监测平台 - 全量干净种子数据',
        `-- 由 scripts/sync-seed-sql.ts 自动生成于 ${new Date().toISOString()}`,
        `-- 记录统计: companies=${companies.length}, auth_users=${users.length}, monthly_reports=${reports.length}`,
        '',
        'BEGIN;',
        '',
        '-- 1. 企业基础信息（暂置 manager_id 为 NULL，待 auth_users 导入后回填，避免循环外键冲突）',
    ];

    for (const c of companies) {
        lines.push(
            `INSERT INTO companies (id, name, town, industry, contact_person, contact_phone, access_code, manager_id, created_at) VALUES (${sqlLiteral(c.id)}, ${sqlLiteral(c.name)}, ${sqlLiteral(c.town)}, ${sqlLiteral(c.industry)}, ${sqlLiteral(c.contact_person)}, ${sqlLiteral(c.contact_phone)}, ${sqlLiteral(c.access_code)}, NULL, ${sqlLiteral(c.created_at)}) ON CONFLICT (id) DO NOTHING;`
        );
    }

    lines.push('', '-- 2. 认证账号数据（保留 bcrypt 密码哈希与角色）');
    for (const u of users) {
        const mustChange = u.must_change_password ?? (u.role === 'ENTERPRISE');
        lines.push(
            `INSERT INTO auth_users (id, company_id, username, password_hash, role, town, is_active, must_change_password, created_at, last_login) VALUES (${sqlLiteral(u.id)}, ${sqlLiteral(u.company_id)}, ${sqlLiteral(u.username)}, ${sqlLiteral(u.password_hash)}, ${sqlLiteral(u.role)}, ${sqlLiteral(u.town ?? null)}, ${sqlLiteral(u.is_active ?? true)}, ${sqlLiteral(mustChange)}, ${sqlLiteral(u.created_at)}, ${sqlLiteral(u.last_login)}) ON CONFLICT (username) DO NOTHING;`
        );
    }

    const managerAssignments = companies.filter((c) => c.manager_id);
    if (managerAssignments.length > 0) {
        lines.push('', '-- 3. 回填企业专管员外键');
        for (const c of managerAssignments) {
            lines.push(`UPDATE companies SET manager_id = ${sqlLiteral(c.manager_id)} WHERE id = ${sqlLiteral(c.id)};`);
        }
    }

    lines.push('', '-- 4. 月度用工报表（排除 GENERATED ALWAYS 列 net_growth）');
    for (const r of reports) {
        lines.push(
            `INSERT INTO monthly_reports (id, company_id, report_month, employees_total, recruited_new, resigned_total, shortage_total, shortage_detail, salary_general, salary_tech, salary_mgmt, planned_recruitment, status, reject_reason, notes, created_at, updated_at) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.company_id)}, ${sqlLiteral(r.report_month)}, ${sqlLiteral(r.employees_total ?? 0)}, ${sqlLiteral(r.recruited_new ?? 0)}, ${sqlLiteral(r.resigned_total ?? 0)}, ${sqlLiteral(r.shortage_total ?? 0)}, ${sqlLiteral(r.shortage_detail ?? {})}, ${sqlLiteral(r.salary_general ?? 0)}, ${sqlLiteral(r.salary_tech ?? 0)}, ${sqlLiteral(r.salary_mgmt ?? 0)}, ${sqlLiteral(r.planned_recruitment ?? 0)}, ${sqlLiteral(r.status ?? 'APPROVED')}, ${sqlLiteral(r.reject_reason ?? null)}, ${sqlLiteral(r.notes ?? null)}, ${sqlLiteral(r.created_at)}, ${sqlLiteral(r.updated_at)}) ON CONFLICT (company_id, report_month) DO NOTHING;`
        );
    }

    lines.push('', 'COMMIT;', '');

    const targetPath = path.join(process.cwd(), 'db', 'seed_data.sql');
    fs.writeFileSync(targetPath, lines.join('\n'), 'utf8');
    console.log(`✅ 已更新 ${targetPath}`);
    console.log(`   - 企业: ${companies.length} 家`);
    console.log(`   - 账号: ${users.length} 个`);
    console.log(`   - 月报: ${reports.length} 条`);
}

main().catch((err) => {
    console.error('❌ 同步失败:', err);
    process.exit(1);
});
