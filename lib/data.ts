import 'server-only'; // Ensure this runs only on server
import { supabaseAdmin as supabase } from './supabase-admin';
import { getPgPool, normalizeDateOnly } from './db';
import { cache } from 'react';
import { INDUSTRY_POLICY_ORDER, sortByIndustryPolicy } from './constants';
export { INDUSTRY_POLICY_ORDER, sortByIndustryPolicy };

function parseYearStr(ym: string): string {
    return (ym || '').slice(0, 4);
}

function parseMonthNum(ym: string): number {
    return parseInt((ym || '').slice(5, 7), 10) || 1;
}



// Reusable filter helper
export interface ReportFilters {
    industry?: string;
    town?: string;
    companyName?: string;
    year?: string;
}

export interface CompanyReportSnap {
    company_id: string;
    report_month: string;
    employees_total: number;
    recruited_new: number;
    resigned_total: number;
    shortage_total: number;
    status: string;
    updated_at: string | null;
}

export interface CompanySnapshot {
    id: string;
    name: string;
    town: string | null;
    industry: string | null;
    contact_person: string | null;
    manager_id: string | null;
    currentReport: CompanyReportSnap | null;
    prevEmployees: number | null;
    latestReport: CompanyReportSnap | null;
}

interface RawDataIndexes {
    byYear: Map<string, any[]>;
    byTown: Map<string, any[]>;
    byIndustry: Map<string, any[]>;
    byCompanyId: Map<string, any[]>;
}

interface MemoryCacheEntry {
    data: any[] | null;
    indexes: RawDataIndexes | null;
    timestamp: number;
}

function unwrapCompany(row: any): { name?: string; industry?: string | null; town?: string | null } {
    return (Array.isArray(row?.companies) ? row.companies[0] : row?.companies) || {};
}

function stableFilterKey(filters?: ReportFilters): string {
    if (!filters) return '{}';
    const normalized: Record<string, string> = {};
    if (filters.industry) normalized.industry = filters.industry;
    if (filters.town) normalized.town = filters.town;
    if (filters.companyName) normalized.companyName = filters.companyName;
    if (filters.year) normalized.year = filters.year;
    return JSON.stringify(normalized);
}

function isTestCompanyRow(row: any): boolean {
    const comp = unwrapCompany(row);
    const name = comp?.name || row?.name || '';
    return /^security test corp/i.test(name);
}

function buildRawDataIndexes(rows: any[]): RawDataIndexes {
    const byYear = new Map<string, any[]>();
    const byTown = new Map<string, any[]>();
    const byIndustry = new Map<string, any[]>();
    const byCompanyId = new Map<string, any[]>();

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const year = (row.report_month || '').slice(0, 4);
        if (year) {
            let arr = byYear.get(year);
            if (!arr) {
                arr = [];
                byYear.set(year, arr);
            }
            arr.push(row);
        }

        const comp = unwrapCompany(row);
        const town = comp.town || '其他';
        let townArr = byTown.get(town);
        if (!townArr) {
            townArr = [];
            byTown.set(town, townArr);
        }
        townArr.push(row);

        const industry = comp.industry || '其他';
        let indArr = byIndustry.get(industry);
        if (!indArr) {
            indArr = [];
            byIndustry.set(industry, indArr);
        }
        indArr.push(row);

        const cid = String(row.company_id || '');
        if (cid) {
            let cidArr = byCompanyId.get(cid);
            if (!cidArr) {
                cidArr = [];
                byCompanyId.set(cid, cidArr);
            }
            cidArr.push(row);
        }
    }

    return { byYear, byTown, byIndustry, byCompanyId };
}

function applyFilters(data: any[], filters?: ReportFilters): any[] {
    if (!data) return data;

    const hasIndustry = Boolean(filters?.industry && filters.industry !== '全部');
    const hasTown = Boolean(filters?.town && filters.town !== '全部');
    const hasCompanyName = Boolean(filters?.companyName);
    const hasYear = Boolean(filters?.year && filters.year !== '全部');

    // Fast path using in-memory inverted indexes when operating on cached clean dataset
    if (data === _memoryCache.data && _memoryCache.indexes) {
        if (!hasIndustry && !hasTown && !hasCompanyName && !hasYear) {
            return data.slice();
        }

        const indexes = _memoryCache.indexes;
        let candidate: any[] | undefined;

        const pickBucket = (bucket: any[] | undefined) => {
            if (!bucket) {
                candidate = [];
                return;
            }
            if (candidate === undefined || bucket.length < candidate.length) {
                candidate = bucket;
            }
        };

        if (hasYear) pickBucket(indexes.byYear.get(filters!.year!));
        if (hasTown && candidate?.length !== 0) pickBucket(indexes.byTown.get(filters!.town!));
        if (hasIndustry && candidate?.length !== 0) pickBucket(indexes.byIndustry.get(filters!.industry!));

        if (candidate && candidate.length === 0) {
            return [];
        }

        const source = candidate ?? data;

        // If only one indexed exact-match filter is active (year or town), candidate is already exact
        if (!hasCompanyName && !hasIndustry) {
            if ((hasYear && !hasTown) || (hasTown && !hasYear)) {
                return source.slice();
            }
        }

        const targetIndustry = filters?.industry;
        const targetTown = filters?.town;
        const targetName = filters?.companyName;
        const targetYear = filters?.year;

        const result: any[] = [];
        for (let i = 0; i < source.length; i++) {
            const row = source[i];
            const comp = unwrapCompany(row);
            if (hasIndustry && comp.industry !== targetIndustry) continue;
            if (hasTown && (comp.town || '其他') !== targetTown) continue;
            if (hasCompanyName && !(comp.name || '').includes(targetName!)) continue;
            if (hasYear && !(row.report_month || '').startsWith(targetYear!)) continue;
            result.push(row);
        }
        return result;
    }

    // Fallback for external/uncached arrays
    return data.filter(row => {
        if (isTestCompanyRow(row)) return false;
        if (!filters) return true;
        if (hasIndustry && row.companies?.industry !== filters.industry) return false;
        if (hasTown) {
            const rowTown = row.companies?.town || '其他';
            if (rowTown !== filters.town) return false;
        }
        if (hasCompanyName && !row.companies?.name?.includes(filters.companyName)) return false;
        if (hasYear && !(row.report_month || '').startsWith(filters.year!)) return false;
        return true;
    });
}

// ===== Dual-mode data fetching =====
// Production (DATABASE_URL set): direct PostgreSQL via pg
// Development (no DATABASE_URL): Supabase SDK

async function _fetchViaPostgres(): Promise<any[]> {
    const pool = getPgPool();
    if (!pool) throw new Error('PG pool not available');

    // Lean projection: omit unused bulky columns (notes, reject_reason, net_growth, created_at, updated_at, id)
    // and avoid json_build_object per-row JSON serialization in PostgreSQL
    const result = await pool.query(`
        SELECT
            mr.company_id,
            mr.report_month,
            mr.employees_total,
            mr.recruited_new,
            mr.resigned_total,
            mr.shortage_total,
            mr.shortage_detail,
            mr.salary_general,
            mr.salary_tech,
            mr.salary_mgmt,
            mr.planned_recruitment,
            c.name AS company_name,
            c.industry AS company_industry,
            c.town AS company_town
        FROM monthly_reports mr
        JOIN companies c ON mr.company_id = c.id
        WHERE (mr.status != 'PENDING' OR mr.status IS NULL)
          AND c.name NOT ILIKE 'Security Test Corp%'
    `);
    console.log(`[PG] Fetched ${result.rows.length} lean records from PostgreSQL`);

    // Reuse shared company metadata object per company_id to reduce heap & GC pressure
    const companyMetaMap = new Map<
        string,
        { name: string; industry: string | null; town: string | null }
    >();

    const rows = result.rows;
    const normalized = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const cid = String(row.company_id);
        let comp = companyMetaMap.get(cid);
        if (!comp) {
            comp = {
                name: row.company_name,
                industry: row.company_industry,
                town: row.company_town,
            };
            companyMetaMap.set(cid, comp);
        }

        const rm = row.report_month;
        normalized[i] = {
            company_id: cid,
            report_month: typeof rm === 'string' ? rm.slice(0, 10) : normalizeDateOnly(rm),
            employees_total: Number(row.employees_total) || 0,
            recruited_new: Number(row.recruited_new) || 0,
            resigned_total: Number(row.resigned_total) || 0,
            shortage_total: Number(row.shortage_total) || 0,
            shortage_detail: row.shortage_detail ?? {},
            salary_general: Number(row.salary_general) || 0,
            salary_tech: Number(row.salary_tech) || 0,
            salary_mgmt: Number(row.salary_mgmt) || 0,
            planned_recruitment: Number(row.planned_recruitment) || 0,
            companies: comp,
        };
    }

    return normalized;
}

const SUPABASE_SELECT_COLUMNS = `
    company_id,
    report_month,
    employees_total,
    recruited_new,
    resigned_total,
    shortage_total,
    shortage_detail,
    salary_general,
    salary_tech,
    salary_mgmt,
    planned_recruitment,
    status,
    updated_at,
    companies (name, industry, town)
`;

async function _fetchViaSupabase(): Promise<any[]> {
    const PAGE_SIZE = 1000;
    const CONCURRENCY = 6;

    const { data: firstPage, error: firstErr, count } = await supabase
        .from('monthly_reports')
        .select(SUPABASE_SELECT_COLUMNS, { count: 'exact' })
        .neq('status', 'PENDING')
        .order('id', { ascending: true })
        .range(0, PAGE_SIZE - 1);

    if (firstErr) {
        console.error('Fetch error', firstErr);
        return [];
    }

    const firstRows = firstPage || [];
    if (firstRows.length < PAGE_SIZE) {
        console.log(`[Supabase] Fetched ${firstRows.length} records`);
        return firstRows;
    }

    if (typeof count === 'number' && count > PAGE_SIZE) {
        const totalPages = Math.ceil(count / PAGE_SIZE);
        const pageChunks: any[][] = [firstRows];

        for (let batchStart = 1; batchStart < totalPages; batchStart += CONCURRENCY) {
            const batchEnd = Math.min(totalPages, batchStart + CONCURRENCY);
            const tasks: Promise<any[]>[] = [];
            for (let p = batchStart; p < batchEnd; p++) {
                const from = p * PAGE_SIZE;
                const to = from + PAGE_SIZE - 1;
                tasks.push(
                    Promise.resolve(
                        supabase
                            .from('monthly_reports')
                            .select(SUPABASE_SELECT_COLUMNS)
                            .neq('status', 'PENDING')
                            .order('id', { ascending: true })
                            .range(from, to)
                    ).then(({ data, error }) => {
                        if (error) {
                            console.error(`Fetch error (page ${p})`, error);
                            return [];
                        }
                        return data || [];
                    })
                );
            }
            const results = await Promise.all(tasks);
            for (const rows of results) {
                if (rows.length > 0) pageChunks.push(rows);
            }
        }

        const allData = ([] as any[]).concat(...pageChunks);
        console.log(`[Supabase] Fetched ${allData.length} records (${totalPages} pages parallel)`);
        return allData;
    }

    let allData: any[] = firstRows.slice();
    let page = 1;
    let hasMore = true;

    while (hasMore) {
        const from = page * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        const { data, error } = await supabase
            .from('monthly_reports')
            .select(SUPABASE_SELECT_COLUMNS)
            .neq('status', 'PENDING')
            .order('id', { ascending: true })
            .range(from, to);

        if (error) {
            console.error('Fetch error', error);
            break;
        }

        if (data && data.length > 0) {
            allData = allData.concat(data);
            hasMore = data.length === PAGE_SIZE;
            page++;
        } else {
            hasMore = false;
        }
    }
    console.log(`[Supabase] Fetched ${allData.length} records`);
    return allData;
}

// Core fetcher: auto-selects based on environment
async function _fetchAllRawDataFromDB(): Promise<any[]> {
    try {
        const rows = process.env.DATABASE_URL
            ? await _fetchViaPostgres()
            : await _fetchViaSupabase();
        return rows.filter(row => !isTestCompanyRow(row));
    } catch (error) {
        // During Docker build, database is not available - return empty array
        console.warn('[Data] Database not available (build-time?), returning empty data:', (error as Error).message);
        return [];
    }
}

// In-memory cache shared via globalThis across Next.js dev/Turbopack route bundles
const DATA_CACHE_STORE_VERSION = 3;

interface GlobalDataCacheStore {
    storeVersion: number;
    memoryCache: MemoryCacheEntry;
    cacheEpoch: number;
    invalidationGeneration: number;
    inFlightRawPromise: Promise<any[]> | null;
    prewarmTimer: ReturnType<typeof setTimeout> | null;
    derivedCache: Map<string, { value: any; timestamp: number; gen: number }>;
    inFlightDerived: Map<string, Promise<any>>;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmDataCacheStore: GlobalDataCacheStore | undefined;
}

function getGlobalDataCacheStore(): GlobalDataCacheStore {
    const existing = globalThis.__etmDataCacheStore;
    if (!existing || existing.storeVersion !== DATA_CACHE_STORE_VERSION) {
        if (existing?.prewarmTimer) {
            clearTimeout(existing.prewarmTimer);
        }
        const nextStore: GlobalDataCacheStore = {
            storeVersion: DATA_CACHE_STORE_VERSION,
            memoryCache: { data: null, indexes: null, timestamp: 0 },
            cacheEpoch: (existing?.cacheEpoch || 0) + 1,
            invalidationGeneration: (existing?.invalidationGeneration || 0) + 1,
            inFlightRawPromise: null,
            prewarmTimer: null,
            derivedCache: new Map(),
            inFlightDerived: new Map(),
        };
        globalThis.__etmDataCacheStore = nextStore;
        return nextStore;
    }
    return existing;
}

const _cacheStore = getGlobalDataCacheStore();
const _memoryCache = _cacheStore.memoryCache;
const _derivedCache = _cacheStore.derivedCache;
const _inFlightDerived = _cacheStore.inFlightDerived;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_DERIVED_CACHE_ENTRIES = 200;

/**
 * Monotonically-advancing cache version stamp for downstream weak ETag construction.
 * Immediately updates on invalidateDataCache() and whenever a fresh snapshot replaces memory cache.
 */
export function getDataVersion(): string {
    return `${_cacheStore.cacheEpoch}-${_memoryCache.timestamp}`;
}

function compareMonthAsc(a: { report_month?: string }, b: { report_month?: string }): number {
    const am = a.report_month || '';
    const bm = b.report_month || '';
    return am < bm ? -1 : am > bm ? 1 : 0;
}

function compareMonthDesc(a: { report_month?: string }, b: { report_month?: string }): number {
    const am = a.report_month || '';
    const bm = b.report_month || '';
    return am > bm ? -1 : am < bm ? 1 : 0;
}

function _setDerivedCacheEntry(key: string, value: any, gen: number) {
    if (_derivedCache.has(key)) {
        _derivedCache.delete(key);
    } else if (_derivedCache.size >= MAX_DERIVED_CACHE_ENTRIES) {
        const firstKey = _derivedCache.keys().next().value;
        if (firstKey !== undefined) _derivedCache.delete(firstKey);
    }
    _derivedCache.set(key, { value, timestamp: Date.now(), gen });
}

function _startRawFetch(expectedGen: number, isSwrRefresh: boolean): Promise<any[]> {
    if (_cacheStore.inFlightRawPromise) {
        return _cacheStore.inFlightRawPromise;
    }

    let fetchPromise: Promise<any[]> | null = null;
    fetchPromise = (async () => {
        try {
            console.log(
                isSwrRefresh
                    ? '[Cache SWR] Background refreshing from database...'
                    : '[Cache MISS] Fetching from database...'
            );
            const data = await _fetchAllRawDataFromDB();
            const now = Date.now();
            const indexes = buildRawDataIndexes(data);

            // Commit atomically only if no newer invalidateDataCache() invalidated this generation
            if (_cacheStore.invalidationGeneration === expectedGen) {
                _cacheStore.cacheEpoch++;
                _memoryCache.data = data;
                _memoryCache.indexes = indexes;
                _memoryCache.timestamp = now;
                if (isSwrRefresh) {
                    // Fresh SWR snapshot replaced old data: clear stale derived entries
                    _cacheStore.invalidationGeneration++;
                    _derivedCache.clear();
                    _inFlightDerived.clear();
                }
            }
            return data;
        } catch (err) {
            if (isSwrRefresh && _memoryCache.data) {
                console.error(
                    '[Cache SWR] Background refresh failed, preserving stale snapshot:',
                    (err as Error)?.message || err
                );
                return _memoryCache.data;
            }
            throw err;
        } finally {
            if (_cacheStore.inFlightRawPromise === fetchPromise) {
                _cacheStore.inFlightRawPromise = null;
            }
        }
    })();

    _cacheStore.inFlightRawPromise = fetchPromise;
    return fetchPromise;
}

function _triggerBackgroundSwrRefresh(): void {
    if (_cacheStore.inFlightRawPromise) return;
    const gen = _cacheStore.invalidationGeneration;
    void _startRawFetch(gen, true).catch((err) => {
        console.error('[Cache SWR] Unhandled background refresh error:', (err as Error)?.message || err);
    });
}

async function prewarmCoreViews(expectedGen: number): Promise<void> {
    if (_cacheStore.invalidationGeneration !== expectedGen) return;
    await Promise.allSettled([
        getCompanySnapshotMap(),
        getReportSummary(),
    ]);
}

export function invalidateDataCache() {
    _cacheStore.cacheEpoch++;
    _cacheStore.invalidationGeneration++;
    _memoryCache.data = null;
    _memoryCache.indexes = null;
    _memoryCache.timestamp = 0;
    _cacheStore.inFlightRawPromise = null;
    _derivedCache.clear();
    _inFlightDerived.clear();

    if (_cacheStore.prewarmTimer) {
        clearTimeout(_cacheStore.prewarmTimer);
        _cacheStore.prewarmTimer = null;
    }

    console.log('[Cache INVALIDATED] 内存监测缓存及派生结果缓存已清空');

    // Background singleflight prewarm after short debounce so immediate post-review requests
    // see fresh data (never stale) while batch invalidations coalesce into one prewarm
    const targetGen = _cacheStore.invalidationGeneration;
    _cacheStore.prewarmTimer = setTimeout(() => {
        _cacheStore.prewarmTimer = null;
        if (_cacheStore.invalidationGeneration !== targetGen) return;
        void _cachedFetch()
            .then(() => {
                if (_cacheStore.invalidationGeneration !== targetGen) return;
                const derivedTimer = setTimeout(() => {
                    if (_cacheStore.invalidationGeneration !== targetGen) return;
                    void prewarmCoreViews(targetGen).catch(() => {});
                }, 15);
                if (typeof derivedTimer.unref === 'function') derivedTimer.unref();
            })
            .catch(() => {
                // Silent catch: background prewarm failure must never impact main request
            });
    }, 50);
    if (typeof _cacheStore.prewarmTimer.unref === 'function') {
        _cacheStore.prewarmTimer.unref();
    }
}

export async function withDerivedCache<T>(key: string, compute: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const gen = _cacheStore.invalidationGeneration;

    // Trigger non-blocking SWR refresh if raw snapshot TTL has expired
    if (_memoryCache.data && now - _memoryCache.timestamp >= CACHE_TTL) {
        _triggerBackgroundSwrRefresh();
    }

    const hit = _derivedCache.get(key);
    if (hit && hit.gen === gen) {
        if (now - hit.timestamp < CACHE_TTL) {
            return hit.value as T;
        }
        // Natural TTL expiry on derived key: return stale immediately (0ms) + singleflight background refresh
        if (!_inFlightDerived.has(key)) {
            const bgPromise = Promise.resolve()
                .then(() => compute())
                .then((freshVal) => {
                    if (_cacheStore.invalidationGeneration === gen) {
                        _setDerivedCacheEntry(key, freshVal, gen);
                    }
                    return freshVal;
                })
                .catch((err) => {
                    console.error(`[Derived SWR] Background refresh failed for ${key}:`, err);
                    return hit.value;
                })
                .finally(() => {
                    if (_inFlightDerived.get(key) === bgPromise) {
                        _inFlightDerived.delete(key);
                    }
                });
            _inFlightDerived.set(key, bgPromise);
        }
        return hit.value as T;
    }

    // Singleflight coalescing for cold/invalidated derived keys
    const existing = _inFlightDerived.get(key);
    if (existing) {
        return existing as Promise<T>;
    }

    let promise: Promise<T> | null = null;
    promise = (async () => {
        try {
            const value = await compute();
            if (_cacheStore.invalidationGeneration === gen) {
                _setDerivedCacheEntry(key, value, gen);
            }
            return value;
        } finally {
            if (_inFlightDerived.get(key) === promise) {
                _inFlightDerived.delete(key);
            }
        }
    })();

    _inFlightDerived.set(key, promise);
    return promise;
}

async function _cachedFetch(): Promise<any[]> {
    const now = Date.now();
    if (_memoryCache.data) {
        if (now - _memoryCache.timestamp < CACHE_TTL) {
            return _memoryCache.data;
        }
        // Natural TTL expiration: 0ms SWR return stale snapshot + background singleflight refresh
        _triggerBackgroundSwrRefresh();
        return _memoryCache.data;
    }
    return _startRawFetch(_cacheStore.invalidationGeneration, false);
}

// Per-request deduplication
const fetchAllRawData = cache(_cachedFetch);

function resolveSnapshotMonths(reportMonth?: string): {
    targetMonth: string;
    prevMonth: string;
} {
    let yNum: number;
    let mNum: number;

    const cleaned = (reportMonth || '').trim();
    const match = cleaned.match(/^(\d{4})-(\d{2})/);
    if (match) {
        yNum = parseInt(match[1], 10);
        mNum = parseInt(match[2], 10);
    } else {
        const shParts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Shanghai',
            year: 'numeric',
            month: '2-digit',
        }).formatToParts(new Date());
        const yStr = shParts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
        const mStr =
            shParts.find((p) => p.type === 'month')?.value ||
            String(new Date().getMonth() + 1).padStart(2, '0');
        yNum = parseInt(yStr, 10);
        mNum = parseInt(mStr, 10);
    }

    const prevYear = mNum === 1 ? yNum - 1 : yNum;
    const prevMonthNum = mNum === 1 ? 12 : mNum - 1;

    return {
        targetMonth: `${yNum}-${String(mNum).padStart(2, '0')}-01`,
        prevMonth: `${prevYear}-${String(prevMonthNum).padStart(2, '0')}-01`,
    };
}

async function _fetchCompanySnapshotMap(
    targetMonth: string,
    prevMonth: string
): Promise<Map<string, CompanySnapshot>> {
    const map = new Map<string, CompanySnapshot>();

    const toIso = (val: unknown): string | null => {
        if (!val) return null;
        if (val instanceof Date) return val.toISOString();
        return String(val);
    };

    if (process.env.DATABASE_URL) {
        const pool = getPgPool();
        if (!pool) return map;

        // Single lean query: companies (strictly excluding contact_phone) + current/prev/latest reports
        const result = await pool.query(
            `
            SELECT
                c.id,
                c.name,
                c.town,
                c.industry,
                c.contact_person,
                c.manager_id,
                cur.report_month      AS cur_report_month,
                cur.employees_total   AS cur_employees_total,
                cur.recruited_new     AS cur_recruited_new,
                cur.resigned_total    AS cur_resigned_total,
                cur.shortage_total    AS cur_shortage_total,
                cur.status            AS cur_status,
                cur.updated_at        AS cur_updated_at,
                prev.employees_total  AS prev_employees_total,
                lat.report_month      AS lat_report_month,
                lat.employees_total   AS lat_employees_total,
                lat.recruited_new     AS lat_recruited_new,
                lat.resigned_total    AS lat_resigned_total,
                lat.shortage_total    AS lat_shortage_total,
                lat.status            AS lat_status,
                lat.updated_at        AS lat_updated_at
            FROM companies c
            LEFT JOIN monthly_reports cur
                ON cur.company_id = c.id AND cur.report_month = $1::date
            LEFT JOIN monthly_reports prev
                ON prev.company_id = c.id AND prev.report_month = $2::date AND prev.employees_total IS NOT NULL
            LEFT JOIN LATERAL (
                SELECT
                    mr.report_month,
                    mr.employees_total,
                    mr.recruited_new,
                    mr.resigned_total,
                    mr.shortage_total,
                    mr.status,
                    mr.updated_at
                FROM monthly_reports mr
                WHERE mr.company_id = c.id
                  AND (mr.status IS NULL OR mr.status != 'PENDING')
                ORDER BY mr.report_month DESC
                LIMIT 1
            ) lat ON true
            WHERE c.name NOT ILIKE 'Security Test Corp%'
            ORDER BY c.name ASC
            `,
            [targetMonth, prevMonth]
        );

        for (const r of result.rows || []) {
            const id = String(r.id);
            const currentReport: CompanyReportSnap | null = r.cur_report_month
                ? {
                      company_id: id,
                      report_month: normalizeDateOnly(r.cur_report_month),
                      employees_total: Number(r.cur_employees_total) || 0,
                      recruited_new: Number(r.cur_recruited_new) || 0,
                      resigned_total: Number(r.cur_resigned_total) || 0,
                      shortage_total: Number(r.cur_shortage_total) || 0,
                      status: String(r.cur_status || 'SUBMITTED'),
                      updated_at: toIso(r.cur_updated_at),
                  }
                : null;

            const prevEmployees: number | null =
                r.prev_employees_total !== null && r.prev_employees_total !== undefined
                    ? Number(r.prev_employees_total) || 0
                    : null;

            const latestReport: CompanyReportSnap | null = r.lat_report_month
                ? {
                      company_id: id,
                      report_month: normalizeDateOnly(r.lat_report_month),
                      employees_total: Number(r.lat_employees_total) || 0,
                      recruited_new: Number(r.lat_recruited_new) || 0,
                      resigned_total: Number(r.lat_resigned_total) || 0,
                      shortage_total: Number(r.lat_shortage_total) || 0,
                      status: String(r.lat_status || 'APPROVED'),
                      updated_at: toIso(r.lat_updated_at),
                  }
                : null;

            map.set(id, {
                id,
                name: String(r.name || ''),
                town: r.town || null,
                industry: r.industry || null,
                contact_person: r.contact_person || null,
                manager_id: r.manager_id ? String(r.manager_id) : null,
                currentReport,
                prevEmployees,
                latestReport,
            });
        }

        return map;
    }

    // Supabase fallback (strictly excluding contact_phone)
    const [{ data: compData }, rawHistoryRows] = await Promise.all([
        supabase
            .from('companies')
            .select('id, name, town, industry, contact_person, manager_id')
            .not('name', 'ilike', 'Security Test Corp%')
            .order('name', { ascending: true }),
        fetchAllRawData(),
    ]);

    const companies = compData || [];
    const companyIds = companies.map((c: any) => String(c.id));
    const latestMap = new Map<string, CompanyReportSnap>();

    for (const r of rawHistoryRows) {
        const cid = String(r.company_id || '');
        if (!cid) continue;
        const rm = normalizeDateOnly(r.report_month);
        const existing = latestMap.get(cid);
        if (!existing || rm > existing.report_month) {
            latestMap.set(cid, {
                company_id: cid,
                report_month: rm,
                employees_total: Number(r.employees_total) || 0,
                recruited_new: Number(r.recruited_new) || 0,
                resigned_total: Number(r.resigned_total) || 0,
                shortage_total: Number(r.shortage_total) || 0,
                status: String(r.status || 'APPROVED'),
                updated_at: toIso(r.updated_at),
            });
        }
    }

    const curMap = new Map<string, CompanyReportSnap>();
    const prevMap = new Map<string, number>();

    if (companyIds.length > 0) {
        const companyIdSet = new Set(companyIds);
        const [{ data: curData }, { data: prevData }] = await Promise.all([
            supabase
                .from('monthly_reports')
                .select(
                    'company_id, report_month, employees_total, recruited_new, resigned_total, shortage_total, status, updated_at'
                )
                .eq('report_month', targetMonth),
            supabase
                .from('monthly_reports')
                .select('company_id, employees_total')
                .eq('report_month', prevMonth)
                .not('employees_total', 'is', null),
        ]);

        for (const r of curData || []) {
            const cid = String(r.company_id);
            if (!companyIdSet.has(cid)) continue;
            const snap: CompanyReportSnap = {
                company_id: cid,
                report_month: normalizeDateOnly(r.report_month),
                employees_total: Number(r.employees_total) || 0,
                recruited_new: Number(r.recruited_new) || 0,
                resigned_total: Number(r.resigned_total) || 0,
                shortage_total: Number(r.shortage_total) || 0,
                status: String(r.status || 'SUBMITTED'),
                updated_at: toIso(r.updated_at),
            };
            curMap.set(cid, snap);
            if (snap.status !== 'PENDING') {
                const existing = latestMap.get(cid);
                if (!existing || snap.report_month >= existing.report_month) {
                    latestMap.set(cid, snap);
                }
            }
        }

        for (const r of prevData || []) {
            const cid = String(r.company_id);
            if (!companyIdSet.has(cid)) continue;
            prevMap.set(cid, Number(r.employees_total) || 0);
        }
    }

    for (const c of companies) {
        const id = String(c.id);
        map.set(id, {
            id,
            name: String(c.name || ''),
            town: c.town || null,
            industry: c.industry || null,
            contact_person: c.contact_person || null,
            manager_id: c.manager_id ? String(c.manager_id) : null,
            currentReport: curMap.get(id) ?? null,
            prevEmployees: prevMap.has(id) ? prevMap.get(id)! : null,
            latestReport: latestMap.get(id) ?? null,
        });
    }

    return map;
}

/**
 * Cached company-level snapshot map (current month report, previous month employees, latest non-PENDING report).
 * Strictly excludes sensitive fields such as contact_phone.
 */
export async function getCompanySnapshotMap(
    reportMonth?: string
): Promise<Map<string, CompanySnapshot>> {
    const { targetMonth, prevMonth } = resolveSnapshotMonths(reportMonth);
    return withDerivedCache(`companySnapshotMap:${targetMonth}`, () =>
        _fetchCompanySnapshotMap(targetMonth, prevMonth)
    );
}

/** Exported clean raw monitoring rows for specialized engines (e.g. quarterly/annual report engine) */
export async function getRawMonitoringRows() {
    const allData = await fetchAllRawData();
    return applyFilters(allData);
}

export async function getCockpitFilterMeta(selectedYear?: string) {
    return withDerivedCache(`cockpitMeta:${selectedYear || 'default'}`, () => _getCockpitFilterMeta(selectedYear));
}

async function _getCockpitFilterMeta(selectedYear?: string) {
    const allData = await fetchAllRawData();
    const cleanData = applyFilters(allData);
    const uniqueCompanyIds = new Set(cleanData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(cleanData, cleanData, uniqueCompanyIds.size);
    const defaultYear = validMonthInfo?.month
        ? parseYearStr(validMonthInfo.month)
        : new Date().getFullYear().toString();

    const years = Array.from(
        new Set(
            cleanData
                .map(d => (d.report_month || '').slice(0, 4))
                .filter(y => /^\d{4}$/.test(y))
        )
    ).sort((a, b) => Number(b) - Number(a));

    const activeYear = selectedYear && years.includes(selectedYear) ? selectedYear : defaultYear;
    const yearData = cleanData.filter(d => (d.report_month || '').startsWith(activeYear));
    const yearCompanyIds = new Set(yearData.map(d => d.company_id));
    const yearValidMonth = getValidatedLatestMonth(cleanData, yearData, yearCompanyIds.size);
    const snapshotRows = yearValidMonth?.month
        ? yearData.filter(d => d.report_month === yearValidMonth.month)
        : yearData;

    const townCountMap = new Map<string, Set<string>>();
    const townEmpMap = new Map<string, number>();
    snapshotRows.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const town = comp?.town || '其他';
        const cid = String(row.company_id || comp?.name || '');
        if (!cid) return;
        if (!townCountMap.has(town)) townCountMap.set(town, new Set());
        townCountMap.get(town)!.add(cid);
        townEmpMap.set(town, (townEmpMap.get(town) || 0) + (row.employees_total || 0));
    });

    const townCounts: Record<string, number> = {};
    townCountMap.forEach((set, t) => {
        townCounts[t] = set.size;
    });

    const towns = Array.from(townCountMap.keys()).sort((a, b) => {
        if (a === '其他') return 1;
        if (b === '其他') return -1;
        const countDiff = (townCounts[b] || 0) - (townCounts[a] || 0);
        if (countDiff !== 0) return countDiff;
        return (townEmpMap.get(b) || 0) - (townEmpMap.get(a) || 0);
    });

    return { years, towns, townCounts, defaultYear };
}

export async function getTrendData(filters?: ReportFilters) {
    return withDerivedCache(`trendData:${stableFilterKey(filters)}`, () => _getTrendData(filters));
}

async function _getTrendData(filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    // Fast lexicographical sort for ISO YYYY-MM-DD strings
    filteredData.sort(compareMonthAsc);

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const validatedMonth = validMonthInfo.month;
    const targetYear = parseYearStr(validatedMonth);

    // Filter for current year AND only up to the validated month
    const validYearData = filteredData.filter(d =>
        d.report_month.startsWith(targetYear) &&
        d.report_month <= validatedMonth
    );

    // Aggregate by month
    const monthlyTotals = new Map();

    validYearData.forEach(row => {
        const monthNum = parseMonthNum(row.report_month);
        const monthKey = `${monthNum}月`;

        if (!monthlyTotals.has(monthKey)) {
            monthlyTotals.set(monthKey, { month: monthKey, total: 0, shortage: 0, newHires: 0, attrition: 0, sortInd: monthNum });
        }

        const cur = monthlyTotals.get(monthKey);
        cur.total += row.employees_total || 0;
        cur.shortage += row.shortage_total || 0;
        cur.newHires += row.recruited_new || 0;
        cur.attrition += row.resigned_total || 0;
    });

    return Array.from(monthlyTotals.values())
        .map(({ month, total, shortage, newHires, attrition }) => ({ month, total, shortage, newHires, attrition }));
}

export async function getTopShortageCompanies(limit = 10, filters?: ReportFilters) {
    return withDerivedCache(`topShortage:${limit}:${stableFilterKey(filters)}`, () =>
        _getTopShortageCompanies(limit, filters)
    );
}

async function _getTopShortageCompanies(limit = 10, filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredGlobal = applyFilters(allData, filters);

    if (filteredGlobal.length === 0) return [];

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredGlobal.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredGlobal, total_enterprises);
    if (!validMonthInfo) return [];

    const latestMonth = validMonthInfo.month;
    const currentMonthData = filteredGlobal.filter(d => d.report_month === latestMonth);

    return currentMonthData
        .filter((row: any) => row.shortage_total > 0)
        .sort((a: any, b: any) => b.shortage_total - a.shortage_total)
        .slice(0, limit)
        .map((row: any) => ({
            name: (Array.isArray(row.companies) ? row.companies[0]?.name : row.companies?.name) || 'Unknown',
            industry: (Array.isArray(row.companies) ? row.companies[0]?.industry : row.companies?.industry) || 'Other',
            shortage: row.shortage_total,
            rate: row.employees_total > 0
                ? ((row.shortage_total / (row.employees_total + row.shortage_total)) * 100).toFixed(1) + '%'
                : '0%'
        }));
}

export async function getTopRecruitingCompanies(limit = 10, filters?: ReportFilters) {
    return withDerivedCache(`topRecruiting:${limit}:${stableFilterKey(filters)}`, () =>
        _getTopRecruitingCompanies(limit, filters)
    );
}

async function _getTopRecruitingCompanies(limit = 10, filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const validatedMonth = validMonthInfo.month;
    const targetYear = parseYearStr(validatedMonth);

    // Filter for current year AND only up to the validated month
    const validYearData = filteredData.filter(d =>
        d.report_month.startsWith(targetYear) &&
        d.report_month <= validatedMonth
    );

    const totals = new Map();
    validYearData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const name = comp?.name;
        if (!name) return;

        const cur = totals.get(name) || { name, industry: comp?.industry, value: 0 };
        cur.value += (row.recruited_new || 0);
        totals.set(name, cur);
    });

    return Array.from(totals.values())
        .sort((a, b) => b.value - a.value)
        .slice(0, limit);
}

export async function getTopTurnoverCompanies(limit = 10, filters?: ReportFilters) {
    return withDerivedCache(`topTurnover:${limit}:${stableFilterKey(filters)}`, () =>
        _getTopTurnoverCompanies(limit, filters)
    );
}

async function _getTopTurnoverCompanies(limit = 10, filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    const totals = new Map();

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const validatedMonth = validMonthInfo.month;
    const targetYear = parseYearStr(validatedMonth);

    // Filter for current year AND only up to the validated month
    const validYearData = filteredData.filter(d =>
        d.report_month.startsWith(targetYear) &&
        d.report_month <= validatedMonth
    );

    validYearData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const name = comp?.name;
        if (!name) return;

        const cur = totals.get(name) || { name, industry: comp?.industry, value: 0, recruited: 0 };
        cur.value += (row.resigned_total || 0);
        cur.recruited += (row.recruited_new || 0);
        totals.set(name, cur);
    });

    return Array.from(totals.values())
        .sort((a: any, b: any) => b.value - a.value)
        .slice(0, limit);
}

export async function getTopGrowthCompanies(limit = 10, filters?: ReportFilters) {
    return withDerivedCache(`topGrowth:${limit}:${stableFilterKey(filters)}`, () =>
        _getTopGrowthCompanies(limit, filters)
    );
}

async function _getTopGrowthCompanies(limit = 10, filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    // To calculate net growth RATE, we need:
    // 1. Net Growth (Dec - Jan)
    // 2. Start Employment (Jan, or calculated)

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const validatedMonth = validMonthInfo.month;
    const targetYear = parseYearStr(validatedMonth);

    // Filter for current year AND only up to the validated month
    const validYearData = filteredData.filter(d =>
        d.report_month.startsWith(targetYear) &&
        d.report_month <= validatedMonth
    );

    // Group by company
    const companyMap = new Map();

    validYearData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const name = comp?.name;
        if (!name) return;

        if (!companyMap.has(name)) {
            companyMap.set(name, { records: [] });
        }
        companyMap.get(name).records.push(row);
    });

    const growthStats: any[] = [];

    companyMap.forEach((val, name) => {
        const records = val.records;
        // Sort by date
        records.sort(compareMonthAsc);

        if (records.length === 0) return;

        const startRecord = records[0];
        const endRecord = records[records.length - 1];

        const startEmp = startRecord.employees_total || 0;
        const endEmp = endRecord.employees_total || 0;
        const comp = Array.isArray(startRecord.companies) ? startRecord.companies[0] : startRecord.companies;
        const industry = comp?.industry;

        const netGrowth = endEmp - startEmp;

        if (startEmp > 0) {
            const growthRate = (netGrowth / startEmp) * 100;
            growthStats.push({
                name,
                industry,
                value: netGrowth,
                rate: growthRate,
                rateLabel: growthRate.toFixed(1) + '%'
            });
        }
    });

    return growthStats
        .sort((a, b) => b.rate - a.rate)
        .slice(0, limit);
}

// Helper for Threshold-Based Rollout (single-pass Map, ISO string sort)
function getValidatedLatestMonth(_allData: any[], filteredData: any[], totalEnterprises: number) {
    if (filteredData.length === 0) return null;

    const companiesByMonth = new Map<string, Set<string>>();
    for (let i = 0; i < filteredData.length; i++) {
        const d = filteredData[i];
        const rm = d.report_month;
        if (!rm) continue;
        let set = companiesByMonth.get(rm);
        if (!set) {
            set = new Set<string>();
            companiesByMonth.set(rm, set);
        }
        set.add(d.company_id);
    }

    const allSortedDates = Array.from(companiesByMonth.keys()).sort((a, b) =>
        a > b ? -1 : a < b ? 1 : 0
    );
    if (allSortedDates.length === 0) return null;

    const newestMonth = allSortedDates[0];
    const newestSubmitted = companiesByMonth.get(newestMonth)?.size || 0;

    for (let i = 0; i < allSortedDates.length; i++) {
        const candidateMonth = allSortedDates[i];
        const submittedCount = companiesByMonth.get(candidateMonth)?.size || 0;

        // If we have no historical total expected, just return the candidate
        if (totalEnterprises === 0) return { month: candidateMonth, rate: 1, isFallback: false };

        const rate = submittedCount / totalEnterprises;

        // Threshold = 90%
        if (rate >= 0.90 || i === allSortedDates.length - 1) {
            return {
                month: candidateMonth,
                rate: rate,
                isFallback: i > 0, // True if we skipped the absolute latest month
                skippedMonth: i > 0 ? newestMonth : null,
                latestMonthRate: i > 0 ? newestSubmitted / totalEnterprises : rate
            };
        }
    }
    return null;
}

/**
 * Cap raw monitoring rows to the latest city-wide validated month (>= 90% reporting completion).
 * Prevents in-progress collection months (e.g. when only 1 enterprise has submitted a new month)
 * from collapsing snapshot views (地域/行业/人才/对比) to 1 town/industry or creating a cliff drop in trends.
 */
export function filterToValidatedMonths(allData: any[]): any[] {
    if (!allData || allData.length === 0) return [];
    const uniqueCompanyIds = new Set<string>();
    for (let i = 0; i < allData.length; i++) {
        const cid = allData[i].company_id;
        if (cid) uniqueCompanyIds.add(String(cid));
    }
    const validInfo = getValidatedLatestMonth(allData, allData, uniqueCompanyIds.size);
    if (!validInfo?.month) return allData;
    const cutoff = validInfo.month;

    let hasUnvalidated = false;
    for (let i = 0; i < allData.length; i++) {
        if ((allData[i].report_month || '') > cutoff) {
            hasUnvalidated = true;
            break;
        }
    }
    if (!hasUnvalidated) return allData;
    return allData.filter((d) => (d.report_month || '') <= cutoff);
}

export async function getReportSummary(filters?: ReportFilters) {
    return withDerivedCache(`reportSummary:${stableFilterKey(filters)}`, () => _getReportSummary(filters));
}

async function _getReportSummary(filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    if (filteredData.length === 0) return null;

    // Distinct companies count (historical baseline for denominators)
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC: Determine the 'valid' latest month
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return null;

    const validatedMonth = validMonthInfo.month;
    const isFallback = validMonthInfo.isFallback;
    const skippedMonthStr = validMonthInfo.skippedMonth ? `${parseMonthNum(validMonthInfo.skippedMonth)}月` : null;
    const latestMonthRatePct = validMonthInfo.latestMonthRate ? Math.round(validMonthInfo.latestMonthRate * 100) : 100;

    // Filter for current year (based on the validated month) for cumulative stats
    const currentYearStr = parseYearStr(validatedMonth);
    const targetYear = currentYearStr;

    const yearData = filteredData.filter(d => d.report_month.startsWith(targetYear));

    let cumulative_recruited = 0;
    let cumulative_resigned = 0;

    yearData.forEach(r => {
        cumulative_recruited += r.recruited_new || 0;
        cumulative_resigned += r.resigned_total || 0;
    });

    // Fetch detailed data for the VALIDATED current month
    const latestData = filteredData.filter(d => d.report_month === validatedMonth);
    const latestMonthStr = `${parseMonthNum(validatedMonth)}月`;

    const current_total_employees = latestData.reduce((acc, curr) => acc + (curr.employees_total || 0), 0);
    const current_total_shortage = latestData.reduce((acc, curr) => acc + (curr.shortage_total || 0), 0);

    // Calculate derived rates
    const turnover_rate = current_total_employees > 0
        ? ((cumulative_resigned / current_total_employees) * 100).toFixed(1) + '%'
        : '0%';

    const shortage_rate = (current_total_employees + current_total_shortage) > 0
        ? ((current_total_shortage / (current_total_employees + current_total_shortage)) * 100).toFixed(2) + '%'
        : '0.00%';

    // Net Growth & Growth Rate
    const yearSortedDates = [...new Set(yearData.map(d => d.report_month))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const startDate = yearSortedDates[0];
    const startData = yearData.filter(d => d.report_month === startDate);
    const start_total_employees = startData.reduce((acc, curr) => acc + (curr.employees_total || 0), 0);

    const net_growth_diff = current_total_employees - start_total_employees;
    const growthRate = start_total_employees > 0
        ? parseFloat(((net_growth_diff / start_total_employees) * 100).toFixed(1))
        : 0;

    // Top Industries Share ("One Major, Two New, Three Support" vs Total)
    // We categorize all companies in latestData
    const targetIndustries = ["纺织服装", "生物医药化工", "电子信息", "装备制造", "新能源新材料", "农副产品深加工"];
    let topIndustriesEmployees = 0;
    latestData.forEach(r => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || "";
        if (targetIndustries.some(t => ind.includes(t))) {
            topIndustriesEmployees += (r.employees_total || 0);
        }
    });
    const topIndustriesShare = current_total_employees > 0
        ? parseFloat(((topIndustriesEmployees / current_total_employees) * 100).toFixed(1))
        : 0;

    // Top Towns Share (Top 2 Towns) — now also return town names
    const townMap = new Map<string, number>();
    latestData.forEach(r => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const t = comp?.town || "其他";
        townMap.set(t, (townMap.get(t) || 0) + (r.employees_total || 0));
    });
    const sortedTowns = Array.from(townMap.entries())
        .sort((a, b) => b[1] - a[1]);
    const top2TownsEmployees = sortedTowns
        .slice(0, 2)
        .reduce((sum, [, val]) => sum + val, 0);
    const topTowns = sortedTowns.slice(0, 2).map(([name]) => name);

    const topTownsShare = current_total_employees > 0
        ? parseFloat(((top2TownsEmployees / current_total_employees) * 100).toFixed(1))
        : 0;

    // Industry-level shortage & turnover analysis
    const industryMetrics = new Map<string, { employees: number; shortage: number; resigned: number }>();
    latestData.forEach(r => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || '其他';
        if (!industryMetrics.has(ind)) {
            industryMetrics.set(ind, { employees: 0, shortage: 0, resigned: 0 });
        }
        const m = industryMetrics.get(ind)!;
        m.employees += (r.employees_total || 0);
        m.shortage += (r.shortage_total || 0);
        m.resigned += (r.resigned_total || 0);
    });

    let topShortageIndustry = '未知';
    let maxShortageRate = 0;
    let topTurnoverIndustry = '未知';
    let maxTurnoverRate = 0;
    let topIndustryName = '未知';
    let topIndustryEmployees = 0;
    industryMetrics.forEach((m, ind) => {
        if (ind === '未知' || ind === '其他') return;
        const sr = (m.employees + m.shortage) > 0 ? m.shortage / (m.employees + m.shortage) * 100 : 0;
        const tr = m.employees > 0 ? m.resigned / m.employees * 100 : 0;
        if (sr > maxShortageRate) { maxShortageRate = sr; topShortageIndustry = ind; }
        if (tr > maxTurnoverRate) { maxTurnoverRate = tr; topTurnoverIndustry = ind; }
        if (m.employees > topIndustryEmployees) { topIndustryEmployees = m.employees; topIndustryName = ind; }
    });

    const topIndustrySharePct = current_total_employees > 0
        ? parseFloat(((topIndustryEmployees / current_total_employees) * 100).toFixed(1))
        : 0;

    // Talent structure: 普工+技工 vs total (from shortage breakdown)
    let totalGeneral = 0, totalTech = 0, totalMgmt = 0;
    latestData.forEach(r => {
        totalGeneral += (r.shortage_general || 0);
        totalTech += (r.shortage_tech || 0);
        totalMgmt += (r.shortage_mgmt || 0);
    });
    const totalTalentDemand = totalGeneral + totalTech + totalMgmt;
    const talentGeneralTechPct = totalTalentDemand > 0
        ? parseFloat((((totalGeneral + totalTech) / totalTalentDemand) * 100).toFixed(0))
        : 0;

    // Industry growth rates (start month vs latest month per industry)
    const industryStartMap = new Map<string, number>();
    const industryEndMap = new Map<string, number>();
    const startMonthData = yearData.filter(d => d.report_month === startDate);
    startMonthData.forEach(r => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || '其他';
        industryStartMap.set(ind, (industryStartMap.get(ind) || 0) + (r.employees_total || 0));
    });
    latestData.forEach(r => {
        const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
        const ind = comp?.industry || '其他';
        industryEndMap.set(ind, (industryEndMap.get(ind) || 0) + (r.employees_total || 0));
    });
    const industryGrowthRates: { name: string; rate: number }[] = [];
    industryEndMap.forEach((endVal, ind) => {
        if (ind === '未知' || ind === '其他') return;
        const startVal = industryStartMap.get(ind) || 0;
        if (startVal > 0) {
            const rate = parseFloat((((endVal - startVal) / startVal) * 100).toFixed(1));
            industryGrowthRates.push({ name: ind, rate });
        }
    });
    industryGrowthRates.sort((a, b) => b.rate - a.rate);

    // Numeric rates for conclusion logic
    const shortageRateNum = (current_total_employees + current_total_shortage) > 0
        ? parseFloat(((current_total_shortage / (current_total_employees + current_total_shortage)) * 100).toFixed(2))
        : 0;
    const turnoverRateNum = current_total_employees > 0
        ? parseFloat(((cumulative_resigned / current_total_employees) * 100).toFixed(1))
        : 0;

    // Growth trend descriptor
    const growthTrend: 'up' | 'down' | 'stable' = growthRate > 1 ? 'up' : growthRate < -1 ? 'down' : 'stable';

    return {
        total_enterprises,
        avg_employment: current_total_employees,
        start_employment: start_total_employees,
        cumulative_recruited,
        cumulative_resigned,
        net_growth: net_growth_diff,
        growthRate,
        turnover_rate,
        shortage_rate,
        current_total_shortage,
        topIndustriesShare,
        topTownsShare,
        // Data-driven fields
        dataYear: targetYear,
        latestMonthStr,
        topTowns,
        topShortageIndustry,
        topTurnoverIndustry,
        shortageRateNum,
        turnoverRateNum,
        growthTrend,
        topIndustryName,
        topIndustrySharePct,
        talentGeneralTechPct,
        industryGrowthRates,
        // Fallback Indicators
        isFallback,
        skippedMonthStr,
        latestMonthRatePct
    };
}

export async function getIndustryDistribution(filters?: ReportFilters) {
    return withDerivedCache(`industryDist:${stableFilterKey(filters)}`, () =>
        _getIndustryDistribution(filters)
    );
}

async function _getIndustryDistribution(filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    // For Industry Distribution, if we select "Textile", we technically check "Is Textile Distribution within Textile?" -> It's 100%. 
    // But maybe we select Town, then we see Industry Dist within that Town. 
    // So yes, apply filters.
    const filteredData = applyFilters(allData, filters);

    if (filteredData.length === 0) return [];

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const latestMonth = validMonthInfo.month;
    const currentData = filteredData.filter(d => d.report_month === latestMonth);

    const industryStats = new Map<string, { value: number; shortage: number }>();

    currentData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const industry = comp?.industry || '其他';
        const current = industryStats.get(industry) || { value: 0, shortage: 0 };
        current.value += (row.employees_total || 0);
        current.shortage += (row.shortage_total || 0);
        industryStats.set(industry, current);
    });

    // Custom sort order: One Major -> Two New -> Three Support -> Commerce -> Other
    const sortOrder = [
        '纺织服装',          // One Major
        '生物医药化工',      // Two New
        '电子信息',          // Two New
        '装备制造',          // Three Support
        '新能源新材料',      // Three Support
        '农副产品深加工',    // Three Support
        '商贸物流',          // Commerce
        '其他'
    ];

    const getRank = (name: string) => {
        const idx = sortOrder.findIndex(key => name === key || name.includes(key));
        return idx !== -1 ? idx : 99;
    };

    return Array.from(industryStats.entries())
        .map(([name, stats]) => ({ name, value: stats.value, shortage: stats.shortage }))
        .sort((a, b) => {
            const rankA = getRank(a.name);
            const rankB = getRank(b.name);
            if (rankA !== rankB) return rankA - rankB;
            return b.value - a.value; // Tie-break by value
        });
}

export async function getRegionalDistribution(filters?: ReportFilters) {
    return withDerivedCache(`regionalDist:${stableFilterKey(filters)}`, () =>
        _getRegionalDistribution(filters)
    );
}

async function _getRegionalDistribution(filters?: ReportFilters) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    if (filteredData.length === 0) return [];

    // Distinct companies count
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const total_enterprises = uniqueCompanyIds.size;

    // THRESHOLD LOGIC
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, total_enterprises);
    if (!validMonthInfo) return [];

    const latestMonth = validMonthInfo.month;
    const currentData = filteredData.filter(d => d.report_month === latestMonth);

    const townTotals = new Map<string, { value: number; shortage: number }>();

    currentData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const town = comp?.town || '未知';
        const current = townTotals.get(town) || { value: 0, shortage: 0 };
        current.value += (row.employees_total || 0);
        current.shortage += (row.shortage_total || 0);
        townTotals.set(town, current);
    });

    // Aggregate Top 10 towns, rest into "其他乡镇"
    const sortedAllTowns = Array.from(townTotals.entries())
        .map(([name, stats]) => ({ name, value: stats.value, shortage: stats.shortage }))
        .sort((a, b) => b.value - a.value);

    const top10 = sortedAllTowns.slice(0, 10);
    const others = sortedAllTowns.slice(10);

    const result = [...top10];

    if (others.length > 0) {
        const otherTotal = others.reduce((sum, item) => sum + item.value, 0);
        const otherShortage = others.reduce((sum, item) => sum + item.shortage, 0);
        result.push({ name: '其他乡镇', value: otherTotal, shortage: otherShortage });
    }

    return result;
}

// Helper to get dropdown options (aligned to the current validated monitoring month)
export async function getFilterOptions() {
    return withDerivedCache('filterOptions', () => _getFilterOptions());
}

async function _getFilterOptions() {
    const allData = await fetchAllRawData();
    const cleanData = applyFilters(allData);
    const uniqueCompanyIds = new Set(cleanData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(cleanData, cleanData, uniqueCompanyIds.size);
    const validatedMonth = validMonthInfo?.month || null;

    const snapshotRows = validatedMonth
        ? cleanData.filter(d => d.report_month === validatedMonth)
        : cleanData;

    const getIndustryPriority = (name: string) => {
        const idx = INDUSTRY_POLICY_ORDER.indexOf(name);
        return idx !== -1 ? idx : INDUSTRY_POLICY_ORDER.length;
    };

    const industryCountMap = new Map<string, Set<string>>();
    const townCountMap = new Map<string, Set<string>>();
    const townEmpMap = new Map<string, number>();

    snapshotRows.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const cid = String(row.company_id || comp?.name || '');
        if (!cid) return;

        const ind = comp?.industry;
        if (ind) {
            if (!industryCountMap.has(ind)) industryCountMap.set(ind, new Set());
            industryCountMap.get(ind)!.add(cid);
        }

        const town = comp?.town || '其他';
        if (!townCountMap.has(town)) townCountMap.set(town, new Set());
        townCountMap.get(town)!.add(cid);
        townEmpMap.set(town, (townEmpMap.get(town) || 0) + (row.employees_total || 0));
    });

    const industryCounts: Record<string, number> = {};
    industryCountMap.forEach((set, ind) => {
        industryCounts[ind] = set.size;
    });

    const townCounts: Record<string, number> = {};
    townCountMap.forEach((set, town) => {
        townCounts[town] = set.size;
    });

    const industries = Array.from(industryCountMap.keys()).sort((a, b) => {
        const diff = getIndustryPriority(a) - getIndustryPriority(b);
        if (diff !== 0) return diff;
        return (industryCounts[b] || 0) - (industryCounts[a] || 0);
    });

    const towns = Array.from(townCountMap.keys()).sort((a, b) => {
        if (a === '其他') return 1;
        if (b === '其他') return -1;
        const countDiff = (townCounts[b] || 0) - (townCounts[a] || 0);
        if (countDiff !== 0) return countDiff;
        return (townEmpMap.get(b) || 0) - (townEmpMap.get(a) || 0);
    });

    let periodLabel = '';
    if (validatedMonth) {
        const y = parseYearStr(validatedMonth);
        const m = parseMonthNum(validatedMonth);
        periodLabel = m === 1 ? `${y}年1月` : m === 12 ? `${y}全年` : `${y}年1–${m}月`;
    }

    return { industries, towns, industryCounts, townCounts, periodLabel };
}

export async function getEnterpriseList(page = 1, pageSize = 20, filters?: { industry?: string, town?: string, companyName?: string }) {
    const allData = await fetchAllRawData();
    const filteredData = applyFilters(allData, filters);

    // Latest month only logic for the list "snapshot"
    if (filteredData.length === 0) return { data: [], total: 0 };

    // Group by company to get the latest record for each company
    // (Assuming the raw data might have multiple months for same company, we want the "current status" which is the latest month)
    const companyMap = new Map();

    // Sort by date ascending first, so we process latest last
    filteredData.sort(compareMonthAsc);

    filteredData.forEach(row => {
        if (!row.companies?.name) return;
        // This will strictly overwrite with the latest month's data
        companyMap.set(row.companies.name, row);
    });

    const latestCompanyRecords = Array.from(companyMap.values());
    const total = latestCompanyRecords.length;

    // Pagination
    const start = (page - 1) * pageSize;
    const paginatedData = latestCompanyRecords
        .sort((a, b) => (b.employees_total || 0) - (a.employees_total || 0)) // Default sort by size
        .slice(start, start + pageSize)
        .map(row => ({
            id: row.company_id,
            name: row.companies?.name,
            industry: row.companies?.industry,
            town: row.companies?.town,
            employees: row.employees_total || 0,
            shortage: row.shortage_total || 0,
            new_recruits: row.recruited_new || 0, // Note: this is "new recruits in the latest month". 
            // If we want "Cumulative Recruits" we'd need to sum up all months for this company.
            // For now, let's keep it simple as "Latest Month Status".
            report_month: row.report_month
        }));

    return { data: paginatedData, total };
}

export async function getLatestCompaniesWithTrends() {
    return withDerivedCache('latestCompaniesWithTrends', () => _getLatestCompaniesWithTrends());
}

async function _getLatestCompaniesWithTrends() {
    const allData = await fetchAllRawData();
    const cleanData = applyFilters(allData);
    if (cleanData.length === 0) return [];

    const uniqueCompanyIds = new Set(cleanData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(cleanData, cleanData, uniqueCompanyIds.size);
    if (!validMonthInfo) return [];

    const validatedMonth = validMonthInfo.month;
    const targetYear = parseYearStr(validatedMonth);

    // Latest active snapshot in the validated month (strictly aligned with homepage total_enterprises & avg_employment)
    const latestByCompany = new Map<string, any>();
    cleanData.forEach((row: any) => {
        if (row.report_month !== validatedMonth) return;
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        if (!comp?.name) return;
        const cid = String(row.company_id || comp.name);
        latestByCompany.set(cid, row);
    });

    // Current-year records up to validatedMonth for YTD cumulative recruitment/attrition/peak shortage
    const yearRecordsByCompany = new Map<string, any[]>();
    cleanData.forEach((row: any) => {
        if (!(row.report_month || '').startsWith(targetYear)) return;
        if (row.report_month > validatedMonth) return;
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        if (!comp?.name) return;
        const cid = String(row.company_id || comp.name);
        if (!latestByCompany.has(cid)) return;
        if (!yearRecordsByCompany.has(cid)) {
            yearRecordsByCompany.set(cid, []);
        }
        yearRecordsByCompany.get(cid)!.push(row);
    });

    return Array.from(latestByCompany.entries())
        .map(([cid, latestRecord]) => {
            const comp = Array.isArray(latestRecord.companies)
                ? latestRecord.companies[0]
                : latestRecord.companies;
            const yearRecords = yearRecordsByCompany.get(cid) || [latestRecord];

            const cumulativeRecruited = yearRecords.reduce(
                (sum, r) => sum + (r.recruited_new || 0),
                0
            );
            const cumulativeResigned = yearRecords.reduce(
                (sum, r) => sum + (r.resigned_total || 0),
                0
            );
            const peakShortage = Math.max(...yearRecords.map(r => r.shortage_total || 0));

            const employees = latestRecord.employees_total || 0;
            const monthlyRecruited = latestRecord.recruited_new || 0;
            const monthlyResigned = latestRecord.resigned_total || 0;
            const monthlyShortage = latestRecord.shortage_total || 0;

            const turnoverRate = employees > 0 ? (monthlyResigned / employees) * 100 : 0;

            return {
                name: comp?.name,
                industry: comp?.industry,
                town: comp?.town || '其他',
                employees,
                monthlyShortage,
                monthlyRecruited,
                monthlyResigned,
                cumulativeRecruited,
                cumulativeResigned,
                peakShortage,
                shortage: monthlyShortage,
                recruited: monthlyRecruited,
                resigned: monthlyResigned,
                turnoverRate,
            };
        })
        .sort((a, b) => b.employees - a.employees);
}

export interface EnterpriseQueryParams {
    page?: number;
    pageSize?: number;
    industry?: string;
    town?: string;
    scale?: string;
    shortage?: string;
    search?: string;
    sortKey?: string | null;
    sortDirection?: 'asc' | 'desc' | null;
    majorTowns?: string[];
}

export interface PaginatedEnterpriseResult {
    items: Array<{
        name: string;
        industry: string;
        town: string;
        employees: number;
        shortage: number;
        turnoverRate: number;
    }>;
    page: number;
    pageSize: number;
    totalCompanies: number;
    totalPages: number;
    summary: {
        totalCompanies: number;
        totalEmployees: number;
        totalShortage: number;
        avgTurnover: number;
    };
    facetedTownCounts?: Record<string, number>;
    facetedIndustryCounts?: Record<string, number>;
}

/**
 * 服务端真分页检索企业名录：单次响应固定最多返回 20 条当期基础指标，不在前端暴露全量企业数组与年内累计明细
 */
export async function queryPaginatedEnterprises(
    params: EnterpriseQueryParams = {}
): Promise<PaginatedEnterpriseResult> {
    const allCompanies = await getLatestCompaniesWithTrends();
    const safePageSize = Math.min(20, Math.max(10, Number(params.pageSize) || 20));
    const requestedPage = Math.max(1, Number(params.page) || 1);

    const majorTownSet =
        Array.isArray(params.majorTowns) && params.majorTowns.length > 0
            ? new Set(params.majorTowns)
            : null;
    const kw = params.search && params.search.trim() ? params.search.trim().toLowerCase() : '';
    const hasIndustry = Boolean(params.industry && params.industry !== '全部');
    const hasTown = Boolean(params.town && params.town !== '全部');
    const hasScale = Boolean(params.scale && params.scale !== '全部');
    const hasShortage = Boolean(params.shortage && params.shortage !== '全部');
    const [scaleMin, scaleMax] =
        params.scale === '< 100人'
            ? [0, 100]
            : params.scale === '100-500人'
              ? [100, 500]
              : [500, Infinity];

    const facetedTownCounts: Record<string, number> = {};
    const facetedIndustryCounts: Record<string, number> = {};
    const result: typeof allCompanies = [];

    for (const c of allCompanies) {
        if (hasScale && (c.employees < scaleMin || c.employees >= scaleMax)) {
            continue;
        }
        if (hasShortage) {
            const shortageRate = c.employees > 0 ? (c.shortage / c.employees) * 100 : 0;
            if (params.shortage === '轻度 (<5%)' && shortageRate >= 5) continue;
            if (params.shortage === '中度 (5-15%)' && (shortageRate < 5 || shortageRate >= 15)) {
                continue;
            }
            if (params.shortage === '严重 (>15%)' && shortageRate < 15) continue;
        }
        if (kw && !(c.name || '').toLowerCase().includes(kw)) {
            continue;
        }

        const townBucket = majorTownSet
            ? !c.town || c.town === '其他' || !majorTownSet.has(c.town)
                ? '其他'
                : c.town
            : c.town || '其他';

        const passInd = !hasIndustry || c.industry === params.industry;
        const passTown =
            !hasTown ||
            (params.town === '其他' && majorTownSet
                ? townBucket === '其他'
                : (c.town || '其他') === params.town);

        if (passInd) {
            facetedTownCounts[townBucket] = (facetedTownCounts[townBucket] || 0) + 1;
        }
        if (passTown && c.industry) {
            facetedIndustryCounts[c.industry] = (facetedIndustryCounts[c.industry] || 0) + 1;
        }
        if (passInd && passTown) {
            result.push(c);
        }
    }

    const totalCompanies = result.length;
    const totalEmployees = result.reduce((sum, c) => sum + (c.employees || 0), 0);
    const totalShortage = result.reduce((sum, c) => sum + (c.shortage || 0), 0);
    const avgTurnover =
        totalCompanies > 0
            ? result.reduce((sum, c) => sum + (c.turnoverRate || 0), 0) / totalCompanies
            : 0;

    const validSortKeys = new Set([
        'name',
        'industry',
        'town',
        'employees',
        'shortage',
        'turnoverRate',
    ]);
    if (params.sortKey && validSortKeys.has(params.sortKey) && params.sortDirection) {
        const key = params.sortKey as keyof (typeof result)[number];
        const dir = params.sortDirection;
        result.sort((a, b) => {
            const aVal = a[key];
            const bVal = b[key];
            if (typeof aVal === 'number' && typeof bVal === 'number') {
                return dir === 'asc' ? aVal - bVal : bVal - aVal;
            }
            return dir === 'asc'
                ? String(aVal ?? '').localeCompare(String(bVal ?? ''), 'zh-CN')
                : String(bVal ?? '').localeCompare(String(aVal ?? ''), 'zh-CN');
        });
    }

    const totalPages = Math.max(1, Math.ceil(totalCompanies / safePageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const start = (safePage - 1) * safePageSize;

    const items = result.slice(start, start + safePageSize).map((c) => ({
        name: c.name,
        industry: c.industry,
        town: c.town,
        employees: c.employees,
        shortage: c.shortage,
        turnoverRate: c.turnoverRate,
    }));

    return {
        items,
        page: safePage,
        pageSize: safePageSize,
        totalCompanies,
        totalPages,
        summary: {
            totalCompanies,
            totalEmployees,
            totalShortage,
            avgTurnover,
        },
        facetedTownCounts,
        facetedIndustryCounts,
    };
}
// ============================================================================
// MULTI-YEAR TREND ANALYSIS FUNCTIONS (Phase 2)
// ============================================================================

interface MultiYearTrendPoint {
    month: string; // YYYY-MM format
    monthLabel: string; // Display format: 2025年1月
    employees: number;
    shortage: number;
    recruited: number;
    resigned: number;
}

interface YearMetrics {
    avgEmployees: number;
    totalRecruited: number;
    totalResigned: number;
    avgShortage: number;
    growthRate: number | null; // % growth from previous year
}

interface YearOverYearData {
    [year: string]: YearMetrics;
}

/**
 * Get aggregated monthly trend data across all years
 * Returns chronologically sorted data points with year-aware labels
 */
export async function getMultiYearTrendData(
    filters?: { industry?: string; town?: string }
): Promise<MultiYearTrendPoint[]> {
    return withDerivedCache(`multiYearTrend:${stableFilterKey(filters)}`, () =>
        _getMultiYearTrendData(filters)
    );
}

async function _getMultiYearTrendData(
    filters?: { industry?: string; town?: string }
): Promise<MultiYearTrendPoint[]> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    const filteredData = applyFilters(allData, filters);

    // Group by YYYY-MM
    const monthlyAggregates = new Map<string, MultiYearTrendPoint>();

    filteredData.forEach((row: any) => {
        const yearMonth = row.report_month.substring(0, 7); // YYYY-MM
        const year = parseYearStr(row.report_month);
        const month = parseMonthNum(row.report_month);
        const monthLabel = `${year}年${month}月`;

        if (!monthlyAggregates.has(yearMonth)) {
            monthlyAggregates.set(yearMonth, {
                month: yearMonth,
                monthLabel: monthLabel,
                employees: 0,
                shortage: 0,
                recruited: 0,
                resigned: 0
            });
        }

        const aggregate = monthlyAggregates.get(yearMonth)!;
        aggregate.employees += row.employees_total || 0;
        aggregate.shortage += row.shortage_total || 0;
        aggregate.recruited += row.recruited_new || 0;
        aggregate.resigned += row.resigned_total || 0;
    });

    // Sort chronologically and return
    return Array.from(monthlyAggregates.values()).sort((a, b) => a.month.localeCompare(b.month));
}

// ============================================================================
// GEOGRAPHY ANALYSIS FUNCTIONS (Phase 3)
// ============================================================================

export interface TownStat {
    name: string;
    totalEmployees: number;
    shortageCount: number;
    shortageRate: number;
    topIndustry: string;
    turnoverRate: number;
    companyCount: number;
    talentStructure: {
        general: number;
        tech: number;
        mgmt: number;
    };
}

export async function getTownStats(filters?: { industry?: string }): Promise<TownStat[]> {
    return withDerivedCache(`townStats:${stableFilterKey(filters)}`, () => _getTownStats(filters));
}

async function _getTownStats(filters?: { industry?: string }): Promise<TownStat[]> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    // Filter by industry if provided (ignoring town filter as we want to see all towns)
    const filteredData = applyFilters(allData, filters);

    if (filteredData.length === 0) return [];

    // Latest validated month snapshot (>= 90% reporting threshold)
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, uniqueCompanyIds.size);
    if (!validMonthInfo) return [];
    const latestMonth = validMonthInfo.month;
    const currentData = filteredData.filter(d => d.report_month === latestMonth);

    // Group by Town
    const townGroups = new Map<string, {
        employees: number;
        shortage: number;
        recruited: number;
        resigned: number;
        companies: any[];
        talent: { general: number; tech: number; mgmt: number; };
    }>();

    currentData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const town = comp?.town || '未知';

        if (!townGroups.has(town)) {
            townGroups.set(town, {
                employees: 0,
                shortage: 0,
                recruited: 0,
                resigned: 0,
                companies: [],
                talent: { general: 0, tech: 0, mgmt: 0 }
            });
        }

        const group = townGroups.get(town)!;
        group.employees += (row.employees_total || 0);
        group.shortage += (row.shortage_total || 0);
        group.recruited += (row.recruited_new || 0);
        group.resigned += (row.resigned_total || 0);

        // Aggregate talent structure
        const detail = typeof row.shortage_detail === 'string'
            ? JSON.parse(row.shortage_detail)
            : (row.shortage_detail || {});

        group.talent.general += Number(detail.general) || 0;
        group.talent.tech += Number(detail.tech) || 0;
        group.talent.mgmt += Number(detail.mgmt) || Number(detail.management) || Number(detail.sales) || 0;

        group.companies.push(row);
    });

    // Aggregate Top 10 towns, rest into "其他乡镇"
    const allTownStats = Array.from(townGroups.entries()).map(([name, group]) => {
        // Find Top Industry
        const indCounts = new Map<string, number>();
        group.companies.forEach(row => {
            const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
            const ind = comp?.industry || '其他';
            indCounts.set(ind, (indCounts.get(ind) || 0) + (row.employees_total || 0));
        });
        const topIndustry = Array.from(indCounts.entries())
            .sort((a, b) => b[1] - a[1])[0]?.[0] || '综合';

        return {
            name,
            totalEmployees: group.employees,
            shortageCount: group.shortage,
            recruitedCount: group.recruited,
            resignedCount: group.resigned,
            topIndustry,
            shortageRate: group.employees > 0 ? parseFloat(((group.shortage / group.employees) * 100).toFixed(2)) : 0,
            turnoverRate: group.employees > 0 ? parseFloat(((group.resigned / group.employees) * 100).toFixed(1)) : 0,
            companyCount: group.companies.length,
            talentStructure: group.talent
        };
    }).sort((a, b) => b.totalEmployees - a.totalEmployees);

    const top10 = allTownStats.slice(0, 10);
    const others = allTownStats.slice(10);

    const result = [...top10];

    if (others.length > 0) {
        // Aggregate others
        const otherGroup = {
            name: '其他乡镇',
            totalEmployees: 0,
            shortageCount: 0,
            recruitedCount: 0,
            resignedCount: 0,
            companyCount: 0,
            talentStructure: { general: 0, tech: 0, mgmt: 0 }
        };

        others.forEach(o => {
            otherGroup.totalEmployees += o.totalEmployees;
            otherGroup.shortageCount += o.shortageCount;
            otherGroup.recruitedCount += o.recruitedCount;
            otherGroup.resignedCount += o.resignedCount;
            otherGroup.companyCount += o.companyCount;
            otherGroup.talentStructure.general += o.talentStructure.general;
            otherGroup.talentStructure.tech += o.talentStructure.tech;
            otherGroup.talentStructure.mgmt += o.talentStructure.mgmt;
        });

        result.push({
            ...otherGroup,
            topIndustry: '混合',
            shortageRate: otherGroup.totalEmployees > 0 ? parseFloat(((otherGroup.shortageCount / otherGroup.totalEmployees) * 100).toFixed(2)) : 0,
            turnoverRate: otherGroup.totalEmployees > 0 ? parseFloat(((otherGroup.resignedCount / otherGroup.totalEmployees) * 100).toFixed(1)) : 0,
        } as any);
    }

    return result;
}

// ===== Industry Stats (Phase 4) =====
export interface IndustryStat {
    name: string;
    totalEmployees: number;
    shortageCount: number;
    shortageRate: number;
    topTown: string;
    turnoverRate: number;
    companyCount: number;
    avgEmployeesPerCompany: number;
    talentStructure: {
        general: number;
        tech: number;
        mgmt: number;
    };
    plannedRecruitment: number;
    salaryGeneralAvg: number;
    salaryTechAvg: number;
    salaryMgmtAvg: number;
    salarySampleCount: number;
}

export async function getIndustryStats(filters?: { town?: string }): Promise<IndustryStat[]> {
    return withDerivedCache(`industryStats:${stableFilterKey(filters)}`, () => _getIndustryStats(filters));
}

async function _getIndustryStats(filters?: { town?: string }): Promise<IndustryStat[]> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    const filteredData = applyFilters(allData, filters);

    if (filteredData.length === 0) return [];

    // Latest validated month snapshot (>= 90% reporting threshold)
    const uniqueCompanyIds = new Set(filteredData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(allData, filteredData, uniqueCompanyIds.size);
    if (!validMonthInfo) return [];
    const latestMonth = validMonthInfo.month;
    const currentData = filteredData.filter(d => d.report_month === latestMonth);

    // Group by Industry
    const industryGroups = new Map<string, {
        employees: number;
        shortage: number;
        recruited: number;
        resigned: number;
        plannedRecruitment: number;
        salaryGeneralSum: number;
        salaryGeneralCount: number;
        salaryTechSum: number;
        salaryTechCount: number;
        salaryMgmtSum: number;
        salaryMgmtCount: number;
        salarySampleCount: number;
        companies: any[];
        talent: { general: number; tech: number; mgmt: number; };
    }>();

    currentData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const industry = comp?.industry || '其他';

        if (!industryGroups.has(industry)) {
            industryGroups.set(industry, {
                employees: 0,
                shortage: 0,
                recruited: 0,
                resigned: 0,
                plannedRecruitment: 0,
                salaryGeneralSum: 0,
                salaryGeneralCount: 0,
                salaryTechSum: 0,
                salaryTechCount: 0,
                salaryMgmtSum: 0,
                salaryMgmtCount: 0,
                salarySampleCount: 0,
                companies: [],
                talent: { general: 0, tech: 0, mgmt: 0 }
            });
        }

        const group = industryGroups.get(industry)!;
        group.employees += (row.employees_total || 0);
        group.shortage += (row.shortage_total || 0);
        group.recruited += (row.recruited_new || 0);
        group.resigned += (row.resigned_total || 0);
        group.plannedRecruitment += (Number(row.planned_recruitment) || 0);

        // 严格剔除 <= 0 或未填样本，避免拉低真实市场均价
        const sGeneral = Number(row.salary_general) || 0;
        const sTech = Number(row.salary_tech) || 0;
        const sMgmt = Number(row.salary_mgmt) || 0;
        if (sGeneral > 0) {
            group.salaryGeneralSum += sGeneral;
            group.salaryGeneralCount += 1;
        }
        if (sTech > 0) {
            group.salaryTechSum += sTech;
            group.salaryTechCount += 1;
        }
        if (sMgmt > 0) {
            group.salaryMgmtSum += sMgmt;
            group.salaryMgmtCount += 1;
        }
        if (sGeneral > 0 || sTech > 0 || sMgmt > 0) {
            group.salarySampleCount += 1;
        }

        // Aggregate talent structure
        const detail = typeof row.shortage_detail === 'string'
            ? JSON.parse(row.shortage_detail)
            : (row.shortage_detail || {});

        group.talent.general += Number(detail.general) || 0;
        group.talent.tech += Number(detail.tech) || 0;
        group.talent.mgmt += Number(detail.mgmt) || Number(detail.management) || Number(detail.sales) || 0;

        group.companies.push(row);
    });

    const stats: IndustryStat[] = [];

    industryGroups.forEach((group, industry) => {
        if (industry === '未知') return;

        // Find Top Town in this industry
        const townCounts = new Map<string, number>();
        group.companies.forEach(row => {
            const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
            const town = comp?.town || '未知';
            townCounts.set(town, (townCounts.get(town) || 0) + (row.employees_total || 0));
        });

        const topTown = Array.from(townCounts.entries())
            .sort((a, b) => b[1] - a[1])[0]?.[0] || '综合';

        const turnoverRate = group.employees > 0 ? (group.resigned / group.employees) * 100 : 0;
        const shortageRate = (group.employees + group.shortage) > 0
            ? (group.shortage / (group.employees + group.shortage)) * 100
            : 0;
        const avgEmployees = group.companies.length > 0 ? group.employees / group.companies.length : 0;

        stats.push({
            name: industry,
            totalEmployees: group.employees,
            shortageCount: group.shortage,
            shortageRate: parseFloat(shortageRate.toFixed(2)),
            topTown: topTown,
            turnoverRate: parseFloat(turnoverRate.toFixed(2)),
            companyCount: group.companies.length,
            avgEmployeesPerCompany: parseFloat(avgEmployees.toFixed(0)),
            talentStructure: group.talent,
            plannedRecruitment: group.plannedRecruitment,
            salaryGeneralAvg: group.salaryGeneralCount > 0 ? Math.round(group.salaryGeneralSum / group.salaryGeneralCount) : 0,
            salaryTechAvg: group.salaryTechCount > 0 ? Math.round(group.salaryTechSum / group.salaryTechCount) : 0,
            salaryMgmtAvg: group.salaryMgmtCount > 0 ? Math.round(group.salaryMgmtSum / group.salaryMgmtCount) : 0,
            salarySampleCount: group.salarySampleCount,
        });
    });

    return sortByIndustryPolicy(stats);
}

// ===== Industry Detail (Phase 4 - Modal) =====
export interface IndustryMonthlyPoint {
    month: string;       // e.g. "2025-01"
    monthLabel: string;  // e.g. "1月"
    employees: number;
    recruited: number;
    resigned: number;
    shortage: number;
}

export interface IndustryTopCompany {
    name: string;
    avgEmployees: number;
    totalRecruited: number;
    totalResigned: number;
    currentShortage: number;
    talentStructure: {
        general: number;
        tech: number;
        mgmt: number;
    };
}

export interface IndustryTownDistribution {
    town: string;
    avgEmployees: number;
}

export interface IndustryDetailResponse {
    name: string;
    companyCount: number;
    avgMonthlyEmployees: number;
    yearGrowthRate: number;  // %
    totalRecruited: number;
    totalResigned: number;
    netGrowth: number;
    monthlyTrend: IndustryMonthlyPoint[];
    topCompanies: IndustryTopCompany[];
    townDistribution: IndustryTownDistribution[];
    talentStructure: {
        general: number;
        tech: number;
        mgmt: number;
    };
}

export async function getIndustryDetail(industryName: string): Promise<IndustryDetailResponse> {
    return withDerivedCache(`industryDetail:${industryName}`, () => _getIndustryDetail(industryName));
}

async function _getIndustryDetail(industryName: string): Promise<IndustryDetailResponse> {
    const allData = filterToValidatedMonths(await fetchAllRawData());

    // Use in-memory inverted index byIndustry when available
    let industryData: any[];
    if (allData === _memoryCache.data && _memoryCache.indexes) {
        const bucket = _memoryCache.indexes.byIndustry.get(industryName);
        if (!bucket || bucket.length === 0) {
            industryData = [];
        } else if (industryName === '其他') {
            industryData = bucket.filter((row: any) => unwrapCompany(row).industry === industryName);
        } else {
            industryData = bucket.slice();
        }
    } else {
        industryData = allData.filter((row: any) => {
            const comp = unwrapCompany(row);
            return comp?.industry === industryName;
        });
    }

    if (industryData.length === 0) {
        return {
            name: industryName, companyCount: 0, avgMonthlyEmployees: 0,
            yearGrowthRate: 0, totalRecruited: 0, totalResigned: 0, netGrowth: 0,
            monthlyTrend: [], topCompanies: [], townDistribution: [],
            talentStructure: { general: 0, tech: 0, mgmt: 0 }
        };
    }

    // Group by month
    const monthMap = new Map<string, { employees: number; recruited: number; resigned: number; shortage: number }>();
    const companyMonthlyData = new Map<string, { months: number; totalEmployees: number; totalRecruited: number; totalResigned: number; latestShortage: number }>();
    const townMonthlyData = new Map<string, { months: Set<string>; totalEmployees: number }>();

    // To calculate talent structure, we need the latest record for each company in this industry
    const companyLatestRecordsMap = new Map<string, any>();
    // Sort by date ascending to ensure the map stores the latest record
    industryData.sort(compareMonthAsc);

    industryData.forEach((row: any) => {
        const month = row.report_month?.substring(0, 7) || '';
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const compName = comp?.name || '未知';
        const town = comp?.town || '未知';

        // Monthly aggregation
        if (!monthMap.has(month)) {
            monthMap.set(month, { employees: 0, recruited: 0, resigned: 0, shortage: 0 });
        }
        const mData = monthMap.get(month)!;
        mData.employees += (row.employees_total || 0);
        mData.recruited += (row.recruited_new || 0);
        mData.resigned += (row.resigned_total || 0);
        mData.shortage += (row.shortage_total || 0);

        // Company aggregation
        if (!companyMonthlyData.has(compName)) {
            companyMonthlyData.set(compName, { months: 0, totalEmployees: 0, totalRecruited: 0, totalResigned: 0, latestShortage: 0 });
        }
        const cData = companyMonthlyData.get(compName)!;
        cData.months += 1;
        cData.totalEmployees += (row.employees_total || 0);
        cData.totalRecruited += (row.recruited_new || 0);
        cData.totalResigned += (row.resigned_total || 0);
        cData.latestShortage = (row.shortage_total || 0); // Will be latest since data is sorted

        // Town aggregation
        if (town !== '未知') {
            if (!townMonthlyData.has(town)) {
                townMonthlyData.set(town, { months: new Set(), totalEmployees: 0 });
            }
            const tData = townMonthlyData.get(town)!;
            tData.months.add(month);
            tData.totalEmployees += (row.employees_total || 0);
        }

        // Store latest record for each company for talent structure calculation
        companyLatestRecordsMap.set(compName, row);
    });

    // Calculate talent structure from the latest records of companies in this industry
    const talentStructure = { general: 0, tech: 0, mgmt: 0 };
    Array.from(companyLatestRecordsMap.values()).forEach((row: any) => {
        const detail = typeof row.shortage_detail === 'string'
            ? JSON.parse(row.shortage_detail)
            : (row.shortage_detail || {});

        talentStructure.general += Number(detail.general) || 0;
        talentStructure.tech += Number(detail.tech) || 0;
        talentStructure.mgmt += Number(detail.mgmt) || Number(detail.management) || Number(detail.sales) || 0;
    });


    // Monthly trend sorted by month
    const monthlyTrend: IndustryMonthlyPoint[] = Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, data]) => ({
            month,
            monthLabel: parseInt(month.split('-')[1]) + '月',
            ...data,
        }));

    // Only keep latest 12 months for display
    const recentTrend = monthlyTrend.slice(-12);

    // Calculate KPIs
    const totalMonths = monthlyTrend.length;
    const totalEmployeesAllMonths = monthlyTrend.reduce((s, m) => s + m.employees, 0);
    const avgMonthlyEmployees = totalMonths > 0 ? Math.round(totalEmployeesAllMonths / totalMonths) : 0;

    const firstMonth = monthlyTrend[0]?.employees || 0;
    const lastMonth = monthlyTrend[monthlyTrend.length - 1]?.employees || 0;
    const yearGrowthRate = firstMonth > 0 ? parseFloat(((lastMonth - firstMonth) / firstMonth * 100).toFixed(1)) : 0;

    const totalRecruited = monthlyTrend.reduce((s, m) => s + m.recruited, 0);
    const totalResigned = monthlyTrend.reduce((s, m) => s + m.resigned, 0);
    const netGrowth = totalRecruited - totalResigned;

    // Top companies by avg employees
    const topCompanies: IndustryTopCompany[] = Array.from(companyMonthlyData.entries())
        .map(([name, data]) => ({
            name,
            avgEmployees: Math.round(data.totalEmployees / data.months),
            totalRecruited: data.totalRecruited,
            totalResigned: data.totalResigned,
            currentShortage: data.latestShortage,
            talentStructure: (() => {
                const row = companyLatestRecordsMap.get(name);
                const detail = typeof row?.shortage_detail === 'string'
                    ? JSON.parse(row.shortage_detail)
                    : (row?.shortage_detail || {});
                return {
                    general: Number(detail.general) || 0,
                    tech: Number(detail.tech) || 0,
                    mgmt: Number(detail.mgmt) || Number(detail.management) || Number(detail.sales) || 0
                };
            })()
        }))
        .sort((a, b) => b.avgEmployees - a.avgEmployees)
        .slice(0, 5);

    // Town distribution
    const townDistribution: IndustryTownDistribution[] = Array.from(townMonthlyData.entries())
        .map(([town, data]) => ({
            town,
            avgEmployees: Math.round(data.totalEmployees / data.months.size),
        }))
        .sort((a, b) => b.avgEmployees - a.avgEmployees)
        .slice(0, 5);

    // Unique companies count
    const companyCount = companyMonthlyData.size;

    return {
        name: industryName,
        companyCount,
        avgMonthlyEmployees,
        yearGrowthRate,
        totalRecruited,
        totalResigned,
        netGrowth,
        monthlyTrend: recentTrend,
        topCompanies,
        townDistribution,
        talentStructure
    };
}

// ===== Town Detail (Phase 4.5 - Town Modal) =====
export interface TownDetailResponse {
    name: string;
    companyCount: number;
    avgMonthlyEmployees: number;
    yearGrowthRate: number;
    totalRecruited: number;
    totalResigned: number;
    netGrowth: number;
    monthlyTrend: IndustryMonthlyPoint[]; // Reuse same point structure
    topCompanies: IndustryTopCompany[];   // Reuse same company structure
    industryDistribution: { industry: string; avgEmployees: number }[];
}

export async function getTownDetail(townName: string): Promise<TownDetailResponse> {
    return withDerivedCache(`townDetail:${townName}`, () => _getTownDetail(townName));
}

async function _getTownDetail(townName: string): Promise<TownDetailResponse> {
    const allData = filterToValidatedMonths(await fetchAllRawData());

    let townData: any[];

    if (townName === '其他乡镇') {
        // Special case: aggregate all towns NOT in top 10
        // First, find the top 10 towns by total employees
        const townTotals = new Map<string, number>();
        allData.forEach((row: any) => {
            const comp = unwrapCompany(row);
            const town = comp?.town || '未知';
            townTotals.set(town, (townTotals.get(town) || 0) + (row.employees_total || 0));
        });
        const top10Towns = new Set(
            Array.from(townTotals.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 10)
                .map(([name]) => name)
        );
        // Filter to all towns NOT in top 10
        townData = allData.filter((row: any) => {
            const comp = unwrapCompany(row);
            const town = comp?.town || '未知';
            return !top10Towns.has(town);
        });
    } else if (allData === _memoryCache.data && _memoryCache.indexes) {
        // Use in-memory inverted index byTown
        const bucket = _memoryCache.indexes.byTown.get(townName);
        if (!bucket || bucket.length === 0) {
            townData = [];
        } else if (townName === '其他') {
            townData = bucket.filter((row: any) => unwrapCompany(row).town === townName);
        } else {
            townData = bucket.slice();
        }
    } else {
        // Normal case: filter to specific town
        townData = allData.filter((row: any) => {
            const comp = unwrapCompany(row);
            return comp?.town === townName;
        });
    }

    if (townData.length === 0) {
        return {
            name: townName, companyCount: 0, avgMonthlyEmployees: 0,
            yearGrowthRate: 0, totalRecruited: 0, totalResigned: 0, netGrowth: 0,
            monthlyTrend: [], topCompanies: [], industryDistribution: []
        };
    }

    // Group by month
    const monthMap = new Map<string, { employees: number; recruited: number; resigned: number; shortage: number }>();
    const companyMonthlyData = new Map<string, { months: number; totalEmployees: number; totalRecruited: number; totalResigned: number; lastShortage: number }>();
    const industryMonthlyData = new Map<string, { months: Set<string>; totalEmployees: number }>();
    const companyLatestRecordsMap = new Map<string, any>();

    // Sort by date ascending
    townData.sort(compareMonthAsc);

    townData.forEach((row: any) => {
        const month = row.report_month?.substring(0, 7) || '';
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const compName = comp?.name || '未知';
        const industry = comp?.industry || '其他';

        // Monthly aggregation
        if (!monthMap.has(month)) {
            monthMap.set(month, { employees: 0, recruited: 0, resigned: 0, shortage: 0 });
        }
        const mData = monthMap.get(month)!;
        mData.employees += (row.employees_total || 0);
        mData.recruited += (row.recruited_new || 0);
        mData.resigned += (row.resigned_total || 0);
        mData.shortage += (row.shortage_total || 0);

        // Company aggregation
        if (!companyMonthlyData.has(compName)) {
            companyMonthlyData.set(compName, { months: 0, totalEmployees: 0, totalRecruited: 0, totalResigned: 0, lastShortage: 0 });
        }
        const cData = companyMonthlyData.get(compName)!;
        cData.months += 1;
        cData.totalEmployees += (row.employees_total || 0);
        cData.totalRecruited += (row.recruited_new || 0);
        cData.totalResigned += (row.resigned_total || 0);
        cData.lastShortage = (row.shortage_total || 0);
        companyLatestRecordsMap.set(compName, row); // Store latest record for each company for talent structure calculation

        // Industry aggregation
        if (!industryMonthlyData.has(industry)) {
            industryMonthlyData.set(industry, { months: new Set(), totalEmployees: 0 });
        }
        const iData = industryMonthlyData.get(industry)!;
        iData.months.add(month);
        iData.totalEmployees += (row.employees_total || 0);
    });

    // Monthly Trend
    const monthlyTrend = Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, data]) => ({
            month,
            monthLabel: parseInt(month.split('-')[1]) + '月',
            ...data
        }));

    // Only keep latest 12 months for display
    const recentTrend = monthlyTrend.slice(-12);

    // KPIs
    const totalMonths = monthlyTrend.length;
    const totalEmployeesAllMonths = monthlyTrend.reduce((s, m) => s + m.employees, 0);
    const avgMonthlyEmployees = totalMonths > 0 ? Math.round(totalEmployeesAllMonths / totalMonths) : 0;

    const firstMonth = monthlyTrend[0]?.employees || 0;
    const lastMonth = monthlyTrend[monthlyTrend.length - 1]?.employees || 0;
    const yearGrowthRate = firstMonth > 0 ? parseFloat(((lastMonth - firstMonth) / firstMonth * 100).toFixed(1)) : 0;

    const totalRecruited = monthlyTrend.reduce((s, m) => s + m.recruited, 0);
    const totalResigned = monthlyTrend.reduce((s, m) => s + m.resigned, 0);
    const netGrowth = totalRecruited - totalResigned;

    const companyCount = companyMonthlyData.size;

    // Top Companies
    const topCompanies = Array.from(companyMonthlyData.entries())
        .map(([name, data]) => ({
            name,
            avgEmployees: Math.round(data.totalEmployees / data.months),
            totalRecruited: data.totalRecruited,
            totalResigned: data.totalResigned,
            currentShortage: data.lastShortage,
            talentStructure: (() => {
                const row = companyLatestRecordsMap.get(name);
                const detail = typeof row?.shortage_detail === 'string'
                    ? JSON.parse(row.shortage_detail)
                    : (row?.shortage_detail || {});
                return {
                    general: Number(detail.general) || 0,
                    tech: Number(detail.tech) || 0,
                    mgmt: Number(detail.mgmt) || Number(detail.management) || Number(detail.sales) || 0
                };
            })()
        }))
        .sort((a, b) => b.avgEmployees - a.avgEmployees)
        .slice(0, 5);

    // Industry Distribution
    const industryDistribution = Array.from(industryMonthlyData.entries())
        .map(([industry, data]) => ({
            industry,
            avgEmployees: Math.round(data.totalEmployees / data.months.size)
        }))
        .sort((a, b) => b.avgEmployees - a.avgEmployees)
        .slice(0, 5);

    return {
        name: townName,
        companyCount,
        avgMonthlyEmployees,
        yearGrowthRate,
        totalRecruited,
        totalResigned: totalResigned,
        netGrowth,
        monthlyTrend: recentTrend,
        topCompanies,
        industryDistribution
    };
}

// Output interface for company history
export interface CompanyHistoryRecord {
    report_month: string;
    employees_total: number;
    recruited_new: number;
    resigned_total: number;
    shortage_total: number;
}

/**
 * Get full history for a specific company
 */
export interface CompanyHistoryResponse {
    info: {
        id: string;
        name: string;
        industry: string;
        town: string;
        contact_person: string | null;
        contact_phone: string | null;
        manager_id?: string | null;
        canRevealPhone?: boolean;
    } | null;
    history: CompanyHistoryRecord[];
}


// Helper for PG fetch
async function _fetchCompanyHistoryViaPostgres(companyName: string): Promise<CompanyHistoryResponse> {
    const pool = getPgPool();
    if (!pool) throw new Error('PG pool not available');

    // 1. Get Company Info
    const companyRes = await pool.query(
        'SELECT id, name, industry, town, contact_person, contact_phone, manager_id FROM companies WHERE name = $1 LIMIT 1',
        [companyName]
    );

    if (companyRes.rows.length === 0) {
        return { info: null, history: [] };
    }

    const company = companyRes.rows[0];

    // 2. Get History Records (lean columns matching CompanyHistoryRecord)
    const reportsRes = await pool.query(
        'SELECT report_month, employees_total, recruited_new, resigned_total, shortage_total FROM monthly_reports WHERE company_id = $1 ORDER BY report_month ASC',
        [company.id]
    );

    // Normalize Dates
    const history = reportsRes.rows.map(row => {
        const report_month = normalizeDateOnly(row.report_month);
        return {
            report_month,
            employees_total: row.employees_total || 0,
            recruited_new: row.recruited_new || 0,
            resigned_total: row.resigned_total || 0,
            shortage_total: row.shortage_total || 0,
        };
    });

    return {
        info: {
            id: company.id,
            name: company.name,
            industry: company.industry || '未知',
            town: company.town || '未知',
            contact_person: company.contact_person,
            contact_phone: company.contact_phone,
            manager_id: company.manager_id ?? null
        },
        history
    };
}

export async function getCompanyHistory(companyName: string): Promise<CompanyHistoryResponse> {
    console.log(`[getCompanyHistory] Called for: "${companyName}"`);

    // Try PostgreSQL first if configured
    if (process.env.DATABASE_URL) {
        console.log('[getCompanyHistory] Using PostgreSQL connection');
        try {
            const result = await _fetchCompanyHistoryViaPostgres(companyName);
            console.log(`[getCompanyHistory] PG Result - Info: ${!!result.info}, History: ${result.history.length}`);
            return result;
        } catch (error) {
            console.error('[getCompanyHistory] PG Error:', error);
            // Fallback to Supabase? Usually if DATABASE_URL is set we don't want fallback unless strictly configured.
            // But let's assume if PG fails we might want to try Supabase if configured.
            // For now, let's stick to the pattern: if URL set, use PG.
            return { info: null, history: [] };
        }
    } else {
        console.warn('[getCompanyHistory] DATABASE_URL not set, falling back to Supabase');
    }

    // Fallback to Supabase SDK matching original logic
    // 1. Get Company Info
    const { data: companies, error: companyError } = await supabase
        .from('companies')
        .select('id, name, industry, town, contact_person, contact_phone, manager_id')
        .eq('name', companyName)
        .limit(1);

    if (companyError || !companies || companies.length === 0) {
        console.error('Company fetch error:', companyError);
        return { info: null, history: [] };
    }

    const company = companies[0];

    // 2. Get History Records directly
    const { data: reports, error: reportsError } = await supabase
        .from('monthly_reports')
        .select('*')
        .eq('company_id', company.id)
        .order('report_month', { ascending: true });

    if (reportsError) {
        console.error('Reports fetch error:', reportsError);
        return { info: null, history: [] };
    }

    const companyInfo = {
        id: company.id,
        name: company.name,
        industry: company.industry || '未知',
        town: company.town || '未知',
        contact_person: company.contact_person,
        contact_phone: company.contact_phone,
        manager_id: company.manager_id ?? null
    };

    const history = (reports || [])
        .map((row: any) => ({
            report_month: row.report_month,
            employees_total: row.employees_total || 0,
            recruited_new: row.recruited_new || 0,
            resigned_total: row.resigned_total || 0,
            shortage_total: row.shortage_total || 0,
        }))
        // Ensure sorted by date just in case
        .sort((a: any, b: any) => new Date(a.report_month).getTime() - new Date(b.report_month).getTime());

    return { info: companyInfo, history };
}

/**
 * Get company basic info for Modal initialization
 * This returns minimal data - the Modal will fetch full history itself
 */
export async function getCompanyInfo(companyName: string) {
    if (process.env.DATABASE_URL) {
        const pool = getPgPool();
        if (!pool) return null;
        const res = await pool.query(
            'SELECT id, name, industry, town, contact_person, contact_phone, manager_id FROM companies WHERE name = $1 LIMIT 1',
            [companyName]
        );
        if (res.rows.length === 0) return null;
        return {
            info: res.rows[0],
            history: [],
            stats: undefined,
        };
    }

    const { data: companies } = await supabase
        .from('companies')
        .select('id, name, industry, town, contact_person, contact_phone, manager_id')
        .eq('name', companyName)
        .limit(1);

    if (!companies || companies.length === 0) return null;

    return {
        info: companies[0],
        history: [], // Not needed, Modal fetches its own
        stats: undefined // Not needed, Modal calculates its own
    };
}

/**
 * Get year-over-year comparison metrics
 * Calculates annual aggregates and growth rates
 */
export async function getYearOverYearComparison(
    filters?: { industry?: string; town?: string }
): Promise<YearOverYearData> {
    return withDerivedCache(`yoy:${stableFilterKey(filters)}`, () =>
        _getYearOverYearComparison(filters)
    );
}

async function _getYearOverYearComparison(
    filters?: { industry?: string; town?: string }
): Promise<YearOverYearData> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    const filteredData = applyFilters(allData, filters);

    // Group by year
    const yearlyData = new Map<string, {
        employeeSamples: number[];
        shortageSamples: number[];
        recruited: number;
        resigned: number;
    }>();

    filteredData.forEach((row: any) => {
        const year = row.report_month.substring(0, 4);

        if (!yearlyData.has(year)) {
            yearlyData.set(year, {
                employeeSamples: [],
                shortageSamples: [],
                recruited: 0,
                resigned: 0
            });
        }

        const yearData = yearlyData.get(year)!;
        yearData.employeeSamples.push(row.employees_total || 0);
        yearData.shortageSamples.push(row.shortage_total || 0);
        yearData.recruited += row.recruited_new || 0;
        yearData.resigned += row.resigned_total || 0;
    });

    // Calculate metrics for each year
    const result: YearOverYearData = {};
    const years = Array.from(yearlyData.keys()).sort();

    years.forEach((year, index) => {
        const data = yearlyData.get(year)!;

        // Average employees and shortage across all monthly samples
        const avgEmployees = data.employeeSamples.reduce((sum, val) => sum + val, 0) / data.employeeSamples.length;
        const avgShortage = data.shortageSamples.reduce((sum, val) => sum + val, 0) / data.shortageSamples.length;

        // Calculate growth rate compared to previous year
        let growthRate: number | null = null;
        if (index > 0) {
            const prevYear = years[index - 1];
            const prevAvgEmployees = result[prevYear].avgEmployees;
            if (prevAvgEmployees > 0) {
                growthRate = ((avgEmployees - prevAvgEmployees) / prevAvgEmployees) * 100;
            }
        }

        result[year] = {
            avgEmployees: Math.round(avgEmployees),
            totalRecruited: data.recruited,
            totalResigned: data.resigned,
            avgShortage: Math.round(avgShortage),
            growthRate: growthRate !== null ? Math.round(growthRate * 10) / 10 : null
        };
    });

    return result;
}

// Output interface for getQuarterlyBreakdown
interface QuarterlyData {
    year: string;
    quarter: string;
    employees: number;
    recruited: number;
    resigned: number;
    shortage: number; // Added shortage
}

/**
 * Get quarterly breakdown with shortage data
 */
export async function getQuarterlyBreakdown(
    filters?: { industry?: string; town?: string }
): Promise<QuarterlyData[]> {
    return withDerivedCache(`quarterly:${stableFilterKey(filters)}`, () =>
        _getQuarterlyBreakdown(filters)
    );
}

async function _getQuarterlyBreakdown(
    filters?: { industry?: string; town?: string }
): Promise<QuarterlyData[]> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    const filteredData = applyFilters(allData, filters);

    const quarterlyData = new Map<string, {
        employees: number[];
        recruited: number;
        resigned: number;
        shortage: number[]; // Track shortage samples
    }>();

    filteredData.forEach((row: any) => {
        const year = parseYearStr(row.report_month);
        const month = parseMonthNum(row.report_month);
        const quarter = Math.ceil(month / 3);
        const key = `${year}-Q${quarter}`;

        if (!quarterlyData.has(key)) {
            quarterlyData.set(key, {
                employees: [],
                recruited: 0,
                resigned: 0,
                shortage: []
            });
        }

        const qData = quarterlyData.get(key)!;
        qData.employees.push(row.employees_total || 0);
        qData.shortage.push(row.shortage_total || 0);
        qData.recruited += row.recruited_new || 0;
        qData.resigned += row.resigned_total || 0;
    });

    return Array.from(quarterlyData.entries())
        .map(([key, data]) => {
            const [year, quarter] = key.split('-');
            return {
                year,
                quarter,
                employees: Math.round(data.employees.reduce((sum, val) => sum + val, 0) / (data.employees.length || 1)),
                shortage: Math.round(data.shortage.reduce((sum, val) => sum + val, 0) / (data.shortage.length || 1)),
                recruited: data.recruited,
                resigned: data.resigned
            };
        })
        .sort((a, b) => `${a.year}-${a.quarter}`.localeCompare(`${b.year}-${b.quarter}`));
}

/**
 * Get seasonal (monthly) averages across all years
 * Used for heatmaps and identifying seasonal patterns
 */
export async function getSeasonalStats(
    filters?: { industry?: string; town?: string }
): Promise<Array<{ month: number; avgRecruited: number; avgResigned: number; avgShortage: number; peakMonth?: boolean }>> {
    return withDerivedCache(`seasonal:${stableFilterKey(filters)}`, () =>
        _getSeasonalStats(filters)
    );
}

async function _getSeasonalStats(
    filters?: { industry?: string; town?: string }
): Promise<Array<{ month: number; avgRecruited: number; avgResigned: number; avgShortage: number; peakMonth?: boolean }>> {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    const filteredData = applyFilters(allData, filters);

    // Pass 1: Aggregate by YYYY-MM
    const yearMonthSums = new Map<string, { recruited: number; resigned: number; shortage: number }>();

    filteredData.forEach((row: any) => {
        const key = row.report_month.substring(0, 7); // YYYY-MM
        if (!yearMonthSums.has(key)) {
            yearMonthSums.set(key, { recruited: 0, resigned: 0, shortage: 0 });
        }
        const period = yearMonthSums.get(key)!;
        period.recruited += row.recruited_new || 0;
        period.resigned += row.resigned_total || 0;
        period.shortage += row.shortage_total || 0;
    });

    // Pass 2: Aggregate by Month (1-12)
    const seasonalSums = new Map<number, {
        recruitedSamples: number[],
        resignedSamples: number[],
        shortageSamples: number[]
    }>();

    for (let i = 1; i <= 12; i++) {
        seasonalSums.set(i, { recruitedSamples: [], resignedSamples: [], shortageSamples: [] });
    }

    yearMonthSums.forEach((data, yyyyMm) => {
        const month = parseInt(yyyyMm.split('-')[1]);
        const sData = seasonalSums.get(month)!;
        sData.recruitedSamples.push(data.recruited);
        sData.resignedSamples.push(data.resigned);
        sData.shortageSamples.push(data.shortage);
    });

    // Calculate averages
    return Array.from(seasonalSums.entries()).map(([month, data]) => {
        const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
        return {
            month,
            avgRecruited: avg(data.recruitedSamples),
            avgResigned: avg(data.resignedSamples),
            avgShortage: avg(data.shortageSamples)
        };
    }).sort((a, b) => a.month - b.month);
}

// ============================================================================
// REPORT GENERATION FUNCTIONS (Phase 5 - Official Report)
// ============================================================================

export async function getDetailedIndustryAnalysis() {
    return withDerivedCache('detailedIndustryAnalysis', () => _getDetailedIndustryAnalysis());
}

async function _getDetailedIndustryAnalysis() {
    const allData = filterToValidatedMonths(await fetchAllRawData());

    // 1. Define Categories and Mappings
    const CATEGORIES: Record<string, string[]> = {
        "一主": ["纺织服装"],
        "两新": ["生物医药化工", "电子信息"],
        "三支撑": ["装备制造", "新能源新材料", "农副产品深加工"]
    };

    // Helper to find category
    const getCategory = (industryName: string) => {
        if (!industryName) return "其他";
        for (const [cat, industries] of Object.entries(CATEGORIES)) {
            if (industries.some(ind => industryName.includes(ind))) return cat;
        }
        return "其他";
    };

    // 2. Group data by Industry (Normalized)
    const targetIndustries = [
        "纺织服装",
        "生物医药化工", "电子信息",
        "装备制造", "新能源新材料", "农副产品深加工"
    ];

    const industryGroups = new Map<string, any[]>();

    // Normalize industry names from DB
    const normalizeIndustry = (name: string) => {
        if (!name) return "其他";
        for (const target of targetIndustries) {
            if (name.includes(target)) return target;
        }
        return "其他";
    };

    allData.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const rawIndustry = comp?.industry || "其他";
        const normalized = normalizeIndustry(rawIndustry);

        if (!industryGroups.has(normalized)) {
            industryGroups.set(normalized, []);
        }
        industryGroups.get(normalized)!.push(row);
    });

    // 3. Aggregate Metrics for each Industry Group
    const result = targetIndustries.map(name => {
        const rows = industryGroups.get(name) || [];
        if (rows.length === 0) return null;

        // Category
        const category = getCategory(name);

        // Unique Companies
        const companies = new Set(rows.map((r: any) => r.company_id));
        const companyCount = companies.size;

        // Monthly Trends (Sum of employees per month)
        // Group rows by month
        const monthMap = new Map<string, number>();
        rows.forEach((r: any) => {
            monthMap.set(r.report_month, (monthMap.get(r.report_month) || 0) + (r.employees_total || 0));
        });

        // Sort months and take last 12
        const sortedMonths = Array.from(monthMap.keys()).sort();
        const last12Months = sortedMonths.slice(-12);
        const monthlyEmployees = last12Months.map(m => monthMap.get(m) || 0);

        // Calculate Average Employees (of the monthly totals)
        const avgEmployees = Math.round(monthlyEmployees.reduce((a, b) => a + b, 0) / (monthlyEmployees.length || 1));

        // Growth Rate (Last month vs First month of period)
        const firstMonthVal = monthlyEmployees[0] || 0;
        const lastMonthVal = monthlyEmployees[monthlyEmployees.length - 1] || 0;
        const netGrowth = lastMonthVal - firstMonthVal;
        const growthRate = firstMonthVal > 0 ? parseFloat(((netGrowth / firstMonthVal) * 100).toFixed(1)) : 0;

        // Total New Hires and Vacancy (Latest)
        // Detect latest available year from the data
        const uniqueMonths = Array.from(new Set(rows.map((r: any) => r.report_month))).sort();
        const latestDateStr = uniqueMonths[uniqueMonths.length - 1] || "";
        const targetYear = latestDateStr.substring(0, 4) || new Date().getFullYear().toString();

        const yearRows = rows.filter((r: any) => r.report_month.startsWith(targetYear));
        const totalNewHires = yearRows.reduce((sum: number, r: any) => sum + (r.recruited_new || 0), 0);

        // Detailed latest data for Top Companies
        const latestDate = sortedMonths[sortedMonths.length - 1];
        const latestRows = rows.filter((r: any) => r.report_month === latestDate);
        const totalVacancy = latestRows.reduce((sum: number, r: any) => sum + (r.shortage_total || 0), 0);

        // Top 5 Companies by dimensions
        const topCompanies = latestRows
            .sort((a: any, b: any) => (b.employees_total || 0) - (a.employees_total || 0))
            .slice(0, 5)
            .map((r: any) => {
                const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
                const compId = r.company_id;
                const compYearRows = yearRows.filter((yr: any) => yr.company_id === compId);
                const compNewHires = compYearRows.reduce((sum: number, x: any) => sum + (x.recruited_new || 0), 0);
                const compAttrition = compYearRows.reduce((sum: number, x: any) => sum + (x.resigned_total || 0), 0);

                return {
                    name: comp?.name || "未知",
                    avgEmployees: r.employees_total || 0, // Current employees
                    newHires: compNewHires,
                    attrition: compAttrition,
                    vacancy: r.shortage_total || 0
                };
            });

        // Top Towns distribution for this industry
        const townMap = new Map<string, number>();
        latestRows.forEach((r: any) => {
            const comp = Array.isArray(r.companies) ? r.companies[0] : r.companies;
            const t = comp?.town || "其他";
            townMap.set(t, (townMap.get(t) || 0) + (r.employees_total || 0));
        });
        const topTowns = Array.from(townMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name, employees]) => ({ name, employees }));

        return {
            category,
            name,
            companyCount,
            avgEmployees,
            growthRate,
            totalNewHires,
            netGrowth,
            totalVacancy,
            monthlyEmployees, // Array of numbers
            topCompanies,
            topTowns
        };
    }).filter(Boolean); // Remove nulls (if no data for an industry)

    return result as any[];
}

export async function getTownDetailedAnalysis() {
    return withDerivedCache('townDetailedAnalysis', () => _getTownDetailedAnalysis());
}

async function _getTownDetailedAnalysis() {
    const allData = filterToValidatedMonths(await fetchAllRawData());

    // Group by Town
    const townGroups = new Map<string, any[]>();

    // Get latest data only for snapshot
    const sortedData = [...allData].sort(compareMonthAsc);
    const companyLatestMap = new Map();
    sortedData.forEach((row: any) => companyLatestMap.set(row.company_id, row));
    const latestRows = Array.from(companyLatestMap.values());

    latestRows.forEach((row: any) => {
        const comp = Array.isArray(row.companies) ? row.companies[0] : row.companies;
        const town = comp?.town || "其他";
        if (!townGroups.has(town)) townGroups.set(town, []);
        townGroups.get(town)!.push(row);
    });

    const totalEmployeesCity = latestRows.reduce((sum: number, r: any) => sum + (r.employees_total || 0), 0);

    // Calculate metrics for all towns first
    const allTownStats = Array.from(townGroups.entries()).map(([name, rows]) => {
        const companies = rows.length;
        const employees = rows.reduce((sum: number, r: any) => sum + (r.employees_total || 0), 0);
        return { name, companies, employees, rows };  // Keep rows for aggregation
    }).sort((a, b) => b.employees - a.employees);

    // Top 10 + Other
    const top10 = allTownStats.slice(0, 10);
    const others = allTownStats.slice(10);

    const finalResult = top10.map(item => ({
        name: item.name,
        companies: item.companies,
        employees: item.employees,
        percentage: totalEmployeesCity > 0 ? parseFloat(((item.employees / totalEmployeesCity) * 100).toFixed(1)) : 0
    }));

    if (others.length > 0) {
        const otherEmployees = others.reduce((sum, item) => sum + item.employees, 0);
        const otherCompanies = others.reduce((sum, item) => sum + item.companies, 0);
        const otherPercentage = totalEmployeesCity > 0 ? parseFloat(((otherEmployees / totalEmployeesCity) * 100).toFixed(1)) : 0;

        finalResult.push({
            name: '其他乡镇',
            companies: otherCompanies,
            employees: otherEmployees,
            percentage: otherPercentage
        });
    }

    // No need to sort again, top 10 already sorted, others pushed to end
    return finalResult;
}
export async function getTalentAnalysis() {
    return withDerivedCache('talentAnalysis', () => _getTalentAnalysis());
}

async function _getTalentAnalysis() {
    const allData = filterToValidatedMonths(await fetchAllRawData());
    if (allData.length === 0) return [];

    // Latest validated month snapshot (never mutate cached allData in place)
    const uniqueCompanyIds = new Set(allData.map(d => d.company_id));
    const validMonthInfo = getValidatedLatestMonth(allData, allData, uniqueCompanyIds.size);
    if (!validMonthInfo) return [];
    const latestMonth = validMonthInfo.month;
    const currentData = allData.filter(d => d.report_month === latestMonth);

    const typeCounts = new Map<string, number>();

    currentData.forEach((row: any) => {
        const detail = typeof row.shortage_detail === 'string'
            ? JSON.parse(row.shortage_detail)
            : (row.shortage_detail || {});

        const generalCnt = Number(row.shortage_general) || Number(detail.general) || 0;
        const techCnt = Number(row.shortage_tech) || Number(detail.tech) || 0;
        const mgmtCnt =
            Number(row.shortage_mgmt) ||
            Number(detail.mgmt) ||
            Number(detail.management) ||
            Number(detail.sales) ||
            0;
        const otherCnt = Number(detail.other) || 0;

        if (generalCnt > 0) typeCounts.set('普工', (typeCounts.get('普工') || 0) + generalCnt);
        if (techCnt > 0) typeCounts.set('技工', (typeCounts.get('技工') || 0) + techCnt);
        if (mgmtCnt > 0) typeCounts.set('管理/销售', (typeCounts.get('管理/销售') || 0) + mgmtCnt);
        if (otherCnt > 0) typeCounts.set('其他', (typeCounts.get('其他') || 0) + otherCnt);
    });

    const total = Array.from(typeCounts.values()).reduce((a, b) => a + b, 0);

    return Array.from(typeCounts.entries())
        .map(([type, count]) => ({
            type,
            count,
            percentage: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0
        }))
        .sort((a, b) => b.count - a.count);
}
