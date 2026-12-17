import 'server-only';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getPgPool } from './db';
import { supabaseAdmin } from './supabase-admin';
import type {
  StoredResponseRecord,
  SurveyAnswers,
  SurveyOtherTexts,
} from './survey-schema';

export type SurveyStorageMode = 'postgres' | 'supabase' | 'local-json';

const LOCAL_STORE_PATH = path.join(process.cwd(), 'data', 'survey_responses.json');
const RECEIPT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let pgTableReadyPromise: Promise<void> | null = null;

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

export function generateReceiptCode(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const yy = parts.find((p) => p.type === 'year')?.value ?? '26';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';

  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += RECEIPT_ALPHABET[bytes[i] % RECEIPT_ALPHABET.length];
  }
  return `TM${yy}${mm}${dd}-${suffix}`;
}

async function ensurePgTable(): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  if (!pgTableReadyPromise) {
    pgTableReadyPromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS public.survey_responses (
          id SERIAL PRIMARY KEY,
          receipt_code VARCHAR(32) NOT NULL UNIQUE,
          answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          other_texts JSONB NOT NULL DEFAULT '{}'::jsonb,
          duration_seconds INT NOT NULL DEFAULT 0,
          user_agent VARCHAR(255),
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_survey_responses_submitted_at
          ON public.survey_responses (submitted_at DESC, id DESC);
      `)
      .then(() => undefined)
      .catch((err) => {
        pgTableReadyPromise = null;
        throw err;
      });
  }
  return pgTableReadyPromise;
}

interface LocalJsonStore {
  nextId: number;
  updatedAt: string;
  records: StoredResponseRecord[];
}

function readLocalStore(): LocalJsonStore {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    return { nextId: 1, updatedAt: new Date().toISOString(), records: [] };
  }
  try {
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const records: StoredResponseRecord[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : [];
    const maxId = records.reduce((acc, r) => Math.max(acc, Number(r.id) || 0), 0);
    return {
      nextId: Math.max(Number(parsed?.nextId) || 1, maxId + 1),
      updatedAt: String(parsed?.updatedAt || new Date().toISOString()),
      records,
    };
  } catch (err) {
    console.error('[SurveyDB] Failed to read local store:', err);
    return { nextId: 1, updatedAt: new Date().toISOString(), records: [] };
  }
}

function writeLocalStore(store: LocalJsonStore): void {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  const tmpPath = `${LOCAL_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store), 'utf8');
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
}

function sortRecordsDesc(records: StoredResponseRecord[]): StoredResponseRecord[] {
  return records.slice().sort((a, b) => {
    const ta = new Date(a.submittedAt).getTime();
    const tb = new Date(b.submittedAt).getTime();
    if (tb !== ta) return tb - ta;
    return b.id - a.id;
  });
}

export interface InsertSurveyInput {
  answers: SurveyAnswers;
  otherTexts: SurveyOtherTexts;
  durationSeconds: number;
  userAgent?: string | null;
}

export interface InsertSurveyResult {
  id: number;
  receiptCode: string;
  submittedAt: string;
  durationSeconds: number;
  storageMode: SurveyStorageMode;
}

export async function insertSurveyResponse(input: InsertSurveyInput): Promise<InsertSurveyResult> {
  const receiptCode = generateReceiptCode();
  const durationSeconds = Math.max(0, Math.min(86400, Math.round(input.durationSeconds || 0)));
  const userAgent = input.userAgent ? input.userAgent.slice(0, 250) : null;
  const submittedAt = new Date().toISOString();

  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `INSERT INTO public.survey_responses
        (receipt_code, answers, other_texts, duration_seconds, user_agent, submitted_at)
       VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, $6)
       RETURNING id, receipt_code, duration_seconds, submitted_at`,
      [
        receiptCode,
        JSON.stringify(input.answers),
        JSON.stringify(input.otherTexts),
        durationSeconds,
        userAgent,
        submittedAt,
      ]
    );
    const row = rows[0];
    return {
      id: Number(row.id),
      receiptCode: row.receipt_code,
      submittedAt:
        row.submitted_at instanceof Date ? row.submitted_at.toISOString() : String(row.submitted_at),
      durationSeconds: Number(row.duration_seconds) || 0,
      storageMode: 'postgres',
    };
  }

  // 2. Supabase Cloud
  const { data, error } = await supabaseAdmin
    .from('survey_responses')
    .insert({
      receipt_code: receiptCode,
      answers: input.answers,
      other_texts: input.otherTexts,
      duration_seconds: durationSeconds,
      user_agent: userAgent,
      submitted_at: submittedAt,
    })
    .select('id, receipt_code, duration_seconds, submitted_at')
    .single();

  if (!error && data) {
    return {
      id: Number(data.id),
      receiptCode: data.receipt_code,
      submittedAt: String(data.submitted_at),
      durationSeconds: Number(data.duration_seconds) || 0,
      storageMode: 'supabase',
    };
  }

  if (error && !isMissingTableError(error)) {
    throw new Error(`保存答卷失败: ${error.message}`);
  }

  // 3. Local JSON fallback (when Supabase table is not created yet)
  const store = readLocalStore();
  const id = store.nextId++;
  const record: StoredResponseRecord = {
    id,
    receiptCode,
    answers: input.answers,
    otherTexts: input.otherTexts,
    durationSeconds,
    submittedAt,
  };
  store.records.push(record);
  store.updatedAt = submittedAt;
  writeLocalStore(store);

  return {
    id,
    receiptCode,
    submittedAt,
    durationSeconds,
    storageMode: 'local-json',
  };
}

export async function listAllSurveyResponses(): Promise<{
  records: StoredResponseRecord[];
  storageMode: SurveyStorageMode;
}> {
  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `SELECT id, receipt_code, answers, other_texts, duration_seconds, submitted_at
       FROM public.survey_responses
       ORDER BY submitted_at DESC, id DESC`
    );
    const records: StoredResponseRecord[] = rows.map((row: any) => ({
      id: Number(row.id),
      receiptCode: row.receipt_code,
      answers: (row.answers || {}) as SurveyAnswers,
      otherTexts: (row.other_texts || {}) as SurveyOtherTexts,
      durationSeconds: Number(row.duration_seconds) || 0,
      submittedAt:
        row.submitted_at instanceof Date ? row.submitted_at.toISOString() : String(row.submitted_at),
    }));
    return { records, storageMode: 'postgres' };
  }

  // 2. Supabase Cloud (paginated 1000 rows per chunk to bypass PostgREST default cap)
  const fetched: StoredResponseRecord[] = [];
  let from = 0;
  const pageSize = 1000;
  let fallbackToLocal = false;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from('survey_responses')
      .select('id, receipt_code, answers, other_texts, duration_seconds, submitted_at')
      .order('submitted_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      if (isMissingTableError(error)) {
        fallbackToLocal = true;
        break;
      }
      throw new Error(`读取问卷数据失败: ${error.message}`);
    }

    if (!data || data.length === 0) break;

    for (const row of data) {
      fetched.push({
        id: Number(row.id),
        receiptCode: row.receipt_code,
        answers: (row.answers || {}) as SurveyAnswers,
        otherTexts: (row.other_texts || {}) as SurveyOtherTexts,
        durationSeconds: Number(row.duration_seconds) || 0,
        submittedAt: String(row.submitted_at),
      });
    }

    if (data.length < pageSize) break;
    from += pageSize;
  }

  if (!fallbackToLocal) {
    return { records: fetched, storageMode: 'supabase' };
  }

  // 3. Local JSON fallback
  const store = readLocalStore();
  return {
    records: sortRecordsDesc(store.records),
    storageMode: 'local-json',
  };
}

export async function deleteSurveyResponseById(id: number): Promise<{
  deleted: boolean;
  receiptCode?: string;
  storageMode: SurveyStorageMode;
}> {
  if (!Number.isInteger(id) || id <= 0) {
    return { deleted: false, storageMode: 'local-json' };
  }

  // 1. PostgreSQL
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable();
    const { rows } = await pool.query(
      `DELETE FROM public.survey_responses WHERE id = $1 RETURNING receipt_code`,
      [id]
    );
    return {
      deleted: rows.length > 0,
      receiptCode: rows[0]?.receipt_code,
      storageMode: 'postgres',
    };
  }

  // 2. Supabase Cloud
  const { data, error } = await supabaseAdmin
    .from('survey_responses')
    .delete()
    .eq('id', id)
    .select('receipt_code');

  if (!error) {
    return {
      deleted: Array.isArray(data) && data.length > 0,
      receiptCode: data?.[0]?.receipt_code,
      storageMode: 'supabase',
    };
  }

  if (!isMissingTableError(error)) {
    throw new Error(`删除答卷失败: ${error.message}`);
  }

  // 3. Local JSON fallback
  const store = readLocalStore();
  const idx = store.records.findIndex((r) => Number(r.id) === id);
  if (idx === -1) {
    return { deleted: false, storageMode: 'local-json' };
  }
  const [removed] = store.records.splice(idx, 1);
  store.updatedAt = new Date().toISOString();
  writeLocalStore(store);

  return {
    deleted: true,
    receiptCode: removed.receiptCode,
    storageMode: 'local-json',
  };
}
