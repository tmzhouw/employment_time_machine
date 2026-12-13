import 'server-only';
import { Pool, types } from 'pg';

// PostgreSQL DATE (OID 1082) 原样返回 'YYYY-MM-DD' 字符串，彻底避免在 Asia/Shanghai (UTC+8) 下被转为本地零点 Date 后调用 toISOString() 回退一天
types.setTypeParser(1082, (val: string) => val);

/**
 * 安全归一化纯日期字段为 'YYYY-MM-DD'（即使收到本地零点 Date 对象，也按本地日历年月日提取，绝不走 UTC toISOString 导致跨天回退）
 */
export function normalizeDateOnly(val: unknown): string {
    if (!val) return '';
    if (typeof val === 'string') return val.slice(0, 10);
    if (val instanceof Date) {
        if (Number.isNaN(val.getTime())) return '';
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, '0');
        const d = String(val.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    return String(val).slice(0, 10);
}

// Direct PostgreSQL connection pool (for production deployment)
// Only created if DATABASE_URL is set (i.e., on Tencent Cloud with local PostgreSQL)
let pool: Pool | null = null;

export function getPgPool(): Pool | null {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return null;

    if (!pool) {
        const parsedMax = Number(process.env.PG_POOL_MAX);
        const max = Number.isFinite(parsedMax) && parsedMax > 0 ? Math.min(50, Math.floor(parsedMax)) : 20;
        const parsedStmtTimeout = Number(process.env.PG_STATEMENT_TIMEOUT_MS);
        const statementTimeout =
            Number.isFinite(parsedStmtTimeout) && parsedStmtTimeout > 0
                ? Math.floor(parsedStmtTimeout)
                : 15000;

        pool = new Pool({
            connectionString: databaseUrl,
            max,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 5000,
            statement_timeout: statementTimeout,
            keepAlive: true,
        });
        pool.on('error', (err) => {
            console.error('[PG] Unexpected idle client error:', err.message);
        });
        console.log(`[PG] Created PostgreSQL connection pool (max=${max})`);
    }
    return pool;
}
