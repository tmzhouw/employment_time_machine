import 'server-only';
import { getPgPool } from './db';
import { supabaseAdmin } from './supabase-admin';

export interface ConclusionItem {
    title: string;
    content: string;
}

export interface StoredReportConclusion {
    periodKey: string;
    year: string;
    period: string;
    conclusions: ConclusionItem[];
    suggestions: ConclusionItem[];
    isManuallyEdited: boolean;
    updatedByName: string | null;
    updatedAt: string | null;
}

let _tableEnsured = false;

async function ensureConclusionTable(): Promise<void> {
    if (_tableEnsured) return;
    const pool = getPgPool();
    if (!pool) return;
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS report_conclusions (
                period_key VARCHAR(64) PRIMARY KEY,
                year VARCHAR(8) NOT NULL,
                period VARCHAR(16) NOT NULL,
                conclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
                suggestions JSONB NOT NULL DEFAULT '[]'::jsonb,
                is_manually_edited BOOLEAN NOT NULL DEFAULT false,
                updated_by UUID REFERENCES auth_users(id) ON DELETE SET NULL,
                updated_by_name VARCHAR(128),
                updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
            )
        `);
        _tableEnsured = true;
    } catch (err) {
        console.warn('[ReportConclusionStore] ensure table warning:', (err as Error).message);
    }
}

function normalizeItems(raw: unknown): ConclusionItem[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((item: any) => ({
            title: String(item?.title || '').trim(),
            content: String(item?.content || '').trim(),
        }))
        .filter((item) => item.title || item.content);
}

export async function getStoredReportConclusion(
    periodKey: string
): Promise<StoredReportConclusion | null> {
    const pool = getPgPool();
    if (pool) {
        await ensureConclusionTable();
        try {
            const res = await pool.query(
                `SELECT period_key, year, period, conclusions, suggestions, is_manually_edited, updated_by_name, updated_at
                 FROM report_conclusions
                 WHERE period_key = $1
                 LIMIT 1`,
                [periodKey]
            );
            const row = res.rows[0];
            if (!row) return null;
            const conclusions = normalizeItems(row.conclusions);
            const suggestions = normalizeItems(row.suggestions);
            if (conclusions.length === 0 && suggestions.length === 0) return null;
            return {
                periodKey: row.period_key,
                year: row.year,
                period: row.period,
                conclusions,
                suggestions,
                isManuallyEdited: Boolean(row.is_manually_edited),
                updatedByName: row.updated_by_name || null,
                updatedAt:
                    row.updated_at instanceof Date
                        ? row.updated_at.toISOString()
                        : row.updated_at || null,
            };
        } catch (err) {
            console.warn('[ReportConclusionStore] PG read failed:', (err as Error).message);
            return null;
        }
    }

    try {
        const { data, error } = await supabaseAdmin
            .from('report_conclusions')
            .select('*')
            .eq('period_key', periodKey)
            .maybeSingle();
        if (error || !data) return null;
        const conclusions = normalizeItems(data.conclusions);
        const suggestions = normalizeItems(data.suggestions);
        if (conclusions.length === 0 && suggestions.length === 0) return null;
        return {
            periodKey: data.period_key,
            year: data.year,
            period: data.period,
            conclusions,
            suggestions,
            isManuallyEdited: Boolean(data.is_manually_edited),
            updatedByName: data.updated_by_name || null,
            updatedAt: data.updated_at || null,
        };
    } catch {
        return null;
    }
}

export async function saveGeneratedReportConclusion(params: {
    periodKey: string;
    year: string;
    period: string;
    conclusions: ConclusionItem[];
    suggestions: ConclusionItem[];
    userId: string;
    username: string;
    overwrite: boolean;
}): Promise<StoredReportConclusion | null> {
    const conclusions = normalizeItems(params.conclusions);
    const suggestions = normalizeItems(params.suggestions);
    if (conclusions.length === 0 || suggestions.length === 0) {
        return null;
    }

    const pool = getPgPool();
    if (pool) {
        await ensureConclusionTable();
        if (params.overwrite) {
            await pool.query(
                `INSERT INTO report_conclusions
                    (period_key, year, period, conclusions, suggestions, is_manually_edited, updated_by, updated_by_name, updated_at)
                 VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, false, $6::uuid, $7, NOW())
                 ON CONFLICT (period_key) DO UPDATE SET
                    conclusions = EXCLUDED.conclusions,
                    suggestions = EXCLUDED.suggestions,
                    is_manually_edited = false,
                    updated_by = EXCLUDED.updated_by,
                    updated_by_name = EXCLUDED.updated_by_name,
                    updated_at = NOW()`,
                [
                    params.periodKey,
                    params.year,
                    params.period,
                    JSON.stringify(conclusions),
                    JSON.stringify(suggestions),
                    params.userId,
                    params.username,
                ]
            );
        } else {
            // 首次自动入库：若已存在（特别是总管已审定），绝不覆盖
            await pool.query(
                `INSERT INTO report_conclusions
                    (period_key, year, period, conclusions, suggestions, is_manually_edited, updated_by, updated_by_name, updated_at)
                 VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, false, $6::uuid, $7, NOW())
                 ON CONFLICT (period_key) DO NOTHING`,
                [
                    params.periodKey,
                    params.year,
                    params.period,
                    JSON.stringify(conclusions),
                    JSON.stringify(suggestions),
                    params.userId,
                    params.username,
                ]
            );
        }
        return getStoredReportConclusion(params.periodKey);
    }

    return {
        periodKey: params.periodKey,
        year: params.year,
        period: params.period,
        conclusions,
        suggestions,
        isManuallyEdited: false,
        updatedByName: params.username,
        updatedAt: new Date().toISOString(),
    };
}

export async function updateSingleConclusionParagraph(params: {
    periodKey: string;
    year: string;
    period: string;
    section: 'conclusions' | 'suggestions';
    index: number;
    title: string;
    content: string;
    currentConclusions: ConclusionItem[];
    currentSuggestions: ConclusionItem[];
    userId: string;
    username: string;
}): Promise<StoredReportConclusion> {
    const existing = await getStoredReportConclusion(params.periodKey);
    const baseConclusions = existing?.conclusions?.length
        ? [...existing.conclusions]
        : normalizeItems(params.currentConclusions);
    const baseSuggestions = existing?.suggestions?.length
        ? [...existing.suggestions]
        : normalizeItems(params.currentSuggestions);

    const targetList = params.section === 'conclusions' ? baseConclusions : baseSuggestions;
    if (params.index < 0 || params.index >= targetList.length) {
        throw new Error('目标段落索引无效');
    }

    const cleanTitle = params.title.trim();
    const cleanContent = params.content.trim();
    if (!cleanTitle || !cleanContent) {
        throw new Error('段落标题与正文均不能为空');
    }

    targetList[params.index] = {
        title: cleanTitle,
        content: cleanContent,
    };

    const pool = getPgPool();
    if (pool) {
        await ensureConclusionTable();
        await pool.query(
            `INSERT INTO report_conclusions
                (period_key, year, period, conclusions, suggestions, is_manually_edited, updated_by, updated_by_name, updated_at)
             VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, true, $6::uuid, $7, NOW())
             ON CONFLICT (period_key) DO UPDATE SET
                conclusions = EXCLUDED.conclusions,
                suggestions = EXCLUDED.suggestions,
                is_manually_edited = true,
                updated_by = EXCLUDED.updated_by,
                updated_by_name = EXCLUDED.updated_by_name,
                updated_at = NOW()`,
            [
                params.periodKey,
                params.year,
                params.period,
                JSON.stringify(baseConclusions),
                JSON.stringify(baseSuggestions),
                params.userId,
                params.username,
            ]
        );
        const updated = await getStoredReportConclusion(params.periodKey);
        if (updated) return updated;
    }

    return {
        periodKey: params.periodKey,
        year: params.year,
        period: params.period,
        conclusions: baseConclusions,
        suggestions: baseSuggestions,
        isManuallyEdited: true,
        updatedByName: params.username,
        updatedAt: new Date().toISOString(),
    };
}
