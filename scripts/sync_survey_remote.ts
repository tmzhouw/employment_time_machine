import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';
import { createClient } from '@supabase/supabase-js';
import type {
  StoredResponseRecord,
  SurveyAnswers,
  SurveyOtherTexts,
} from '../lib/survey-schema';

dotenv.config({ path: '.env.local' });

const SOURCE_ORIGIN = (process.env.SURVEY_SYNC_ORIGIN || 'https://wenjuan.tmjyj.com')
  .trim()
  .replace(/\/+$/, '');
const SOURCE_PASSWORD = (process.env.SURVEY_SYNC_PASSWORD || 'tm2026').trim();
const INTERVAL_MINUTES = Math.max(
  1,
  Math.round(Number(process.env.SURVEY_SYNC_INTERVAL_MINUTES ?? 10) || 10)
);
const LOCAL_STORE_PATH = path.join(process.cwd(), 'data', 'survey_responses.json');
const SYNC_STATUS_PATH = path.join(process.cwd(), 'data', 'survey_sync_status.json');

interface RemoteItem {
  receiptCode: string;
  answers: SurveyAnswers;
  otherTexts: SurveyOtherTexts;
  durationSeconds: number;
  submittedAt: string;
}

async function fetchRemote(): Promise<RemoteItem[]> {
  const loginRes = await fetch(`${SOURCE_ORIGIN}/api/trpc/admin.login?batch=1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ '0': { json: { password: SOURCE_PASSWORD } } }),
    signal: AbortSignal.timeout(15000),
  });
  if (!loginRes.ok) throw new Error(`Remote login HTTP ${loginRes.status}`);
  const loginJson = (await loginRes.json()) as any;
  const token = loginJson?.[0]?.result?.data?.json?.token;
  if (!token) throw new Error('Remote login failed to return token');

  const inputParam = encodeURIComponent(JSON.stringify({ '0': { json: null } }));
  const dashRes = await fetch(
    `${SOURCE_ORIGIN}/api/trpc/admin.dashboard?batch=1&input=${inputParam}`,
    {
      headers: { 'x-admin-token': token },
      signal: AbortSignal.timeout(30000),
    }
  );
  if (!dashRes.ok) throw new Error(`Remote dashboard HTTP ${dashRes.status}`);
  const dashJson = (await dashRes.json()) as any;
  const responses = dashJson?.[0]?.result?.data?.json?.responses;
  if (!Array.isArray(responses)) throw new Error('Remote dashboard returned invalid responses');

  return responses
    .map((r: any) => ({
      receiptCode: String(r.receiptCode || '').trim(),
      answers: (r.answers || {}) as SurveyAnswers,
      otherTexts: (r.otherTexts || {}) as SurveyOtherTexts,
      durationSeconds: Math.max(0, Math.round(Number(r.durationSeconds) || 0)),
      submittedAt: String(r.submittedAt || new Date().toISOString()),
    }))
    .filter((r: RemoteItem) => r.receiptCode.length > 0)
    .sort(
      (a: RemoteItem, b: RemoteItem) =>
        new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()
    );
}

async function persistRecords(items: RemoteItem[]) {
  const nowIso = new Date().toISOString();

  // 1. Direct PostgreSQL
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const ddl = fs.readFileSync(
        path.join(process.cwd(), 'db', 'migrations', '08_return_survey.sql'),
        'utf8'
      );
      await pool.query(ddl);
      const { rows: beforeRows } = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM public.survey_responses'
      );
      const before = Number(beforeRows[0]?.cnt) || 0;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const r of items) {
          await client.query(
            `INSERT INTO public.survey_responses
              (receipt_code, answers, other_texts, duration_seconds, user_agent, submitted_at)
             VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, $6)
             ON CONFLICT (receipt_code) DO UPDATE SET
               answers = EXCLUDED.answers,
               other_texts = EXCLUDED.other_texts,
               duration_seconds = EXCLUDED.duration_seconds,
               submitted_at = EXCLUDED.submitted_at`,
            [
              r.receiptCode,
              JSON.stringify(r.answers),
              JSON.stringify(r.otherTexts),
              r.durationSeconds,
              'synced-from-wenjuan-tmjyj',
              r.submittedAt,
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

      const { rows: afterRows } = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM public.survey_responses'
      );
      const total = Number(afterRows[0]?.cnt) || 0;
      return { addedCount: Math.max(0, total - before), totalCount: total, storageMode: 'postgres' as const };
    } finally {
      await pool.end();
    }
  }

  // 2. Supabase Cloud (if table exists)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { error: probeErr } = await supabase
      .from('survey_responses')
      .select('id')
      .limit(1);
    if (!probeErr) {
      const { count: beforeCount } = await supabase
        .from('survey_responses')
        .select('id', { count: 'exact', head: true });
      const chunkSize = 200;
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize).map((r) => ({
          receipt_code: r.receiptCode,
          answers: r.answers,
          other_texts: r.otherTexts,
          duration_seconds: r.durationSeconds,
          user_agent: 'synced-from-wenjuan-tmjyj',
          submitted_at: r.submittedAt,
        }));
        const { error } = await supabase
          .from('survey_responses')
          .upsert(chunk, { onConflict: 'receipt_code' });
        if (error) throw new Error(`Supabase upsert error: ${error.message}`);
      }
      const { count: afterCount } = await supabase
        .from('survey_responses')
        .select('id', { count: 'exact', head: true });
      const total = afterCount ?? items.length;
      return {
        addedCount: Math.max(0, total - (beforeCount ?? 0)),
        totalCount: total,
        storageMode: 'supabase' as const,
      };
    }
  }

  // 3. Local JSON store
  let records: StoredResponseRecord[] = [];
  let nextId = 1;
  if (fs.existsSync(LOCAL_STORE_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, 'utf8'));
    records = Array.isArray(parsed) ? parsed : parsed.records ?? [];
    nextId = Math.max(
      Number(parsed?.nextId) || 1,
      records.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1
    );
  }
  const indexByCode = new Map<string, number>();
  records.forEach((r, idx) => indexByCode.set(r.receiptCode, idx));

  let addedCount = 0;
  for (const r of items) {
    const idx = indexByCode.get(r.receiptCode);
    if (idx !== undefined) {
      records[idx] = {
        ...records[idx],
        answers: r.answers,
        otherTexts: r.otherTexts,
        durationSeconds: r.durationSeconds,
        submittedAt: r.submittedAt,
      };
    } else {
      records.push({
        id: nextId++,
        receiptCode: r.receiptCode,
        answers: r.answers,
        otherTexts: r.otherTexts,
        durationSeconds: r.durationSeconds,
        submittedAt: r.submittedAt,
      });
      indexByCode.set(r.receiptCode, records.length - 1);
      addedCount++;
    }
  }

  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  const tmp = `${LOCAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ nextId, updatedAt: nowIso, records }), 'utf8');
  fs.renameSync(tmp, LOCAL_STORE_PATH);

  return { addedCount, totalCount: records.length, storageMode: 'local-json' as const };
}

async function runOnce() {
  const started = new Date();
  const items = await fetchRemote();
  const res = await persistRecords(items);
  const nextSyncAt = new Date(started.getTime() + INTERVAL_MINUTES * 60 * 1000).toISOString();

  const statusPayload = {
    enabled: true,
    sourceOrigin: SOURCE_ORIGIN,
    intervalMinutes: INTERVAL_MINUTES,
    running: false,
    lastSyncAt: started.toISOString(),
    nextSyncAt,
    lastStatus: 'ok',
    lastError: null,
    remoteTotal: items.length,
    addedCount: res.addedCount,
    totalCount: res.totalCount,
    storageMode: res.storageMode,
  };
  fs.mkdirSync(path.dirname(SYNC_STATUS_PATH), { recursive: true });
  fs.writeFileSync(SYNC_STATUS_PATH, JSON.stringify(statusPayload, null, 2), 'utf8');

  console.log(
    `[${started.toISOString()}] Synced from ${SOURCE_ORIGIN}: remote=${items.length}, added=${res.addedCount}, total=${res.totalCount} (${res.storageMode})`
  );
}

async function main() {
  const watchMode = process.argv.includes('--watch');
  await runOnce();
  if (watchMode) {
    console.log(`Watching mode enabled: syncing every ${INTERVAL_MINUTES} minutes...`);
    setInterval(() => {
      runOnce().catch((err) => console.error('[Sync Error]', err));
    }, INTERVAL_MINUTES * 60 * 1000);
  }
}

main().catch((err) => {
  console.error('Sync script failed:', err);
  process.exit(1);
});
