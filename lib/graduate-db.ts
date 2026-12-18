import 'server-only';
import fs from 'fs';
import path from 'path';
import { getPgPool } from './db';
import { supabaseAdmin } from './supabase-admin';
import {
  deriveEmploymentStatusFromDestination,
  isDifficultyGraduate,
  parseServiceContents,
  requiresJobSuccessDate,
  serializeServiceContents,
  type CallHistoryEntry,
  type CallOutcome,
  type CallStatus,
  type GraduateFollowupMeta,
  type GraduateRecord,
} from './graduate-schema';
import {
  findGraduateSeedExcelPath,
  parseGraduateExcelBuffer,
  type ParsedGraduateImportRow,
  type ParsedTownshipCorrectionRow,
} from './graduate-excel';

export type GraduateStorageMode = 'postgres' | 'supabase' | 'local-json';

const LOCAL_STORE_PATH = path.join(process.cwd(), 'data', 'graduate_followup.json');
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 分钟自动锁单防撞车

let pgTableReadyPromise: Promise<void> | null = null;
let autoSeedPromise: Promise<void> | null = null;

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

async function ensurePgTable(): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  if (!pgTableReadyPromise) {
    pgTableReadyPromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS public.graduate_records (
          id SERIAL PRIMARY KEY,
          row_index INT NOT NULL DEFAULT 0,
          id_card VARCHAR(32) NOT NULL UNIQUE,
          name VARCHAR(64) NOT NULL,
          phone VARCHAR(32) NOT NULL DEFAULT '',
          gender VARCHAR(8) NOT NULL DEFAULT '',
          birth_year INT,
          registration_source VARCHAR(32) NOT NULL DEFAULT '',
          difficulty_type VARCHAR(64) NOT NULL DEFAULT '00-不属于困难情况',
          call_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
          call_attempts INT NOT NULL DEFAULT 0,
          last_call_outcome VARCHAR(32) NOT NULL DEFAULT '',
          locked_by VARCHAR(64),
          locked_until TIMESTAMPTZ,
          caller_name VARCHAR(64) NOT NULL DEFAULT '',
          called_at TIMESTAMPTZ,
          employment_status VARCHAR(32) NOT NULL DEFAULT '',
          employment_destination VARCHAR(64) NOT NULL DEFAULT '',
          service_content VARCHAR(160) NOT NULL DEFAULT '',
          job_intention_city VARCHAR(64) NOT NULL DEFAULT '',
          job_intention_district VARCHAR(64) NOT NULL DEFAULT '',
          employment_province VARCHAR(64) NOT NULL DEFAULT '',
          employment_city VARCHAR(64) NOT NULL DEFAULT '',
          job_success_date VARCHAR(16) NOT NULL DEFAULT '',
          job_intention VARCHAR(120) NOT NULL DEFAULT '',
          expected_salary VARCHAR(16) NOT NULL DEFAULT '',
          recommendation_count INT,
          recommendation_result VARCHAR(32) NOT NULL DEFAULT '',
          contact_info VARCHAR(80) NOT NULL DEFAULT '',
          remarks VARCHAR(120) NOT NULL DEFAULT '',
          followup_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_graduate_records_status
          ON public.graduate_records (call_status, row_index);
        CREATE INDEX IF NOT EXISTS idx_graduate_records_phone
          ON public.graduate_records (phone);
        CREATE INDEX IF NOT EXISTS idx_graduate_records_called_at
          ON public.graduate_records (called_at DESC);
        ALTER TABLE public.graduate_records
          ALTER COLUMN service_content TYPE VARCHAR(160);
      `)
      .then(() => undefined)
      .catch((err) => {
        pgTableReadyPromise = null;
        throw err;
      });
  }
  return pgTableReadyPromise;
}

interface LocalGraduateStore {
  nextId: number;
  updatedAt: string;
  records: GraduateRecord[];
}

function readLocalStore(): LocalGraduateStore {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    return { nextId: 1, updatedAt: new Date().toISOString(), records: [] };
  }
  try {
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const records: GraduateRecord[] = Array.isArray(parsed?.records) ? parsed.records : [];
    const maxId = records.reduce((acc, r) => Math.max(acc, Number(r.id) || 0), 0);
    return {
      nextId: Math.max(Number(parsed?.nextId) || 1, maxId + 1),
      updatedAt: String(parsed?.updatedAt || new Date().toISOString()),
      records,
    };
  } catch (err) {
    console.error('[GraduateDB] Failed to read local store:', err);
    return { nextId: 1, updatedAt: new Date().toISOString(), records: [] };
  }
}

function writeLocalStore(store: LocalGraduateStore): void {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  const tmpPath = `${LOCAL_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store), 'utf8');
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
}

function mapDbRowToRecord(row: any): GraduateRecord {
  const toIso = (val: any): string | null => {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return String(val);
  };
  return {
    id: Number(row.id),
    rowIndex: Number(row.row_index) || 0,
    idCard: String(row.id_card || ''),
    name: String(row.name || ''),
    phone: String(row.phone || ''),
    gender: String(row.gender || ''),
    birthYear: row.birth_year != null ? Number(row.birth_year) : null,
    registrationSource: String(row.registration_source || ''),
    difficultyType: String(row.difficulty_type || '00-不属于困难情况'),
    callStatus: (row.call_status || 'PENDING') as CallStatus,
    callAttempts: Number(row.call_attempts) || 0,
    lastCallOutcome: (row.last_call_outcome || '') as CallOutcome,
    lockedBy: row.locked_by ? String(row.locked_by) : null,
    lockedUntil: toIso(row.locked_until),
    callerName: String(row.caller_name || ''),
    calledAt: toIso(row.called_at),
    employmentStatus: String(row.employment_status || ''),
    employmentDestination: String(row.employment_destination || ''),
    serviceContent: String(row.service_content || ''),
    jobIntentionCity: String(row.job_intention_city || ''),
    jobIntentionDistrict: String(row.job_intention_district || ''),
    employmentProvince: String(row.employment_province || ''),
    employmentCity: String(row.employment_city || ''),
    jobSuccessDate: String(row.job_success_date || ''),
    jobIntention: String(row.job_intention || ''),
    expectedSalary: String(row.expected_salary || ''),
    recommendationCount: row.recommendation_count != null ? Number(row.recommendation_count) : null,
    recommendationResult: String(row.recommendation_result || ''),
    contactInfo: String(row.contact_info || ''),
    remarks: String(row.remarks || ''),
    followupMeta: (row.followup_meta || {}) as GraduateFollowupMeta,
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

/** 首次读取若档案库为空且本地已有就业局模板，则自动无感导入 2,924 名毕业生 */
async function autoSeedIfEmpty(): Promise<void> {
  if (!autoSeedPromise) {
    autoSeedPromise = (async () => {
      try {
        const currentCount = await countGraduateRecordsRaw();
        if (currentCount > 0) return;

        const seedPath = findGraduateSeedExcelPath();
        if (!seedPath || !fs.existsSync(seedPath)) return;

        const buf = fs.readFileSync(seedPath);
        const parsedRows = parseGraduateExcelBuffer(buf);
        if (parsedRows.length > 0) {
          await importGraduatesBatch(parsedRows);
          console.log(`[GraduateDB] Auto-seeded ${parsedRows.length} graduates from ${path.basename(seedPath)}`);
        }
      } catch (err) {
        console.error('[GraduateDB] Auto-seed error:', err);
        autoSeedPromise = null;
      }
    })();
  }
  return autoSeedPromise;
}

async function countGraduateRecordsRaw(): Promise<number> {
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM public.graduate_records');
    return Number(rows[0]?.cnt) || 0;
  }

  const { error: probeErr, count } = await supabaseAdmin
    .from('graduate_records')
    .select('id', { count: 'exact', head: true });
  if (!probeErr && typeof count === 'number') {
    // PostgREST head:true may return 0 even on missing table in some versions; verify via limit(1)
    const { error: checkErr } = await supabaseAdmin.from('graduate_records').select('id').limit(1);
    if (!checkErr) return count;
  }

  return readLocalStore().records.length;
}

export async function importGraduatesBatch(
  rows: ParsedGraduateImportRow[]
): Promise<{ addedCount: number; updatedCount: number; totalCount: number; storageMode: GraduateStorageMode }> {
  const nowIso = new Date().toISOString();

  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows: beforeRows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM public.graduate_records');
    const beforeCount = Number(beforeRows[0]?.cnt) || 0;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Batch insert in chunks of 200 using UNNEST or parameterized multi-values for speed
      const chunkSize = 200;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const values: any[] = [];
        const placeholders: string[] = [];

        chunk.forEach((r, idx) => {
          const base = idx * 14;
          placeholders.push(
            `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14})`
          );
          const initStatus: CallStatus =
            r.employmentDestination === '099-联系不上'
              ? 'UNREACHABLE'
              : r.employmentDestination
                ? 'COMPLETED'
                : 'PENDING';
          values.push(
            r.rowIndex,
            r.idCard,
            r.name,
            r.phone,
            r.gender,
            r.birthYear,
            r.registrationSource,
            r.difficultyType || '00-不属于困难情况',
            initStatus,
            r.employmentStatus || deriveEmploymentStatusFromDestination(r.employmentDestination),
            r.employmentDestination,
            r.serviceContent,
            r.jobSuccessDate,
            nowIso
          );
        });

        await client.query(
          `INSERT INTO public.graduate_records (
            row_index, id_card, name, phone, gender, birth_year,
            registration_source, difficulty_type, call_status,
            employment_status, employment_destination, service_content, job_success_date, updated_at
          ) VALUES ${placeholders.join(',')}
          ON CONFLICT (id_card) DO UPDATE SET
            name = EXCLUDED.name,
            phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE public.graduate_records.phone END,
            registration_source = CASE WHEN EXCLUDED.registration_source <> '' THEN EXCLUDED.registration_source ELSE public.graduate_records.registration_source END,
            difficulty_type = CASE WHEN EXCLUDED.difficulty_type <> '' THEN EXCLUDED.difficulty_type ELSE public.graduate_records.difficulty_type END,
            updated_at = EXCLUDED.updated_at`,
          values
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const { rows: afterRows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM public.graduate_records');
    const totalCount = Number(afterRows[0]?.cnt) || 0;
    const addedCount = Math.max(0, totalCount - beforeCount);
    return {
      addedCount,
      updatedCount: Math.max(0, rows.length - addedCount),
      totalCount,
      storageMode: 'postgres',
    };
  }

  // 2. Supabase Cloud
  const { error: probeErr } = await supabaseAdmin.from('graduate_records').select('id').limit(1);
  if (!probeErr) {
    const { count: beforeSb } = await supabaseAdmin
      .from('graduate_records')
      .select('id', { count: 'exact', head: true });
    const beforeCount = beforeSb ?? 0;

    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((r) => ({
        row_index: r.rowIndex,
        id_card: r.idCard,
        name: r.name,
        phone: r.phone,
        gender: r.gender,
        birth_year: r.birthYear,
        registration_source: r.registrationSource,
        difficulty_type: r.difficultyType || '00-不属于困难情况',
        updated_at: nowIso,
      }));
      const { error } = await supabaseAdmin
        .from('graduate_records')
        .upsert(chunk, { onConflict: 'id_card', ignoreDuplicates: true });
      if (error) throw new Error(`Supabase 导入毕业生名单失败: ${error.message}`);
    }

    const { count: afterSb } = await supabaseAdmin
      .from('graduate_records')
      .select('id', { count: 'exact', head: true });
    const totalCount = afterSb ?? rows.length;
    const addedCount = Math.max(0, totalCount - beforeCount);
    return {
      addedCount,
      updatedCount: Math.max(0, rows.length - addedCount),
      totalCount,
      storageMode: 'supabase',
    };
  }

  if (!isMissingTableError(probeErr)) {
    throw new Error(`检测毕业生数据表失败: ${probeErr.message}`);
  }

  // 3. Local JSON store
  const store = readLocalStore();
  const byIdCard = new Map<string, number>();
  store.records.forEach((rec, i) => byIdCard.set(rec.idCard.toUpperCase(), i));

  let addedCount = 0;
  let updatedCount = 0;

  for (const r of rows) {
    const key = r.idCard.toUpperCase();
    const existingIdx = byIdCard.get(key);
    if (existingIdx !== undefined) {
      const prev = store.records[existingIdx];
      store.records[existingIdx] = {
        ...prev,
        name: r.name || prev.name,
        phone: r.phone || prev.phone,
        registrationSource: r.registrationSource || prev.registrationSource,
        difficultyType: r.difficultyType || prev.difficultyType,
        updatedAt: nowIso,
      };
      updatedCount++;
    } else {
      const initStatus: CallStatus =
        r.employmentDestination === '099-联系不上'
          ? 'UNREACHABLE'
          : r.employmentDestination
            ? 'COMPLETED'
            : 'PENDING';
      const newRec: GraduateRecord = {
        id: store.nextId++,
        rowIndex: r.rowIndex,
        idCard: key,
        name: r.name,
        phone: r.phone,
        gender: r.gender,
        birthYear: r.birthYear,
        registrationSource: r.registrationSource,
        difficultyType: r.difficultyType || '00-不属于困难情况',
        callStatus: initStatus,
        callAttempts: 0,
        lastCallOutcome: '',
        lockedBy: null,
        lockedUntil: null,
        callerName: '',
        calledAt: null,
        employmentStatus:
          r.employmentStatus || deriveEmploymentStatusFromDestination(r.employmentDestination),
        employmentDestination: r.employmentDestination,
        serviceContent: r.serviceContent,
        jobIntentionCity: r.jobIntentionCity,
        jobIntentionDistrict: r.jobIntentionDistrict,
        employmentProvince: r.employmentProvince,
        employmentCity: r.employmentCity,
        jobSuccessDate: r.jobSuccessDate,
        jobIntention: r.jobIntention,
        expectedSalary: r.expectedSalary,
        recommendationCount: r.recommendationCount,
        recommendationResult: r.recommendationResult,
        contactInfo: r.contactInfo,
        remarks: r.remarks,
        followupMeta: {},
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.records.push(newRec);
      byIdCard.set(key, store.records.length - 1);
      addedCount++;
    }
  }

  store.updatedAt = nowIso;
  writeLocalStore(store);

  return {
    addedCount,
    updatedCount,
    totalCount: store.records.length,
    storageMode: 'local-json',
  };
}

export async function listAllGraduates(): Promise<{
  records: GraduateRecord[];
  storageMode: GraduateStorageMode;
}> {
  await autoSeedIfEmpty();

  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `SELECT * FROM public.graduate_records ORDER BY row_index ASC, id ASC`
    );
    return { records: rows.map(mapDbRowToRecord), storageMode: 'postgres' };
  }

  // 2. Supabase Cloud
  const fetched: GraduateRecord[] = [];
  let from = 0;
  const pageSize = 1000;
  let fallbackToLocal = false;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from('graduate_records')
      .select('*')
      .order('row_index', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      if (isMissingTableError(error)) {
        fallbackToLocal = true;
        break;
      }
      throw new Error(`读取毕业生档案失败: ${error.message}`);
    }

    if (!data || data.length === 0) break;
    for (const row of data) fetched.push(mapDbRowToRecord(row));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  if (!fallbackToLocal) {
    return { records: fetched, storageMode: 'supabase' };
  }

  // 3. Local JSON
  const store = readLocalStore();
  return { records: store.records, storageMode: 'local-json' };
}

export async function getGraduateByIdCard(idCard: string): Promise<GraduateRecord | null> {
  await autoSeedIfEmpty();
  const key = String(idCard || '').trim().toUpperCase();
  if (!key) return null;

  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      'SELECT * FROM public.graduate_records WHERE id_card = $1 LIMIT 1',
      [key]
    );
    return rows[0] ? mapDbRowToRecord(rows[0]) : null;
  }

  const { data, error } = await supabaseAdmin
    .from('graduate_records')
    .select('*')
    .eq('id_card', key)
    .maybeSingle();
  if (!error) return data ? mapDbRowToRecord(data) : null;
  if (!isMissingTableError(error)) throw new Error(error.message);

  const store = readLocalStore();
  return store.records.find((r) => r.idCard.toUpperCase() === key) || null;
}

export interface SearchGraduatesParams {
  q?: string;
  status?: CallStatus | 'ALL' | 'EMPLOYED' | 'UNEMPLOYED' | 'DIFFICULTY' | 'TIANMEN_UNEMPLOYED';
  limit?: number;
}

export async function searchGraduates(params: SearchGraduatesParams): Promise<GraduateRecord[]> {
  const { records } = await listAllGraduates();
  const q = String(params.q || '').trim().toLowerCase();
  const status = params.status || 'ALL';
  const limit = Math.min(200, Math.max(1, params.limit || 40));

  const matched = records.filter((r) => {
    if (status === 'PENDING' && r.callStatus !== 'PENDING') return false;
    if (status === 'RETRY' && r.callStatus !== 'RETRY') return false;
    if (status === 'COMPLETED' && r.callStatus !== 'COMPLETED') return false;
    if (status === 'UNREACHABLE' && r.callStatus !== 'UNREACHABLE') return false;
    if (status === 'EMPLOYED' && !(r.callStatus === 'COMPLETED' && r.employmentStatus === '已就业'))
      return false;
    if (status === 'UNEMPLOYED' && !(r.callStatus === 'COMPLETED' && r.employmentStatus === '未就业'))
      return false;
    if (status === 'DIFFICULTY' && !isDifficultyGraduate(r.difficultyType)) return false;
    if (
      status === 'TIANMEN_UNEMPLOYED' &&
      !(
        r.callStatus === 'COMPLETED' &&
        r.employmentStatus === '未就业' &&
        (r.jobIntentionCity.includes('天门') ||
          r.followupMeta?.willingnessScope === 'TIANMEN' ||
          r.followupMeta?.willingnessScope === 'FLEXIBLE')
      )
    ) {
      return false;
    }

    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.idCard.toLowerCase().includes(q) ||
      r.callerName.toLowerCase().includes(q) ||
      r.employmentDestination.toLowerCase().includes(q) ||
      r.employmentCity.toLowerCase().includes(q) ||
      r.jobIntentionCity.toLowerCase().includes(q) ||
      r.remarks.toLowerCase().includes(q)
    );
  });

  // Put recently called or matching exact phone suffix first when searching
  if (q) {
    matched.sort((a, b) => {
      const aExact = a.phone.endsWith(q) || a.name === q ? 0 : 1;
      const bExact = b.phone.endsWith(q) || b.name === q ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.rowIndex - b.rowIndex;
    });
  }

  return matched.slice(0, limit);
}

export interface ClaimNextOptions {
  preferDifficulty?: boolean;
  poolMode?: 'pending_first' | 'retry_only';
  excludeIdCard?: string;
}

/**
 * 从公共池领取下一位待回访毕业生并临时锁单 15 分钟，防止多名同事撞单
 */
export async function claimNextGraduate(
  callerName: string,
  options: ClaimNextOptions = {}
): Promise<GraduateRecord | null> {
  await autoSeedIfEmpty();
  const cleanCaller = String(callerName || '').trim() || '回访坐席';
  const now = new Date();
  const nowIso = now.toISOString();
  const lockUntilIso = new Date(now.getTime() + LOCK_DURATION_MS).toISOString();
  const poolMode = options.poolMode || 'pending_first';
  const excludeKey = String(options.excludeIdCard || '').trim().toUpperCase();

  // 1. PostgreSQL atomic lock via FOR UPDATE SKIP LOCKED
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Release caller's previous expired or active lock on excluded item if switching
      if (excludeKey) {
        await client.query(
          `UPDATE public.graduate_records SET locked_by = NULL, locked_until = NULL
           WHERE id_card = $1 AND locked_by = $2`,
          [excludeKey, cleanCaller]
        );
      }

      const statusFilter =
        poolMode === 'retry_only'
          ? `call_status = 'RETRY'`
          : `call_status IN ('PENDING', 'RETRY')`;

      const orderClauses: string[] = [];
      if (options.preferDifficulty) {
        orderClauses.push(`CASE WHEN difficulty_type NOT LIKE '00-%' THEN 0 ELSE 1 END ASC`);
      }
      if (poolMode === 'pending_first') {
        orderClauses.push(`CASE WHEN call_status = 'PENDING' THEN 0 ELSE 1 END ASC`);
      }
      orderClauses.push(`call_attempts ASC`, `row_index ASC`, `id ASC`);

      const { rows } = await client.query(
        `SELECT * FROM public.graduate_records
         WHERE ${statusFilter}
           AND id_card <> $1
           AND (locked_until IS NULL OR locked_until < $2 OR locked_by = $3)
         ORDER BY ${orderClauses.join(', ')}
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
        [excludeKey || '__NONE__', nowIso, cleanCaller]
      );

      if (!rows[0]) {
        await client.query('COMMIT');
        return null;
      }

      const targetId = rows[0].id;
      const { rows: updated } = await client.query(
        `UPDATE public.graduate_records
         SET locked_by = $1, locked_until = $2, updated_at = $3
         WHERE id = $4
         RETURNING *`,
        [cleanCaller, lockUntilIso, nowIso, targetId]
      );
      await client.query('COMMIT');
      return mapDbRowToRecord(updated[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // 2. Supabase / Local JSON fallback
  const { records, storageMode } = await listAllGraduates();

  const candidates = records.filter((r) => {
    if (excludeKey && r.idCard.toUpperCase() === excludeKey) return false;
    if (poolMode === 'retry_only') {
      if (r.callStatus !== 'RETRY') return false;
    } else {
      if (r.callStatus !== 'PENDING' && r.callStatus !== 'RETRY') return false;
    }
    const lockedByOther =
      r.lockedBy &&
      r.lockedBy !== cleanCaller &&
      r.lockedUntil &&
      new Date(r.lockedUntil).getTime() > now.getTime();
    return !lockedByOther;
  });

  candidates.sort((a, b) => {
    if (options.preferDifficulty) {
      const ad = isDifficultyGraduate(a.difficultyType) ? 0 : 1;
      const bd = isDifficultyGraduate(b.difficultyType) ? 0 : 1;
      if (ad !== bd) return ad - bd;
    }
    if (poolMode === 'pending_first') {
      const as = a.callStatus === 'PENDING' ? 0 : 1;
      const bs = b.callStatus === 'PENDING' ? 0 : 1;
      if (as !== bs) return as - bs;
    }
    if (a.callAttempts !== b.callAttempts) return a.callAttempts - b.callAttempts;
    return a.rowIndex - b.rowIndex;
  });

  const picked = candidates[0];
  if (!picked) return null;

  if (storageMode === 'supabase') {
    const { data, error } = await supabaseAdmin
      .from('graduate_records')
      .update({ locked_by: cleanCaller, locked_until: lockUntilIso, updated_at: nowIso })
      .eq('id', picked.id)
      .select('*')
      .single();
    if (error) throw new Error(`领单锁单失败: ${error.message}`);
    return mapDbRowToRecord(data);
  }

  // Local JSON lock
  const store = readLocalStore();
  const idx = store.records.findIndex((r) => r.idCard === picked.idCard);
  if (idx === -1) return null;
  if (excludeKey) {
    const prevIdx = store.records.findIndex(
      (r) => r.idCard.toUpperCase() === excludeKey && r.lockedBy === cleanCaller
    );
    if (prevIdx !== -1) {
      store.records[prevIdx].lockedBy = null;
      store.records[prevIdx].lockedUntil = null;
    }
  }
  store.records[idx] = {
    ...store.records[idx],
    lockedBy: cleanCaller,
    lockedUntil: lockUntilIso,
    updatedAt: nowIso,
  };
  store.updatedAt = nowIso;
  writeLocalStore(store);
  return store.records[idx];
}

export async function lockSpecificGraduate(
  idCard: string,
  callerName: string
): Promise<GraduateRecord | null> {
  await autoSeedIfEmpty();
  const key = String(idCard || '').trim().toUpperCase();
  const cleanCaller = String(callerName || '').trim() || '回访坐席';
  const now = new Date();
  const nowIso = now.toISOString();
  const lockUntilIso = new Date(now.getTime() + LOCK_DURATION_MS).toISOString();

  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `UPDATE public.graduate_records
       SET locked_by = $1, locked_until = $2, updated_at = $3
       WHERE id_card = $4
       RETURNING *`,
      [cleanCaller, lockUntilIso, nowIso, key]
    );
    return rows[0] ? mapDbRowToRecord(rows[0]) : null;
  }

  const { data, error } = await supabaseAdmin
    .from('graduate_records')
    .update({ locked_by: cleanCaller, locked_until: lockUntilIso, updated_at: nowIso })
    .eq('id_card', key)
    .select('*')
    .maybeSingle();
  if (!error) return data ? mapDbRowToRecord(data) : null;
  if (!isMissingTableError(error)) throw new Error(error.message);

  const store = readLocalStore();
  const idx = store.records.findIndex((r) => r.idCard.toUpperCase() === key);
  if (idx === -1) return null;
  store.records[idx] = {
    ...store.records[idx],
    lockedBy: cleanCaller,
    lockedUntil: lockUntilIso,
    updatedAt: nowIso,
  };
  store.updatedAt = nowIso;
  writeLocalStore(store);
  return store.records[idx];
}

export interface SubmitFollowupInput {
  idCard: string;
  callerName: string;
  callOutcome: CallOutcome;
  callStatus: CallStatus;
  employmentDestination?: string;
  serviceContent?: string;
  jobIntentionCity?: string;
  jobIntentionDistrict?: string;
  employmentProvince?: string;
  employmentCity?: string;
  jobSuccessDate?: string;
  jobIntention?: string;
  expectedSalary?: string;
  recommendationCount?: number | null;
  recommendationResult?: string;
  contactInfo?: string;
  remarks?: string;
  followupMeta?: GraduateFollowupMeta;
}

export async function submitGraduateFollowup(
  input: SubmitFollowupInput
): Promise<GraduateRecord> {
  await autoSeedIfEmpty();
  const key = String(input.idCard || '').trim().toUpperCase();
  const existing = await getGraduateByIdCard(key);
  if (!existing) {
    throw new Error('未在毕业生档案库中找到该同学记录');
  }

  const nowIso = new Date().toISOString();
  const callerName = String(input.callerName || '').trim() || existing.callerName || '回访坐席';
  const callStatus: CallStatus = input.callStatus;
  const callOutcome: CallOutcome = input.callOutcome;

  let employmentDestination = String(input.employmentDestination || '').trim();
  let employmentStatus = '';
  let jobSuccessDate = '';
  let employmentProvince = String(input.employmentProvince || '').trim();
  let employmentCity = String(input.employmentCity || '').trim();
  let jobIntentionCity = String(input.jobIntentionCity || '').trim();
  let jobIntentionDistrict = String(input.jobIntentionDistrict || '').trim();
  const parsedServices = parseServiceContents(
    input.serviceContent,
    input.followupMeta?.serviceContents
  );
  let serviceContent = serializeServiceContents(parsedServices);

  if (callStatus === 'UNREACHABLE') {
    employmentDestination = '099-联系不上';
    employmentStatus = '';
    jobSuccessDate = '';
    employmentProvince = '';
    employmentCity = '';
    jobIntentionCity = '';
    jobIntentionDistrict = '';
  } else if (callStatus === 'RETRY') {
    // 保留已有填报信息（如是二次回拨未接），只累计拨打次数和轨迹
    employmentDestination = existing.employmentDestination;
    employmentStatus = existing.employmentStatus;
    serviceContent = existing.serviceContent;
    jobSuccessDate = existing.jobSuccessDate;
    employmentProvince = existing.employmentProvince;
    employmentCity = existing.employmentCity;
    jobIntentionCity = existing.jobIntentionCity;
    jobIntentionDistrict = existing.jobIntentionDistrict;
  } else if (callStatus === 'COMPLETED') {
    employmentStatus = deriveEmploymentStatusFromDestination(employmentDestination);
    if (requiresJobSuccessDate(employmentDestination)) {
      jobSuccessDate = String(input.jobSuccessDate || '').trim().slice(0, 10);
    } else {
      jobSuccessDate = '';
    }
    if (employmentStatus === '已就业') {
      jobIntentionCity = '';
      jobIntentionDistrict = '';
    } else if (employmentStatus === '未就业') {
      employmentProvince = '';
      employmentCity = '';
    }
  }

  const prevHistory = Array.isArray(existing.followupMeta?.callHistory)
    ? existing.followupMeta.callHistory
    : [];

  const summaryParts: string[] = [];
  if (callStatus === 'COMPLETED') {
    summaryParts.push(employmentStatus || '已完成');
    if (employmentDestination) summaryParts.push(employmentDestination);
    if (employmentCity) summaryParts.push(`就业地:${employmentProvince}${employmentCity}`);
    if (jobIntentionCity) summaryParts.push(`意向地:${jobIntentionCity}`);
    if (serviceContent) summaryParts.push(`服务:${serviceContent}`);
  } else if (callStatus === 'RETRY') {
    summaryParts.push('未接通，转入待二次回拨');
  } else if (callStatus === 'UNREACHABLE') {
    summaryParts.push('确认联系不上（099）');
  }
  if (input.remarks) summaryParts.push(`备注:${input.remarks.slice(0, 30)}`);

  const historyEntry: CallHistoryEntry = {
    at: nowIso,
    callerName,
    outcome: callOutcome,
    statusAfter: callStatus,
    summary: summaryParts.join(' · '),
  };

  const mergedMeta: GraduateFollowupMeta = {
    ...(existing.followupMeta || {}),
    ...(input.followupMeta || {}),
    ...(callStatus === 'COMPLETED' ? { serviceContents: parsedServices } : {}),
    callHistory: [historyEntry, ...prevHistory].slice(0, 20),
  };

  const jobIntention =
    callStatus === 'RETRY' ? existing.jobIntention : String(input.jobIntention || '').trim().slice(0, 60);
  const expectedSalary =
    callStatus === 'RETRY'
      ? existing.expectedSalary
      : String(input.expectedSalary || '').replace(/[^\d]/g, '').slice(0, 6);
  const recommendationCount =
    callStatus === 'RETRY'
      ? existing.recommendationCount
      : input.recommendationCount != null && Number.isFinite(Number(input.recommendationCount))
        ? Math.max(0, Math.min(99, Math.round(Number(input.recommendationCount))))
        : null;
  const recommendationResult =
    callStatus === 'RETRY' ? existing.recommendationResult : String(input.recommendationResult || '').trim();
  const contactInfo =
    callStatus === 'RETRY'
      ? existing.contactInfo
      : String(input.contactInfo || '').trim().slice(0, 40);
  const remarks = String(input.remarks ?? existing.remarks ?? '').trim().slice(0, 50);

  const nextAttempts = (existing.callAttempts || 0) + 1;

  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `UPDATE public.graduate_records SET
        call_status = $1,
        call_attempts = $2,
        last_call_outcome = $3,
        locked_by = NULL,
        locked_until = NULL,
        caller_name = $4,
        called_at = $5,
        employment_status = $6,
        employment_destination = $7,
        service_content = $8,
        job_intention_city = $9,
        job_intention_district = $10,
        employment_province = $11,
        employment_city = $12,
        job_success_date = $13,
        job_intention = $14,
        expected_salary = $15,
        recommendation_count = $16,
        recommendation_result = $17,
        contact_info = $18,
        remarks = $19,
        followup_meta = $20::jsonb,
        updated_at = $5
       WHERE id_card = $21
       RETURNING *`,
      [
        callStatus,
        nextAttempts,
        callOutcome,
        callerName,
        nowIso,
        employmentStatus,
        employmentDestination,
        serviceContent,
        jobIntentionCity,
        jobIntentionDistrict,
        employmentProvince,
        employmentCity,
        jobSuccessDate,
        jobIntention,
        expectedSalary,
        recommendationCount,
        recommendationResult,
        contactInfo,
        remarks,
        JSON.stringify(mergedMeta),
        key,
      ]
    );
    return mapDbRowToRecord(rows[0]);
  }

  // 2. Supabase Cloud
  const { data, error } = await supabaseAdmin
    .from('graduate_records')
    .update({
      call_status: callStatus,
      call_attempts: nextAttempts,
      last_call_outcome: callOutcome,
      locked_by: null,
      locked_until: null,
      caller_name: callerName,
      called_at: nowIso,
      employment_status: employmentStatus,
      employment_destination: employmentDestination,
      service_content: serviceContent,
      job_intention_city: jobIntentionCity,
      job_intention_district: jobIntentionDistrict,
      employment_province: employmentProvince,
      employment_city: employmentCity,
      job_success_date: jobSuccessDate,
      job_intention: jobIntention,
      expected_salary: expectedSalary,
      recommendation_count: recommendationCount,
      recommendation_result: recommendationResult,
      contact_info: contactInfo,
      remarks,
      followup_meta: mergedMeta,
      updated_at: nowIso,
    })
    .eq('id_card', key)
    .select('*')
    .single();

  if (!error && data) {
    return mapDbRowToRecord(data);
  }
  if (error && !isMissingTableError(error)) {
    throw new Error(`保存回访记录失败: ${error.message}`);
  }

  // 3. Local JSON fallback
  const store = readLocalStore();
  const idx = store.records.findIndex((r) => r.idCard.toUpperCase() === key);
  if (idx === -1) throw new Error('本地档案库未找到该同学');

  const updated: GraduateRecord = {
    ...store.records[idx],
    callStatus,
    callAttempts: nextAttempts,
    lastCallOutcome: callOutcome,
    lockedBy: null,
    lockedUntil: null,
    callerName,
    calledAt: nowIso,
    employmentStatus,
    employmentDestination,
    serviceContent,
    jobIntentionCity,
    jobIntentionDistrict,
    employmentProvince,
    employmentCity,
    jobSuccessDate,
    jobIntention,
    expectedSalary,
    recommendationCount,
    recommendationResult,
    contactInfo,
    remarks,
    followupMeta: mergedMeta,
    updatedAt: nowIso,
  };
  store.records[idx] = updated;
  store.updatedAt = nowIso;
  writeLocalStore(store);
  return updated;
}

export async function resetGraduateRecord(idCard: string): Promise<GraduateRecord | null> {
  await autoSeedIfEmpty();
  const key = String(idCard || '').trim().toUpperCase();
  const nowIso = new Date().toISOString();

  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `UPDATE public.graduate_records SET
        call_status = 'PENDING',
        call_attempts = 0,
        last_call_outcome = '',
        locked_by = NULL,
        locked_until = NULL,
        caller_name = '',
        called_at = NULL,
        employment_status = '',
        employment_destination = '',
        service_content = '',
        job_intention_city = '',
        job_intention_district = '',
        employment_province = '',
        employment_city = '',
        job_success_date = '',
        job_intention = '',
        expected_salary = '',
        recommendation_count = NULL,
        recommendation_result = '',
        contact_info = '',
        remarks = '',
        followup_meta = '{}'::jsonb,
        updated_at = $1
       WHERE id_card = $2
       RETURNING *`,
      [nowIso, key]
    );
    return rows[0] ? mapDbRowToRecord(rows[0]) : null;
  }

  const { data, error } = await supabaseAdmin
    .from('graduate_records')
    .update({
      call_status: 'PENDING',
      call_attempts: 0,
      last_call_outcome: '',
      locked_by: null,
      locked_until: null,
      caller_name: '',
      called_at: null,
      employment_status: '',
      employment_destination: '',
      service_content: '',
      job_intention_city: '',
      job_intention_district: '',
      employment_province: '',
      employment_city: '',
      job_success_date: '',
      job_intention: '',
      expected_salary: '',
      recommendation_count: null,
      recommendation_result: '',
      contact_info: '',
      remarks: '',
      followup_meta: {},
      updated_at: nowIso,
    })
    .eq('id_card', key)
    .select('*')
    .maybeSingle();
  if (!error) return data ? mapDbRowToRecord(data) : null;
  if (!isMissingTableError(error)) throw new Error(error.message);

  const store = readLocalStore();
  const idx = store.records.findIndex((r) => r.idCard.toUpperCase() === key);
  if (idx === -1) return null;
  store.records[idx] = {
    ...store.records[idx],
    callStatus: 'PENDING',
    callAttempts: 0,
    lastCallOutcome: '',
    lockedBy: null,
    lockedUntil: null,
    callerName: '',
    calledAt: null,
    employmentStatus: '',
    employmentDestination: '',
    serviceContent: '',
    jobIntentionCity: '',
    jobIntentionDistrict: '',
    employmentProvince: '',
    employmentCity: '',
    jobSuccessDate: '',
    jobIntention: '',
    expectedSalary: '',
    recommendationCount: null,
    recommendationResult: '',
    contactInfo: '',
    remarks: '',
    followupMeta: {},
    updatedAt: nowIso,
  };
  store.updatedAt = nowIso;
  writeLocalStore(store);
  return store.records[idx];
}

/**
 * 批量应用「乡镇核查回传的新号码校正表」：
 * - 按 18 位身份证号更新手机号，保留原号码到轨迹
 * - 若新号码有效，自动将 UNREACHABLE / RETRY 重置为 PENDING 放回待拨池，并打上「号码已由乡镇校正」标记
 */
export async function applyTownshipPhoneCorrections(
  corrections: ParsedTownshipCorrectionRow[]
): Promise<{
  matchedCount: number;
  phoneUpdatedCount: number;
  requeuedCount: number;
  notFoundCount: number;
}> {
  await autoSeedIfEmpty();
  const nowIso = new Date().toISOString();
  let matchedCount = 0;
  let phoneUpdatedCount = 0;
  let requeuedCount = 0;
  let notFoundCount = 0;

  const { records, storageMode } = await listAllGraduates();
  const recordById = new Map<string, GraduateRecord>();
  for (const r of records) recordById.set(r.idCard.toUpperCase(), r);

  const updatesToApply: Array<{
    idCard: string;
    phone: string;
    callStatus: CallStatus;
    employmentDestination: string;
    remarks: string;
    meta: GraduateFollowupMeta;
  }> = [];

  for (const item of corrections) {
    const key = item.idCard.trim().toUpperCase();
    const existing = recordById.get(key);
    if (!existing) {
      notFoundCount++;
      continue;
    }
    matchedCount++;

    const cleanNewPhone = item.newPhone.replace(/[^\d+]/g, '').slice(0, 24);
    const phoneChanged = Boolean(cleanNewPhone && cleanNewPhone !== existing.phone);
    const shouldRequeue =
      phoneChanged && (existing.callStatus === 'UNREACHABLE' || existing.callStatus === 'RETRY');

    if (phoneChanged) phoneUpdatedCount++;
    if (shouldRequeue) requeuedCount++;

    const prevHistory = Array.isArray(existing.followupMeta?.callHistory)
      ? existing.followupMeta.callHistory
      : [];

    const summaryParts: string[] = [];
    if (phoneChanged) {
      summaryParts.push(`号码校正：${existing.phone || '空'} → ${cleanNewPhone}`);
    }
    if (item.townshipName) summaryParts.push(`核查乡镇：${item.townshipName}`);
    if (item.townshipNote) summaryParts.push(`说明：${item.townshipNote}`);

    const historyEntry: CallHistoryEntry = {
      at: nowIso,
      callerName: '乡镇核查回传',
      outcome: existing.lastCallOutcome,
      statusAfter: shouldRequeue ? 'PENDING' : existing.callStatus,
      summary: summaryParts.join(' · ') || '乡镇核查信息更新',
    };

    const nextMeta: GraduateFollowupMeta = {
      ...(existing.followupMeta || {}),
      phoneUpdatedFromTownship: phoneChanged || Boolean(existing.followupMeta?.phoneUpdatedFromTownship),
      previousPhone: phoneChanged ? existing.phone : existing.followupMeta?.previousPhone,
      townshipName: item.townshipName || existing.followupMeta?.townshipName,
      townshipNote: item.townshipNote || existing.followupMeta?.townshipNote,
      callHistory: [historyEntry, ...prevHistory].slice(0, 20),
    };

    const nextRemarks = item.townshipNote
      ? [item.townshipName ? `[${item.townshipName}]` : '', item.townshipNote]
          .filter(Boolean)
          .join('')
          .slice(0, 50)
      : existing.remarks;

    updatesToApply.push({
      idCard: key,
      phone: phoneChanged ? cleanNewPhone : existing.phone,
      callStatus: shouldRequeue ? 'PENDING' : existing.callStatus,
      employmentDestination:
        shouldRequeue && existing.employmentDestination === '099-联系不上'
          ? ''
          : existing.employmentDestination,
      remarks: nextRemarks,
      meta: nextMeta,
    });
  }

  if (updatesToApply.length === 0) {
    return { matchedCount, phoneUpdatedCount, requeuedCount, notFoundCount };
  }

  if (storageMode === 'postgres') {
    const pool = getPgPool()!;
    await ensurePgTable();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const u of updatesToApply) {
        await client.query(
          `UPDATE public.graduate_records
           SET phone = $1,
               call_status = $2,
               employment_destination = $3,
               locked_by = NULL,
               locked_until = NULL,
               remarks = $4,
               followup_meta = $5::jsonb,
               updated_at = $6
           WHERE id_card = $7`,
          [
            u.phone,
            u.callStatus,
            u.employmentDestination,
            u.remarks,
            JSON.stringify(u.meta),
            nowIso,
            u.idCard,
          ]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { matchedCount, phoneUpdatedCount, requeuedCount, notFoundCount };
  }

  if (storageMode === 'supabase') {
    for (const u of updatesToApply) {
      const { error } = await supabaseAdmin
        .from('graduate_records')
        .update({
          phone: u.phone,
          call_status: u.callStatus,
          employment_destination: u.employmentDestination,
          locked_by: null,
          locked_until: null,
          remarks: u.remarks,
          followup_meta: u.meta,
          updated_at: nowIso,
        })
        .eq('id_card', u.idCard);
      if (error) throw new Error(`回导乡镇校正号码失败: ${error.message}`);
    }
    return { matchedCount, phoneUpdatedCount, requeuedCount, notFoundCount };
  }

  // Local JSON
  const store = readLocalStore();
  const byId = new Map<string, number>();
  store.records.forEach((r, idx) => byId.set(r.idCard.toUpperCase(), idx));
  for (const u of updatesToApply) {
    const idx = byId.get(u.idCard);
    if (idx === undefined) continue;
    store.records[idx] = {
      ...store.records[idx],
      phone: u.phone,
      callStatus: u.callStatus,
      employmentDestination: u.employmentDestination,
      lockedBy: null,
      lockedUntil: null,
      remarks: u.remarks,
      followupMeta: u.meta,
      updatedAt: nowIso,
    };
  }
  store.updatedAt = nowIso;
  writeLocalStore(store);

  return { matchedCount, phoneUpdatedCount, requeuedCount, notFoundCount };
}
