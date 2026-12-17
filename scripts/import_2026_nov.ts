import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import dotenv from 'dotenv';

// Load environment variables (.env.local first, fallback to .env)
dotenv.config({ path: '.env.local' });
dotenv.config();

const REPORT_MONTH = '2026-11-01';
const DEFAULT_FILES = [
    path.join(process.cwd(), 'data', '2026年企业用工招聘详情（11月）.xlsx'),
    path.join(process.cwd(), 'data', '2026年企业用工招聘详情（11月）.xls'),
];

// Town typo normalization map (e.g. "候口" -> standard "侯口")
const TOWN_NORMALIZE_MAP: Record<string, string> = {
    '候口': '侯口',
};

// 2026-11 Excel layout (same as 2026-01, 2026-03 ~ 2026-10)
const COLUMN_INDICES = {
    name: 1,               // 重点工业企业
    town: 2,               // 乡镇
    industry: 3,           // 行业
    contact_person: 4,     // 联系人
    contact_phone: 5,      // 联系电话
    employees_total: 6,    // 现有员工数
    recruited_new: 10,     // 本月新招人数
    resigned_total: 13,    // 本月流失人数
    planned_recruitment: 14, // 计划招聘人数
    shortage_total: 15,    // 现急缺员工人数 - 总数
    shortage_general: 16,  // 现急缺员工人数 - 普工
    shortage_tech: 17,     // 现急缺员工人数 - 技工
    shortage_mgmt: 18,     // 现急缺员工人数 - 管理销售
    notes: 19,             // 备注
};

interface ParsedCompany {
    name: string;
    town: string | null;
    industry: string | null;
    contact_person: string | null;
    contact_phone: string | null;
}

interface ParsedReport {
    companyName: string;
    employees_total: number;
    recruited_new: number;
    resigned_total: number;
    planned_recruitment: number;
    shortage_total: number;
    shortage_detail: {
        general: number;
        tech: number;
        management: number;
    };
    notes: string | null;
}

function normalizeTown(raw: unknown): string | null {
    const t = raw === null || raw === undefined ? '' : String(raw).trim();
    if (!t) return null;
    return TOWN_NORMALIZE_MAP[t] || t;
}

function toInt(val: unknown): number {
    if (val === null || val === undefined || val === '') return 0;
    const n = Number(String(val).replace(/[,\s]/g, ''));
    return Number.isFinite(n) ? Math.round(n) : 0;
}

function parseExcel(filePath: string): { companies: ParsedCompany[]; reports: ParsedReport[]; normalizedTownCount: number } {
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });
    const dataRows = rows.slice(3);

    const companiesMap = new Map<string, ParsedCompany>();
    const reportsMap = new Map<string, ParsedReport>();
    let normalizedTownCount = 0;

    for (const row of dataRows) {
        if (!Array.isArray(row)) continue;
        const name = row[COLUMN_INDICES.name]?.toString().trim();
        if (!name || name.includes('合计') || name.includes('总计')) continue;

        const rawTown = row[COLUMN_INDICES.town]?.toString().trim() || '';
        const town = normalizeTown(rawTown);
        if (rawTown && town && rawTown !== town) {
            normalizedTownCount++;
        }

        const company: ParsedCompany = {
            name,
            town,
            industry: row[COLUMN_INDICES.industry]?.toString().trim() || null,
            contact_person: row[COLUMN_INDICES.contact_person]?.toString().trim() || null,
            contact_phone: row[COLUMN_INDICES.contact_phone]?.toString().trim() || null,
        };
        companiesMap.set(name, company);

        const shortage_general = toInt(row[COLUMN_INDICES.shortage_general]);
        const shortage_tech = toInt(row[COLUMN_INDICES.shortage_tech]);
        const shortage_mgmt = toInt(row[COLUMN_INDICES.shortage_mgmt]);
        const shortage_total = toInt(row[COLUMN_INDICES.shortage_total]) || (shortage_general + shortage_tech + shortage_mgmt);
        const rawNotes = row[COLUMN_INDICES.notes]?.toString().trim() || '';

        reportsMap.set(name, {
            companyName: name,
            employees_total: toInt(row[COLUMN_INDICES.employees_total]),
            recruited_new: toInt(row[COLUMN_INDICES.recruited_new]),
            resigned_total: toInt(row[COLUMN_INDICES.resigned_total]),
            planned_recruitment: toInt(row[COLUMN_INDICES.planned_recruitment]),
            shortage_total,
            shortage_detail: {
                general: shortage_general,
                tech: shortage_tech,
                management: shortage_mgmt,
            },
            notes: rawNotes || null,
        });
    }

    return {
        companies: Array.from(companiesMap.values()),
        reports: Array.from(reportsMap.values()),
        normalizedTownCount,
    };
}

async function importViaPostgres(companies: ParsedCompany[], reports: ParsedReport[]) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Existing companies snapshot (to log newly added ones)
        const existingRes = await client.query('SELECT id, name FROM companies');
        const existingNames = new Set<string>(existingRes.rows.map((r) => r.name));
        const newNames = companies.filter((c) => !existingNames.has(c.name)).map((c) => c.name);

        // 1. Upsert companies
        for (const c of companies) {
            await client.query(
                `INSERT INTO companies (name, town, industry, contact_person, contact_phone)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (name) DO UPDATE SET
                    town = EXCLUDED.town,
                    industry = EXCLUDED.industry,
                    contact_person = EXCLUDED.contact_person,
                    contact_phone = EXCLUDED.contact_phone`,
                [c.name, c.town, c.industry, c.contact_person, c.contact_phone]
            );
        }

        // 2. Map company names to IDs
        const allCompRes = await client.query('SELECT id, name, contact_phone FROM companies');
        const nameToComp = new Map<string, { id: string; contact_phone: string | null }>(
            allCompRes.rows.map((r) => [r.name, { id: r.id, contact_phone: r.contact_phone }])
        );

        // 3. Ensure ENTERPRISE login accounts exist for newly added companies
        const existingUsersRes = await client.query('SELECT company_id, username FROM auth_users');
        const companyIdsWithAccount = new Set<string>(
            existingUsersRes.rows.filter((r) => r.company_id).map((r) => r.company_id)
        );
        const usedUsernames = new Set<string>(existingUsersRes.rows.map((r) => r.username));
        const defaultPasswordHash = await bcrypt.hash('123456', 10);

        let createdAccounts = 0;
        for (const c of companies) {
            const comp = nameToComp.get(c.name);
            if (!comp || companyIdsWithAccount.has(comp.id)) continue;

            const rawPhone = (c.contact_phone || '').trim();
            let username = rawPhone.length >= 3 ? rawPhone : `hr_${comp.id.slice(0, 6)}`;
            let counter = 1;
            while (usedUsernames.has(username)) {
                username = `${rawPhone || `hr_${comp.id.slice(0, 6)}`}_${counter++}`;
            }

            await client.query(
                `INSERT INTO auth_users (company_id, username, password_hash, role, is_active, must_change_password)
                 VALUES ($1, $2, $3, 'ENTERPRISE', true, true)
                 ON CONFLICT (username) DO NOTHING`,
                [comp.id, username, defaultPasswordHash]
            );
            usedUsernames.add(username);
            companyIdsWithAccount.add(comp.id);
            createdAccounts++;
        }

        // 4. Upsert monthly_reports for 2026-11-01
        for (const r of reports) {
            const comp = nameToComp.get(r.companyName);
            if (!comp) continue;
            await client.query(
                `INSERT INTO monthly_reports (
                    company_id, report_month, employees_total, recruited_new, resigned_total,
                    planned_recruitment, shortage_total, shortage_detail,
                    salary_general, salary_tech, salary_mgmt, status, reject_reason, notes
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 0, 0, 0, 'APPROVED', NULL, $9)
                 ON CONFLICT (company_id, report_month) DO UPDATE SET
                    employees_total = EXCLUDED.employees_total,
                    recruited_new = EXCLUDED.recruited_new,
                    resigned_total = EXCLUDED.resigned_total,
                    planned_recruitment = EXCLUDED.planned_recruitment,
                    shortage_total = EXCLUDED.shortage_total,
                    shortage_detail = EXCLUDED.shortage_detail,
                    salary_general = 0,
                    salary_tech = 0,
                    salary_mgmt = 0,
                    status = 'APPROVED',
                    reject_reason = NULL,
                    notes = EXCLUDED.notes`,
                [
                    comp.id,
                    REPORT_MONTH,
                    r.employees_total,
                    r.recruited_new,
                    r.resigned_total,
                    r.planned_recruitment,
                    r.shortage_total,
                    JSON.stringify(r.shortage_detail),
                    r.notes,
                ]
            );
        }

        await client.query('COMMIT');

        const verifyRes = await client.query(
            'SELECT COUNT(*)::int AS cnt, COALESCE(SUM(employees_total), 0)::int AS emp, COALESCE(SUM(shortage_total), 0)::int AS shortage FROM monthly_reports WHERE report_month = $1',
            [REPORT_MONTH]
        );
        console.log(`\n✅ [PostgreSQL] Imported ${reports.length} reports for ${REPORT_MONTH}`);
        console.log(`   - Newly added companies (${newNames.length}): ${newNames.join(', ') || 'None'}`);
        console.log(`   - Newly created enterprise accounts: ${createdAccounts}`);
        console.log(`   - DB verification (${REPORT_MONTH}):`, verifyRes.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
        await pool.end();
    }
}

async function importViaSupabase(companies: ParsedCompany[], reports: ParsedReport[]) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) {
        throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
    }

    const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

    // Existing companies snapshot
    const { data: beforeCompanies, error: beforeErr } = await supabase.from('companies').select('id, name');
    if (beforeErr) throw new Error(`Failed to fetch companies: ${beforeErr.message}`);
    const existingNames = new Set((beforeCompanies || []).map((c) => c.name));
    const newNames = companies.filter((c) => !existingNames.has(c.name)).map((c) => c.name);

    // 1. Upsert companies
    const { error: compErr } = await supabase
        .from('companies')
        .upsert(companies, { onConflict: 'name' });
    if (compErr) throw new Error(`Company upsert failed: ${compErr.message}`);

    // 2. Fetch all companies to map name -> id
    const { data: allCompanies, error: fetchErr } = await supabase.from('companies').select('id, name, contact_phone');
    if (fetchErr || !allCompanies) throw new Error(`Failed to re-fetch companies: ${fetchErr?.message}`);
    const nameToComp = new Map(allCompanies.map((c) => [c.name, c]));

    // 3. Create ENTERPRISE accounts for newly added companies without an account
    const { data: existingUsers, error: userErr } = await supabase.from('auth_users').select('company_id, username');
    if (userErr) throw new Error(`Failed to fetch auth_users: ${userErr.message}`);

    const companyIdsWithAccount = new Set((existingUsers || []).filter((u) => u.company_id).map((u) => u.company_id));
    const usedUsernames = new Set((existingUsers || []).map((u) => u.username));
    const defaultPasswordHash = await bcrypt.hash('123456', 10);

    const accountsToCreate: any[] = [];
    for (const c of companies) {
        const comp = nameToComp.get(c.name);
        if (!comp || companyIdsWithAccount.has(comp.id)) continue;

        const rawPhone = (c.contact_phone || '').trim();
        let username = rawPhone.length >= 3 ? rawPhone : `hr_${comp.id.slice(0, 6)}`;
        let counter = 1;
        while (usedUsernames.has(username)) {
            username = `${rawPhone || `hr_${comp.id.slice(0, 6)}`}_${counter++}`;
        }
        usedUsernames.add(username);
        companyIdsWithAccount.add(comp.id);

        accountsToCreate.push({
            company_id: comp.id,
            username,
            password_hash: defaultPasswordHash,
            role: 'ENTERPRISE',
            is_active: true,
            must_change_password: true,
        });
    }

    if (accountsToCreate.length > 0) {
        const { error: accErr } = await supabase.from('auth_users').insert(accountsToCreate);
        if (accErr) {
            if (/must_change_password/i.test(accErr.message || '')) {
                const fallbackAccounts = accountsToCreate.map(({ must_change_password: _omit, ...rest }) => rest);
                const { error: retryErr } = await supabase.from('auth_users').insert(fallbackAccounts);
                if (retryErr) throw new Error(`Failed to create enterprise accounts: ${retryErr.message}`);
            } else {
                throw new Error(`Failed to create enterprise accounts: ${accErr.message}`);
            }
        }
    }

    // 4. Upsert monthly_reports for 2026-11-01
    const finalReports = reports
        .map((r) => {
            const comp = nameToComp.get(r.companyName);
            if (!comp) return null;
            return {
                company_id: comp.id,
                report_month: REPORT_MONTH,
                employees_total: r.employees_total,
                recruited_new: r.recruited_new,
                resigned_total: r.resigned_total,
                planned_recruitment: r.planned_recruitment,
                shortage_total: r.shortage_total,
                shortage_detail: r.shortage_detail,
                salary_general: 0,
                salary_tech: 0,
                salary_mgmt: 0,
                status: 'APPROVED',
                reject_reason: null,
                notes: r.notes,
            };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

    const { error: repErr } = await supabase
        .from('monthly_reports')
        .upsert(finalReports, { onConflict: 'company_id, report_month' });
    if (repErr) throw new Error(`Monthly reports upsert failed: ${repErr.message}`);

    console.log(`\n✅ [Supabase] Imported ${finalReports.length} reports for ${REPORT_MONTH}`);
    console.log(`   - Newly added companies (${newNames.length}): ${newNames.join(', ') || 'None'}`);
    console.log(`   - Newly created enterprise accounts: ${accountsToCreate.length}`);
}

async function main() {
    const args = process.argv.slice(2);
    const isDryRun = args.includes('--dry-run');
    const customFile = args.find((a) => !a.startsWith('--'));
    const filePath = customFile || DEFAULT_FILES.find((f) => fs.existsSync(f));

    if (!filePath || !fs.existsSync(filePath)) {
        console.error(`❌ Excel file not found. Checked: ${customFile || DEFAULT_FILES.join(', ')}`);
        process.exit(1);
    }

    console.log(`📄 Reading: ${path.basename(filePath)} -> target month: ${REPORT_MONTH}`);
    const { companies, reports, normalizedTownCount } = parseExcel(filePath);

    const totals = reports.reduce(
        (acc, r) => ({
            employees: acc.employees + r.employees_total,
            recruited: acc.recruited + r.recruited_new,
            resigned: acc.resigned + r.resigned_total,
            planned: acc.planned + r.planned_recruitment,
            shortage: acc.shortage + r.shortage_total,
            shGen: acc.shGen + r.shortage_detail.general,
            shTech: acc.shTech + r.shortage_detail.tech,
            shMgmt: acc.shMgmt + r.shortage_detail.management,
        }),
        { employees: 0, recruited: 0, resigned: 0, planned: 0, shortage: 0, shGen: 0, shTech: 0, shMgmt: 0 }
    );

    console.log(`   - Unique companies parsed: ${companies.length}`);
    console.log(`   - Normalized town typos (候口 -> 侯口): ${normalizedTownCount}`);
    console.log(`   - Deduplicated monthly totals:`, totals);

    if (isDryRun) {
        console.log('ℹ️  Dry run complete. No database writes performed.');
        return;
    }

    if (process.env.DATABASE_URL) {
        await importViaPostgres(companies, reports);
    } else {
        await importViaSupabase(companies, reports);
    }
}

main().catch((err) => {
    console.error('❌ Import failed:', err.message || err);
    process.exit(1);
});
