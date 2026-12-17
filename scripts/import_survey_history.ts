import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { Pool } from 'pg';
import { createClient } from '@supabase/supabase-js';
import {
  SURVEY_QUESTIONS,
  computeSurveyAnalytics,
  type SurveyAnswers,
  type SurveyOtherTexts,
  type StoredResponseRecord,
} from '../lib/survey-schema';

dotenv.config({ path: '.env.local' });

const LOCAL_STORE_PATH = path.join(process.cwd(), 'data', 'survey_responses.json');

interface RawSurveyRow {
  receipt_code: string;
  answers: SurveyAnswers;
  other_texts: SurveyOtherTexts;
  duration_seconds: number;
  user_agent: string | null;
  submitted_at: string;
}

function parseBeijingTimestamp(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (match) {
    const [, y, m, d, hh, mm, ss] = match;
    const pad = (v: string) => v.padStart(2, '0');
    return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mm)}:${pad(ss)}+08:00`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toISOString();
  }
  return new Date().toISOString();
}

function parseExcelRow(
  row: Record<string, unknown>,
  headerByQuestionNumber: Map<number, string>
): RawSurveyRow {
  const receipt_code = String(row['回执编号'] ?? '').trim();
  const submitted_at = parseBeijingTimestamp(row['提交时间']);
  const durationRaw = Number(row['填写耗时(秒)']);
  const duration_seconds =
    Number.isFinite(durationRaw) && durationRaw >= 0 ? Math.round(durationRaw) : 0;

  const answers: SurveyAnswers = {};
  const other_texts: SurveyOtherTexts = {};

  for (const q of SURVEY_QUESTIONS) {
    const colKey = headerByQuestionNumber.get(q.number) ?? `Q${q.number}.${q.title}`;
    const rawVal = row[colKey];
    const cell = String(rawVal ?? '').trim();
    if (!cell) continue;

    if (q.type === 'textarea') {
      answers[q.id] = cell.slice(0, 1000);
      continue;
    }

    if (q.type === 'single') {
      const m = cell.match(/^([A-Z])\./);
      if (!m) continue;
      const code = m[1];
      const opt = q.options?.find((o) => o.code === code);
      if (!opt) continue;
      answers[q.id] = code;

      if (opt.hasOtherInput) {
        const prefix = `${opt.code}.${opt.label}（`;
        if (cell.startsWith(prefix) && cell.endsWith('）')) {
          const extra = cell.slice(prefix.length, -1).trim();
          if (extra) other_texts[q.id] = extra.slice(0, 120);
        }
      }
      continue;
    }

    if (q.type === 'multiple') {
      const parts = cell.split(/；(?=[A-Z]\.)/);
      const codes: string[] = [];
      for (const rawPart of parts) {
        const part = rawPart.trim();
        const m = part.match(/^([A-Z])\./);
        if (!m) continue;
        const code = m[1];
        const opt = q.options?.find((o) => o.code === code);
        if (!opt) continue;
        if (!codes.includes(code)) codes.push(code);

        if (opt.hasOtherInput) {
          const prefix = `${opt.code}.${opt.label}（`;
          if (part.startsWith(prefix) && part.endsWith('）')) {
            const extra = part.slice(prefix.length, -1).trim();
            if (extra) other_texts[q.id] = extra.slice(0, 120);
          }
        }
      }
      if (codes.length > 0) {
        answers[q.id] = codes;
      }
    }
  }

  return {
    receipt_code,
    answers,
    other_texts,
    duration_seconds,
    user_agent: 'migrated-from-wenjuan-tmjyj',
    submitted_at,
  };
}

function loadRowsFromSource(): RawSurveyRow[] {
  const inputPath = process.argv[2];
  if (inputPath && fs.existsSync(inputPath)) {
    console.log(`Reading historical survey responses from Excel: ${inputPath}`);
    const workbook = XLSX.readFile(inputPath);
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
      defval: '',
      raw: false,
    });

    if (rawRows.length === 0) {
      throw new Error('No rows found in Excel file.');
    }

    const headers = Object.keys(rawRows[0]);
    const headerByQuestionNumber = new Map<number, string>();
    for (const h of headers) {
      const m = h.match(/^Q(\d+)\./);
      if (m) headerByQuestionNumber.set(Number(m[1]), h);
    }

    console.log(`Parsed ${rawRows.length} Excel rows, matched ${headerByQuestionNumber.size} question columns.`);

    const parsedRows = rawRows
      .map((row) => parseExcelRow(row, headerByQuestionNumber))
      .filter((r) => r.receipt_code.length > 0)
      .reverse();

    const dedupMap = new Map<string, RawSurveyRow>();
    for (const r of parsedRows) dedupMap.set(r.receipt_code, r);
    return Array.from(dedupMap.values());
  }

  if (fs.existsSync(LOCAL_STORE_PATH)) {
    console.log(`Reading historical survey responses from local store: ${LOCAL_STORE_PATH}`);
    const payload = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, 'utf8'));
    const records: StoredResponseRecord[] = Array.isArray(payload) ? payload : payload.records ?? [];
    return records
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((r) => ({
        receipt_code: r.receiptCode,
        answers: r.answers,
        other_texts: r.otherTexts,
        duration_seconds: r.durationSeconds,
        user_agent: 'migrated-from-wenjuan-tmjyj',
        submitted_at: typeof r.submittedAt === 'string' ? r.submittedAt : new Date(r.submittedAt).toISOString(),
      }));
  }

  throw new Error(`Neither Excel file (${inputPath}) nor local store (${LOCAL_STORE_PATH}) was found.`);
}

function writeLocalJsonStore(rowsToInsert: RawSurveyRow[]) {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  const records: StoredResponseRecord[] = rowsToInsert.map((r, idx) => ({
    id: idx + 1,
    receiptCode: r.receipt_code,
    answers: r.answers,
    otherTexts: r.other_texts,
    durationSeconds: r.duration_seconds,
    submittedAt: r.submitted_at,
  }));
  const payload = {
    nextId: records.length + 1,
    updatedAt: new Date().toISOString(),
    records,
  };
  const tmpPath = `${LOCAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
  console.log(`[Local JSON] Saved ${records.length} records to ${LOCAL_STORE_PATH}`);
  return records;
}

async function main() {
  const rowsToInsert = loadRowsFromSource();
  console.log(`Prepared ${rowsToInsert.length} unique records for migration.`);

  // Always update local seed/fallback store so dev & production scripts both have the dataset
  const localRecords = writeLocalJsonStore(rowsToInsert);
  const previewAnalytics = computeSurveyAnalytics(localRecords);
  console.log('Verified analytics summary:', {
    totalResponses: previewAnalytics.totalResponses,
    returnWillingCount: previewAnalytics.returnWillingCount,
    returnWillingRate: previewAnalytics.returnWillingRate,
    employmentIntentCount: previewAnalytics.employmentIntentCount,
    entrepreneurshipIntentCount: previewAnalytics.entrepreneurshipIntentCount,
    undecidedIntentCount: previewAnalytics.undecidedIntentCount,
    avgDurationSeconds: previewAnalytics.avgDurationSeconds,
    suggestionsCount: previewAnalytics.suggestions.length,
  });

  // 1. Direct PostgreSQL mode
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      const ddl = fs.readFileSync(
        path.join(process.cwd(), 'db', 'migrations', '08_return_survey.sql'),
        'utf8'
      );
      await pool.query(ddl);

      let upserted = 0;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const r of rowsToInsert) {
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
              r.receipt_code,
              JSON.stringify(r.answers),
              JSON.stringify(r.other_texts),
              r.duration_seconds,
              r.user_agent,
              r.submitted_at,
            ]
          );
          upserted++;
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM public.survey_responses');
      console.log(`[PG] Upserted ${upserted} rows. DB total count: ${countRows[0].cnt}`);
    } finally {
      await pool.end();
    }
    return;
  }

  // 2. Supabase Cloud mode
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.log('[Info] No DATABASE_URL or Supabase config found; local JSON store is ready.');
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error: checkError } = await supabase.from('survey_responses').select('id').limit(1);
  if (checkError) {
    console.warn(
      `\n⚠️  Supabase table public.survey_responses does not exist yet (${checkError.code}: ${checkError.message}).`
    );
    console.warn('   Local JSON persistence (data/survey_responses.json) is populated and active immediately.');
    console.warn('   To enable Supabase cloud table storage, execute db/migrations/08_return_survey.sql in Supabase SQL Editor, then re-run: npx tsx scripts/import_survey_history.ts\n');
    return;
  }

  const chunkSize = 200;
  let totalUpserted = 0;
  for (let i = 0; i < rowsToInsert.length; i += chunkSize) {
    const chunk = rowsToInsert.slice(i, i + chunkSize);
    const { error } = await supabase
      .from('survey_responses')
      .upsert(chunk, { onConflict: 'receipt_code' });
    if (error) {
      throw new Error(`Supabase upsert error at offset ${i}: ${error.message}`);
    }
    totalUpserted += chunk.length;
    console.log(`[Supabase] Upserted ${totalUpserted}/${rowsToInsert.length}...`);
  }

  console.log(`[Supabase] Migration complete (${totalUpserted} rows).`);
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
