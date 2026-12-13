#!/usr/bin/env node
/**
 * Reproducible Performance Benchmark & Security Redline Regression Suite
 *
 * Usage:
 *   node scripts/perf-bench.mjs --baseline
 *   node scripts/perf-bench.mjs --security
 *   node scripts/perf-bench.mjs --full
 *
 * Options:
 *   --baseline               Run performance benchmarks (dimensions a, b, c)
 *   --security               Run security redline regression suite
 *   --full                   Run both performance benchmarks and security regression
 *   --rounds <n>             Warm HTTP rounds per endpoint (default: 20)
 *   --cold-rounds <n>        Cold HTTP rounds per endpoint (default: 3)
 *   --base-url <url>         Use an already-running Next.js server URL
 *   --database-url <url>     Use an existing PostgreSQL URL (otherwise ephemeral Docker PG 15)
 *   --build                  Force `npm run build` before launching local standalone server
 *   --json <path>            Write full JSON report to path
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// -------------------- CLI Parsing --------------------
function parseArgs(argv) {
    const opts = {
        baseline: false,
        security: false,
        full: false,
        rounds: 20,
        coldRounds: 3,
        baseUrl: null,
        databaseUrl: process.env.PERF_DATABASE_URL || process.env.DATABASE_URL || null,
        forceBuild: false,
        jsonPath: null,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--baseline') opts.baseline = true;
        else if (arg === '--security') opts.security = true;
        else if (arg === '--full') opts.full = true;
        else if (arg === '--build') opts.forceBuild = true;
        else if (arg === '--rounds' && argv[i + 1]) opts.rounds = Math.max(5, parseInt(argv[++i], 10) || 20);
        else if (arg === '--cold-rounds' && argv[i + 1]) opts.coldRounds = Math.max(1, parseInt(argv[++i], 10) || 3);
        else if (arg === '--base-url' && argv[i + 1]) opts.baseUrl = argv[++i].replace(/\/$/, '');
        else if (arg === '--database-url' && argv[i + 1]) opts.databaseUrl = argv[++i];
        else if (arg === '--json' && argv[i + 1]) opts.jsonPath = argv[++i];
    }

    if (opts.full) {
        opts.baseline = true;
        opts.security = true;
    } else if (!opts.baseline && !opts.security) {
        opts.baseline = true;
    }
    return opts;
}

// -------------------- Math & Formatting Helpers --------------------
function percentile(values, p) {
    if (!values || values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
}

function mean(values) {
    if (!values || values.length === 0) return 0;
    return values.reduce((s, v) => s + v, 0) / values.length;
}

function fmtMs(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
    return `${Number(val).toFixed(2)} ms`;
}

function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            srv.close(() => resolve(port));
        });
    });
}

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

function getShanghaiReportMonth() {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
}

// -------------------- Ephemeral PostgreSQL Management --------------------
async function startEphemeralPostgres() {
    const port = await getFreePort();
    const containerName = `etm_perf_pg_${process.pid}_${Date.now()}`;
    const dbUser = 'employment_user';
    const dbPass = 'perf_bench_pass';
    const dbName = 'employment_db';

    console.log(`[setup] Starting ephemeral PostgreSQL 15 container (${containerName}) on 127.0.0.1:${port}...`);
    const runRes = spawnSync(
        'docker',
        [
            'run',
            '--rm',
            '-d',
            '--name',
            containerName,
            '-e',
            `POSTGRES_USER=${dbUser}`,
            '-e',
            `POSTGRES_PASSWORD=${dbPass}`,
            '-e',
            `POSTGRES_DB=${dbName}`,
            '-p',
            `127.0.0.1:${port}:5432`,
            'postgres:15-alpine',
        ],
        { encoding: 'utf8' }
    );
    if (runRes.status !== 0) {
        throw new Error(`Failed to start ephemeral Postgres container: ${runRes.stderr || runRes.stdout}`);
    }

    const cleanup = () => {
        spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    };

    // Wait for Postgres TCP listener (initdb restarts a temporary socket-only instance first;
    // checking -h 127.0.0.1 ensures the final TCP-accepting server is ready)
    const deadline = Date.now() + 30_000;
    let pgReady = false;
    while (Date.now() < deadline) {
        const ready = spawnSync(
            'docker',
            ['exec', containerName, 'pg_isready', '-h', '127.0.0.1', '-U', dbUser, '-d', dbName],
            { stdio: 'ignore' }
        );
        if (ready.status === 0) {
            const checkSql = spawnSync(
                'docker',
                ['exec', containerName, 'psql', '-h', '127.0.0.1', '-U', dbUser, '-d', dbName, '-c', 'SELECT 1'],
                { stdio: 'ignore' }
            );
            if (checkSql.status === 0) {
                pgReady = true;
                break;
            }
        }
        await sleep(300);
    }
    if (!pgReady) {
        cleanup();
        throw new Error('Ephemeral Postgres failed to become ready within 30s');
    }

    // Load init.sql, db/seed_data.sql, db/migrations/06_miniprogram_auth.sql, 07_perf_composite_indexes.sql
    const sqlFiles = [
        path.join(ROOT_DIR, 'init.sql'),
        path.join(ROOT_DIR, 'db', 'seed_data.sql'),
        path.join(ROOT_DIR, 'db', 'migrations', '06_miniprogram_auth.sql'),
        path.join(ROOT_DIR, 'db', 'migrations', '07_perf_composite_indexes.sql'),
    ];
    for (const sqlFile of sqlFiles) {
        if (!fs.existsSync(sqlFile)) continue;
        console.log(`[setup] Loading ${path.relative(ROOT_DIR, sqlFile)}...`);
        const sqlContent = fs.readFileSync(sqlFile);
        const loadRes = spawnSync(
            'docker',
            ['exec', '-i', containerName, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', dbUser, '-d', dbName],
            { input: sqlContent, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
        );
        if (loadRes.status !== 0) {
            cleanup();
            throw new Error(`Failed loading ${sqlFile}: ${loadRes.stderr}`);
        }
    }

    // Also add helpful indexes/columns that runtime ensure* functions create idempotently
    const databaseUrl = `postgresql://${dbUser}:${dbPass}@127.0.0.1:${port}/${dbName}`;
    return { databaseUrl, containerName, cleanup };
}

// -------------------- Ephemeral Next.js Standalone Server --------------------
async function startNextServer(databaseUrl, sessionSecret, forceBuild) {
    const standaloneEntry = path.join(ROOT_DIR, '.next', 'standalone', 'server.js');
    if (forceBuild || !fs.existsSync(standaloneEntry)) {
        console.log('[setup] Building Next.js production bundle (`npm run build`)...');
        const buildRes = spawnSync('npm', ['run', 'build'], {
            cwd: ROOT_DIR,
            stdio: 'inherit',
            env: {
                ...process.env,
                DATABASE_URL: databaseUrl,
                SESSION_SECRET: sessionSecret,
                TZ: 'Asia/Shanghai',
            },
        });
        if (buildRes.status !== 0) {
            throw new Error('`npm run build` failed');
        }
    }

    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[setup] Starting Next.js standalone server on ${baseUrl}...`);

    const child = spawn(process.execPath, [standaloneEntry], {
        cwd: ROOT_DIR,
        env: {
            ...process.env,
            NODE_ENV: 'production',
            PORT: String(port),
            HOSTNAME: '127.0.0.1',
            TZ: 'Asia/Shanghai',
            DATABASE_URL: databaseUrl,
            SESSION_SECRET: sessionSecret,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    let serverLogs = '';
    child.stdout.on('data', (d) => {
        serverLogs += d.toString();
        if (serverLogs.length > 16000) serverLogs = serverLogs.slice(-8000);
    });
    child.stderr.on('data', (d) => {
        serverLogs += d.toString();
        if (serverLogs.length > 16000) serverLogs = serverLogs.slice(-8000);
    });

    const cleanup = () => {
        if (!child.killed) {
            try {
                child.kill('SIGTERM');
            } catch {
                // ignore
            }
        }
    };

    const deadline = Date.now() + 30_000;
    let healthy = false;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) {
            throw new Error(`Next.js server exited prematurely (${child.exitCode}):\n${serverLogs}`);
        }
        try {
            const res = await fetch(`${baseUrl}/api/health`);
            if (res.ok) {
                healthy = true;
                break;
            }
        } catch {
            // retry
        }
        await sleep(250);
    }

    if (!healthy) {
        cleanup();
        throw new Error(`Next.js server failed to become healthy within 30s:\n${serverLogs}`);
    }

    return { baseUrl, child, cleanup };
}

// -------------------- HTTP Helper --------------------
async function timedFetch(url, options = {}) {
    const t0 = performance.now();
    const res = await fetch(url, options);
    const buf = await res.arrayBuffer();
    const ms = performance.now() - t0;
    const text = Buffer.from(buf).toString('utf8');
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = null;
    }
    return {
        status: res.status,
        ms,
        bytes: buf.byteLength,
        etag: res.headers.get('etag'),
        cacheControl: res.headers.get('cache-control'),
        json,
        text,
    };
}

// -------------------- Dimension (a): lib/data.ts Cold & Concurrent Stampede --------------------
async function runDataLayerBenchmark(databaseUrl) {
    console.log('\n[bench:a] Running lib/data.ts cold start & 10-way concurrent cache stampede...');

    const inlineTsx = `
import Module from 'node:module';
import { performance } from 'node:perf_hooks';
import pg from 'pg';

const origLoad = (Module as any)._load;
(Module as any)._load = function(req: string, parent: any, isMain: boolean) {
  if (req === 'server-only') return {};
  if (req === 'react') return { cache: (fn: any) => fn };
  return origLoad.call(this, req, parent, isMain);
};

let pgQueryCount = 0;
let pgRowsTotal = 0;
const origQuery = pg.Pool.prototype.query;
(pg.Pool.prototype as any).query = function(...args: any[]) {
  pgQueryCount++;
  const res = origQuery.apply(this, args);
  if (res && typeof (res as any).then === 'function') {
    return (res as Promise<any>).then((r: any) => {
      if (r && Array.isArray(r.rows)) pgRowsTotal += r.rows.length;
      return r;
    });
  }
  return res;
};

function pct(arr: number[], p: number) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] || 0;
}

async function main() {
  // Silence noisy data.ts console.log during benchmark
  const origLog = console.log;
  const origWarn = console.warn;
  console.log = () => {};
  console.warn = () => {};

  const rawDb: any = await import('./lib/db.ts');
  const dbMod = rawDb.getPgPool ? rawDb : rawDb.default;
  const pool = dbMod.getPgPool();
  if (!pool) throw new Error('PG pool unavailable in data layer bench');
  await pool.query('SELECT 1'); // warm TCP connection

  const rawData: any = await import('./lib/data.ts');
  const dataMod = rawData.getRawMonitoringRows ? rawData : rawData.default;

  // 1. Single cold fetch
  dataMod.invalidateDataCache();
  pgQueryCount = 0;
  pgRowsTotal = 0;
  const tCold0 = performance.now();
  const coldRows = await dataMod.getRawMonitoringRows();
  const singleColdMs = performance.now() - tCold0;
  const singleColdPgQueries = pgQueryCount;
  const rowCount = Array.isArray(coldRows) ? coldRows.length : 0;

  // 2. 10-way concurrent cold stampede on getRawMonitoringRows
  dataMod.invalidateDataCache();
  pgQueryCount = 0;
  pgRowsTotal = 0;
  const tConc0 = performance.now();
  const concRawTimes = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const s = performance.now();
      await dataMod.getRawMonitoringRows();
      return performance.now() - s;
    })
  );
  const concRawTotalMs = performance.now() - tConc0;
  const concRawPgQueries = pgQueryCount;

  // 3. 10-way concurrent cold stampede on getReportSummary
  dataMod.invalidateDataCache();
  pgQueryCount = 0;
  pgRowsTotal = 0;
  const tSum0 = performance.now();
  const concSumTimes = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const s = performance.now();
      await dataMod.getReportSummary();
      return performance.now() - s;
    })
  );
  const concSumTotalMs = performance.now() - tSum0;
  const concSumPgQueries = pgQueryCount;

  // 4. Warm hit getReportSummary x 20
  pgQueryCount = 0;
  const warmSumTimes: number[] = [];
  for (let i = 0; i < 20; i++) {
    const s = performance.now();
    await dataMod.getReportSummary();
    warmSumTimes.push(performance.now() - s);
  }
  const warmSumPgQueries = pgQueryCount;

  // 5. Optional Phase-2 exports: getDataVersion & getCompanySnapshotMap
  let dataVersionInfo: any = { exported: false };
  if (typeof dataMod.getDataVersion === 'function') {
    const v1 = String(dataMod.getDataVersion());
    dataMod.invalidateDataCache();
    const v2 = String(dataMod.getDataVersion());
    dataVersionInfo = { exported: true, v1, v2, changedOnInvalidate: v1 !== v2 };
  }

  let snapshotInfo: any = { exported: false };
  if (typeof dataMod.getCompanySnapshotMap === 'function') {
    dataMod.invalidateDataCache();
    pgQueryCount = 0;
    const s0 = performance.now();
    const snapMap = await dataMod.getCompanySnapshotMap();
    const snapColdMs = performance.now() - s0;
    const snapColdPg = pgQueryCount;

    dataMod.invalidateDataCache();
    pgQueryCount = 0;
    const sc0 = performance.now();
    const snapConcTimes = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const st = performance.now();
        await dataMod.getCompanySnapshotMap();
        return performance.now() - st;
      })
    );
    const snapConcTotalMs = performance.now() - sc0;
    const snapConcPg = pgQueryCount;

    pgQueryCount = 0;
    const snapWarmTimes: number[] = [];
    for (let i = 0; i < 20; i++) {
      const st = performance.now();
      await dataMod.getCompanySnapshotMap();
      snapWarmTimes.push(performance.now() - st);
    }
    const snapWarmPg = pgQueryCount;

    snapshotInfo = {
      exported: true,
      size: snapMap instanceof Map ? snapMap.size : Object.keys(snapMap || {}).length,
      coldMs: snapColdMs,
      coldPgQueries: snapColdPg,
      conc10TotalMs: snapConcTotalMs,
      conc10P50Ms: pct(snapConcTimes, 50),
      conc10P95Ms: pct(snapConcTimes, 95),
      conc10PgQueries: snapConcPg,
      warmP50Ms: pct(snapWarmTimes, 50),
      warmP95Ms: pct(snapWarmTimes, 95),
      warmPgQueries: snapWarmPg,
    };
  }

  await pool.end();
  console.log = origLog;
  console.warn = origWarn;
  console.log('__RESULT__' + JSON.stringify({
    rowCount,
    singleCold: { totalMs: singleColdMs, pgQueries: singleColdPgQueries },
    conc10Raw: {
      totalMs: concRawTotalMs,
      p50Ms: pct(concRawTimes, 50),
      p95Ms: pct(concRawTimes, 95),
      pgQueries: concRawPgQueries,
    },
    conc10Summary: {
      totalMs: concSumTotalMs,
      p50Ms: pct(concSumTimes, 50),
      p95Ms: pct(concSumTimes, 95),
      pgQueries: concSumPgQueries,
    },
    warmSummary: {
      p50Ms: pct(warmSumTimes, 50),
      p95Ms: pct(warmSumTimes, 95),
      pgQueries: warmSumPgQueries,
    },
    dataVersionInfo,
    snapshotInfo,
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
`;

    const res = spawnSync(
        path.join(ROOT_DIR, 'node_modules', '.bin', 'tsx'),
        ['-e', inlineTsx],
        {
            cwd: ROOT_DIR,
            env: {
                ...process.env,
                DATABASE_URL: databaseUrl,
                TZ: 'Asia/Shanghai',
            },
            encoding: 'utf8',
            timeout: 120_000,
        }
    );

    if (res.status !== 0) {
        throw new Error(`Data layer benchmark failed:\n${res.stderr}\n${res.stdout}`);
    }

    const markerLine = res.stdout.split('\n').find((l) => l.startsWith('__RESULT__'));
    if (!markerLine) {
        throw new Error(`Missing __RESULT__ marker in data layer benchmark output:\n${res.stdout}`);
    }
    return JSON.parse(markerLine.slice('__RESULT__'.length));
}

// -------------------- Dimension (c): Concurrent Bcrypt Event Loop Delay --------------------
async function runBcryptBenchmark(baseUrl, benchCreds) {
    console.log('\n[bench:c] Measuring concurrent password verification event-loop blocking delay...');

    const workerTsPath = path.join(ROOT_DIR, 'lib', 'bcrypt-worker.ts');
    const hasWorkerModule = fs.existsSync(workerTsPath);

    let directResult;
    if (hasWorkerModule) {
        // Test through lib/bcrypt-worker.ts via tsx
        const inlineWorkerBench = `
import Module from 'node:module';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import bcrypt from 'bcryptjs';

const origLoad = (Module as any)._load;
(Module as any)._load = function(req: string, parent: any, isMain: boolean) {
  if (req === 'server-only') return {};
  return origLoad.call(this, req, parent, isMain);
};

async function main() {
  const raw: any = await import('./lib/bcrypt-worker.ts');
  const mod = raw.default && Object.keys(raw).length <= 2 ? raw.default : raw;
  const compareFn = mod.comparePassword || mod.bcryptCompare || mod.verifyPassword || mod.compare;
  if (typeof compareFn !== 'function') {
    throw new Error('Could not find compare export in lib/bcrypt-worker.ts: ' + Object.keys(mod).join(','));
  }

  const password = 'BenchPassword#2026';
  const hash = bcrypt.hashSync(password, 10);
  // Warm up worker pool once
  await compareFn(password, hash);
  await new Promise((r) => setTimeout(r, 20));

  const concurrency = 10;
  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();
  // Enter check phase after monitorEventLoopDelay arms its poll timer
  await new Promise((r) => setImmediate(r));
  const drifts: number[] = [];
  let lastTick = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    drifts.push(Math.max(0, now - lastTick - 10));
    lastTick = now;
  }, 10);
  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: concurrency }, () => compareFn(password, hash))
  );
  const totalMs = performance.now() - t0;
  // Allow one event-loop turn after Promise.all resolves so monitorEventLoopDelay records the blocked tick
  await new Promise((r) => setTimeout(r, 30));
  h.disable();
  clearInterval(timer);

  const allMatched = results.every(Boolean);
  console.log('__RESULT__' + JSON.stringify({
    mode: 'lib/bcrypt-worker.ts',
    concurrency,
    cost: 10,
    allMatched,
    totalMs,
    eldMeanMs: Number.isFinite(h.mean) ? h.mean / 1e6 : 0,
    eldP99Ms: h.percentile(99) / 1e6,
    eldMaxMs: h.max / 1e6,
    timerDriftMaxMs: drifts.length ? Math.max(...drifts) : 0,
    timerTicksObserved: drifts.length,
  }));
}
main().catch((e) => { console.error(e); process.exit(1); });
`;
        const res = spawnSync(
            path.join(ROOT_DIR, 'node_modules', '.bin', 'tsx'),
            ['-e', inlineWorkerBench],
            { cwd: ROOT_DIR, encoding: 'utf8', timeout: 60_000 }
        );
        if (res.status !== 0) {
            throw new Error(`bcrypt-worker bench failed:\n${res.stderr}\n${res.stdout}`);
        }
        const markerLine = res.stdout.split('\n').find((l) => l.startsWith('__RESULT__'));
        directResult = JSON.parse(markerLine.slice('__RESULT__'.length));
    } else {
        // Baseline: direct main-thread bcryptjs.compare (cost 10) x 10 concurrent in clean isolated process
        // (symmetric with worker mode, avoiding HTTP keep-alive sockets skewing monitorEventLoopDelay)
        const inlineBaselineBench = `
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import bcrypt from 'bcryptjs';

async function main() {
  const password = 'BenchPassword#2026';
  const hash = bcrypt.hashSync(password, 10);
  const concurrency = 10;

  // Warm JIT before enabling monitor
  await bcrypt.compare(password, hash);
  await new Promise((r) => setTimeout(r, 20));

  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();
  await new Promise((r) => setImmediate(r));
  const drifts = [];
  let lastTick = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    drifts.push(Math.max(0, now - lastTick - 10));
    lastTick = now;
  }, 10);

  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: concurrency }, () => bcrypt.compare(password, hash))
  );
  const totalMs = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 30));
  h.disable();
  clearInterval(timer);

  console.log('__RESULT__' + JSON.stringify({
    mode: 'main-thread bcryptjs.compare (baseline)',
    concurrency,
    cost: 10,
    allMatched: results.every(Boolean),
    totalMs,
    eldMeanMs: Number.isFinite(h.mean) ? h.mean / 1e6 : 0,
    eldP99Ms: h.percentile(99) / 1e6,
    eldMaxMs: h.max / 1e6,
    timerDriftMaxMs: drifts.length ? Math.max(...drifts) : 0,
    timerTicksObserved: drifts.length,
  }));
}
main().catch((e) => { console.error(e); process.exit(1); });
`;
        const res = spawnSync(
            process.execPath,
            ['--input-type=module', '-e', inlineBaselineBench],
            { cwd: ROOT_DIR, encoding: 'utf8', timeout: 60_000 }
        );
        if (res.status !== 0) {
            throw new Error(`baseline bcrypt bench failed:\n${res.stderr}\n${res.stdout}`);
        }
        const markerLine = res.stdout.split('\n').find((l) => l.startsWith('__RESULT__'));
        directResult = JSON.parse(markerLine.slice('__RESULT__'.length));
    }

    // Live HTTP concurrent login storm + concurrent /api/health probe
    let httpStormResult = null;
    if (baseUrl && benchCreds && benchCreds.loginUsers?.length >= 8) {
        const healthLatencies = [];
        let stopProbing = false;
        const probeLoop = (async () => {
            while (!stopProbing) {
                const r = await timedFetch(`${baseUrl}/api/health`);
                healthLatencies.push(r.ms);
                await sleep(15);
            }
        })();

        const t0 = performance.now();
        const loginResponses = await Promise.all(
            benchCreds.loginUsers.slice(0, 8).map((u) =>
                timedFetch(`${baseUrl}/api/mp/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        mode: 'password',
                        username: u.username,
                        password: u.password,
                        bindWeChat: false,
                    }),
                })
            )
        );
        const stormTotalMs = performance.now() - t0;
        stopProbing = true;
        await probeLoop;

        const loginTimes = loginResponses.map((r) => r.ms);
        const okCount = loginResponses.filter((r) => r.status === 200).length;
        httpStormResult = {
            concurrency: 8,
            okCount,
            totalMs: stormTotalMs,
            loginP50Ms: percentile(loginTimes, 50),
            loginP95Ms: percentile(loginTimes, 95),
            healthProbes: healthLatencies.length,
            healthP50Ms: percentile(healthLatencies, 50),
            healthP95Ms: percentile(healthLatencies, 95),
            healthMaxMs: healthLatencies.length ? Math.max(...healthLatencies) : 0,
        };
    }

    return { direct: directResult, httpStorm: httpStormResult };
}

// -------------------- Dimension (b): /api/mp/gov/* HTTP Endpoints --------------------
async function runHttpGovBenchmark(baseUrl, superToken, triggerCompany, realCompanyId, opts) {
    console.log('\n[bench:b] Benchmarking /api/mp/gov/* endpoints (Cold, Warm, ETag/304)...');

    const headers = { Authorization: `Bearer ${superToken}` };

    const invalidateServerCache = async () => {
        const res = await timedFetch(`${baseUrl}/api/mp/gov/review`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                companyId: triggerCompany.id,
                reportMonth: triggerCompany.reportMonth,
                action: 'APPROVE',
            }),
        });
        if (res.status !== 200) {
            throw new Error(`Cache invalidate trigger failed (${res.status}): ${res.text}`);
        }
    };

    const endpoints = [
        { name: '/api/mp/gov/brief', path: '/api/mp/gov/brief' },
        { name: '/api/mp/gov/analysis?dim=trends', path: '/api/mp/gov/analysis?dim=trends' },
        { name: '/api/mp/gov/analysis?dim=industry', path: '/api/mp/gov/analysis?dim=industry' },
        { name: '/api/mp/gov/analysis?dim=geography', path: '/api/mp/gov/analysis?dim=geography' },
        { name: '/api/mp/gov/report', path: '/api/mp/gov/report' },
        { name: '/api/mp/gov/enterprises', path: '/api/mp/gov/enterprises?page=1&pageSize=20' },
        {
            name: '/api/mp/gov/enterprises/detail',
            path: `/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(realCompanyId)}`,
        },
    ];

    const results = [];
    for (const ep of endpoints) {
        const url = `${baseUrl}${ep.path}`;

        // Cold measurements
        const coldTimes = [];
        let coldStatus = 0;
        for (let i = 0; i < opts.coldRounds; i++) {
            await invalidateServerCache();
            const r = await timedFetch(url, { headers });
            coldStatus = r.status;
            coldTimes.push(r.ms);
        }

        // Warmup 2 calls
        let lastEtag = null;
        let payloadBytes = 0;
        for (let i = 0; i < 2; i++) {
            const r = await timedFetch(url, { headers });
            lastEtag = r.etag;
            payloadBytes = r.bytes;
        }

        // Warm measurements
        const warmTimes = [];
        let warmStatus = 0;
        for (let i = 0; i < opts.rounds; i++) {
            const r = await timedFetch(url, { headers });
            warmStatus = r.status;
            payloadBytes = r.bytes;
            if (r.etag) lastEtag = r.etag;
            warmTimes.push(r.ms);
        }

        // ETag / 304 conditional GET measurements
        let etag304 = null;
        if (lastEtag) {
            const condTimes = [];
            let condStatus = 0;
            for (let i = 0; i < opts.rounds; i++) {
                const r = await timedFetch(url, {
                    headers: { ...headers, 'If-None-Match': lastEtag },
                });
                condStatus = r.status;
                condTimes.push(r.ms);
            }
            etag304 = {
                etag: lastEtag,
                status: condStatus,
                p50Ms: percentile(condTimes, 50),
                p95Ms: percentile(condTimes, 95),
            };
        }

        results.push({
            name: ep.name,
            path: ep.path,
            coldStatus,
            coldP50Ms: percentile(coldTimes, 50),
            coldP95Ms: percentile(coldTimes, 95),
            warmStatus,
            warmP50Ms: percentile(warmTimes, 50),
            warmP95Ms: percentile(warmTimes, 95),
            warmMeanMs: mean(warmTimes),
            payloadKb: payloadBytes / 1024,
            etag304,
        });
    }

    return results;
}

// -------------------- Security Redline Regression Suite --------------------
async function runSecurityRegression(pool, baseUrl, ctx) {
    console.log('\n[security] Running security redline regression suite...');
    const checks = [];
    const record = (id, name, pass, detail) => {
        checks.push({ id, name, pass, detail });
    };

    const superHeaders = { Authorization: `Bearer ${ctx.superToken}` };
    const townHeaders = { Authorization: `Bearer ${ctx.townToken}` };

    // === Redline 1: TOWN_ADMIN cross-town isolation AFTER SUPER_ADMIN warms cache ===
    const warmUrls = [
        `/api/mp/gov/brief`,
        `/api/mp/gov/brief?town=${encodeURIComponent(ctx.townB)}`,
        `/api/mp/gov/analysis?dim=trends&town=${encodeURIComponent(ctx.townB)}`,
        `/api/mp/gov/analysis?dim=town_detail&name=${encodeURIComponent(ctx.townB)}`,
        `/api/mp/gov/analysis?dim=geography`,
        `/api/mp/gov/report`,
        `/api/mp/gov/enterprises?town=${encodeURIComponent(ctx.townB)}`,
        `/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(ctx.companyInTownB.id)}`,
    ];
    for (const u of warmUrls) {
        await timedFetch(`${baseUrl}${u}`, { headers: superHeaders });
    }

    // 1a. TOWN_ADMIN -> other town enterprise detail MUST be 403
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(ctx.companyInTownB.id)}`,
            { headers: townHeaders }
        );
        record(
            'S1-detail',
            `TOWN_ADMIN(${ctx.townA}) -> /enterprises/detail(${ctx.townB}企)`,
            r.status === 403,
            `HTTP ${r.status} (expected 403)`
        );
    }

    // 1b. TOWN_ADMIN -> other town town_detail MUST be 403
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/analysis?dim=town_detail&name=${encodeURIComponent(ctx.townB)}`,
            { headers: townHeaders }
        );
        record(
            'S1-town_detail',
            `TOWN_ADMIN(${ctx.townA}) -> /analysis?dim=town_detail&name=${ctx.townB}`,
            r.status === 403,
            `HTTP ${r.status} (expected 403)`
        );
    }

    // 1c. TOWN_ADMIN -> other town review MUST be 403
    {
        const r = await timedFetch(`${baseUrl}/api/mp/gov/review`, {
            method: 'POST',
            headers: { ...townHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                companyId: ctx.companyInTownB.id,
                reportMonth: ctx.currentMonth,
                action: 'APPROVE',
            }),
        });
        record(
            'S1-review',
            `TOWN_ADMIN(${ctx.townA}) -> POST /review(${ctx.townB}企)`,
            r.status === 403,
            `HTTP ${r.status} (expected 403)`
        );
    }

    // 1d. TOWN_ADMIN -> /brief?town=<townB> (expect 403 OR strict zero-leak lock to townA)
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/brief?town=${encodeURIComponent(ctx.townB)}`,
            { headers: townHeaders }
        );
        const leakedTownB =
            r.status === 200 &&
            (r.json?.scopeLabel === ctx.townB ||
                r.json?.filterMeta?.activeTown === ctx.townB ||
                (r.json?.townStats || []).some((t) => t.name === ctx.townB));
        record(
            'S1-brief',
            `TOWN_ADMIN(${ctx.townA}) -> /brief?town=${ctx.townB}`,
            r.status === 403,
            r.status === 403
                ? `HTTP 403 (strict reject)`
                : `HTTP ${r.status} (scopeLabel=${r.json?.scopeLabel}, townLocked=${r.json?.filterMeta?.townLocked}, leakedTownB=${leakedTownB}; expected 403)`
        );
    }

    // 1e. TOWN_ADMIN -> /analysis?dim=trends&town=<townB>
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/analysis?dim=trends&town=${encodeURIComponent(ctx.townB)}`,
            { headers: townHeaders }
        );
        record(
            'S1-analysis-trends',
            `TOWN_ADMIN(${ctx.townA}) -> /analysis?dim=trends&town=${ctx.townB}`,
            r.status === 403,
            r.status === 403
                ? `HTTP 403 (strict reject)`
                : `HTTP ${r.status} (forced-scope 200; expected 403)`
        );
    }

    // 1f. TOWN_ADMIN -> /enterprises?town=<townB>
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/enterprises?town=${encodeURIComponent(ctx.townB)}`,
            { headers: townHeaders }
        );
        const leakedTownB =
            r.status === 200 &&
            ((r.json?.items || []).some((it) => it.town === ctx.townB) ||
                (r.json?.filterOptions?.towns || []).includes(ctx.townB));
        record(
            'S1-enterprises',
            `TOWN_ADMIN(${ctx.townA}) -> /enterprises?town=${ctx.townB}`,
            r.status === 403,
            r.status === 403
                ? `HTTP 403 (strict reject)`
                : `HTTP ${r.status} (leakedTownB=${leakedTownB}, towns=${JSON.stringify(r.json?.filterOptions?.towns)}; expected 403)`
        );
    }

    // 1g. TOWN_ADMIN -> /report?town=<townB>
    {
        const r = await timedFetch(
            `${baseUrl}/api/mp/gov/report?town=${encodeURIComponent(ctx.townB)}`,
            { headers: townHeaders }
        );
        record(
            'S1-report',
            `TOWN_ADMIN(${ctx.townA}) -> /report?town=${ctx.townB}`,
            r.status === 403,
            r.status === 403
                ? `HTTP 403 (strict reject)`
                : `HTTP ${r.status} (returns city-wide report; expected 403)`
        );
    }

    // === Redline 2: Immediate token invalidation on password change & WeChat unbind ===
    // 2a. Password change -> old token immediately returns 401 (well inside 15s window)
    {
        const loginRes = await timedFetch(`${baseUrl}/api/mp/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                mode: 'password',
                username: ctx.revokeUser.username,
                password: ctx.revokeUser.password,
                bindWeChat: false,
            }),
        });
        const oldToken = loginRes.json?.token;
        // Warm 15s session cache
        const warmCheck = await timedFetch(`${baseUrl}/api/mp/gov/brief`, {
            headers: { Authorization: `Bearer ${oldToken}` },
        });
        // Change password
        const newPassword = 'NewBenchPass#2026!';
        const pwRes = await timedFetch(`${baseUrl}/api/mp/auth/password`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${oldToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                currentPassword: ctx.revokeUser.password,
                newPassword,
            }),
        });
        // Immediately test old token (< 100ms)
        const afterPwCheck = await timedFetch(`${baseUrl}/api/mp/gov/brief`, {
            headers: { Authorization: `Bearer ${oldToken}` },
        });
        ctx.revokeUser.password = newPassword;
        record(
            'S2-password',
            '改密后旧 MP Token 立即失效 (401)',
            warmCheck.status === 200 && pwRes.status === 200 && afterPwCheck.status === 401,
            `warm=${warmCheck.status}, changePw=${pwRes.status}, oldTokenAfter=${afterPwCheck.status} (expected 401)`
        );
    }

    // 2b. WeChat unbind (single-session fresh user) -> old token immediately returns 401 (well inside 15s window)
    {
        await pool.query(
            `UPDATE auth_users SET wx_openid = $1, wx_bound_at = NOW() WHERE id = $2`,
            [`__perf_wx_${crypto.randomBytes(6).toString('hex')}`, ctx.unbindUser.id]
        );
        const loginRes = await timedFetch(`${baseUrl}/api/mp/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                mode: 'password',
                username: ctx.unbindUser.username,
                password: ctx.unbindUser.password,
                bindWeChat: false,
            }),
        });
        const tokenB = loginRes.json?.token;
        // Warm 15s session cache
        const warmCheck = await timedFetch(`${baseUrl}/api/mp/gov/brief`, {
            headers: { Authorization: `Bearer ${tokenB}` },
        });
        // Call unbind
        const unbindRes = await timedFetch(`${baseUrl}/api/mp/auth/unbind`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenB}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ unbindWeChat: true }),
        });
        // Immediately test old token
        const afterUnbindCheck = await timedFetch(`${baseUrl}/api/mp/gov/brief`, {
            headers: { Authorization: `Bearer ${tokenB}` },
        });
        record(
            'S2-unbind',
            '微信解绑后旧 MP Token 立即失效 (401, 单会话)',
            warmCheck.status === 200 && unbindRes.status === 200 && afterUnbindCheck.status === 401,
            `warm=${warmCheck.status}, unbind=${unbindRes.status}, oldTokenAfter=${afterUnbindCheck.status} (expected 401)`
        );
    }

    // === Redline 3: Admin review APPROVE / REJECT immediate visibility & ETag change ===
    {
        const targetCompany = ctx.companyInTownA;
        const reportMonth = ctx.currentMonth;
        const origRowRes = await pool.query(
            `SELECT * FROM monthly_reports WHERE company_id = $1::uuid AND report_month = $2::date LIMIT 1`,
            [targetCompany.id, reportMonth]
        );
        const origRow = origRowRes.rows[0] || null;

        try {
            if (origRow) {
                await pool.query(
                    `UPDATE monthly_reports SET status = 'SUBMITTED', reject_reason = NULL WHERE id = $1::uuid`,
                    [origRow.id]
                );
            } else {
                await pool.query(
                    `INSERT INTO monthly_reports
                        (company_id, report_month, employees_total, recruited_new, resigned_total, shortage_total, status)
                     VALUES ($1::uuid, $2::date, 120, 5, 2, 3, 'SUBMITTED')`,
                    [targetCompany.id, reportMonth]
                );
            }

            // Trigger cache invalidation so server sees initial SUBMITTED state
            await timedFetch(`${baseUrl}/api/mp/gov/review`, {
                method: 'POST',
                headers: { ...superHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyId: ctx.triggerCompany.id,
                    reportMonth: ctx.triggerCompany.reportMonth,
                    action: 'APPROVE',
                }),
            });

            // 1. Snapshot before APPROVE
            const beforeList = await timedFetch(
                `${baseUrl}/api/mp/gov/enterprises?tab=pending_review&q=${encodeURIComponent(targetCompany.name)}`,
                { headers: superHeaders }
            );
            const beforeDetail = await timedFetch(
                `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(targetCompany.id)}`,
                { headers: superHeaders }
            );
            const beforeBrief = await timedFetch(`${baseUrl}/api/mp/gov/brief`, { headers: superHeaders });
            const inPendingBefore = (beforeList.json?.pendingReviews || []).some(
                (p) => p.companyId === targetCompany.id
            );

            // 2. APPROVE via API
            const approveRes = await timedFetch(`${baseUrl}/api/mp/gov/review`, {
                method: 'POST',
                headers: { ...superHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyId: targetCompany.id,
                    reportMonth,
                    action: 'APPROVE',
                }),
            });

            // 3. Immediately verify visibility + ETag change
            const afterApproveList = await timedFetch(
                `${baseUrl}/api/mp/gov/enterprises?tab=pending_review&q=${encodeURIComponent(targetCompany.name)}`,
                { headers: superHeaders }
            );
            const afterApproveDetail = await timedFetch(
                `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(targetCompany.id)}`,
                { headers: superHeaders }
            );
            const afterApproveBrief = await timedFetch(`${baseUrl}/api/mp/gov/brief`, { headers: superHeaders });

            const inPendingAfterApprove = (afterApproveList.json?.pendingReviews || []).some(
                (p) => p.companyId === targetCompany.id
            );
            const detailStatusApproved = afterApproveDetail.json?.latest?.status === 'APPROVED';

            // 4. REJECT via API
            const rejectRes = await timedFetch(`${baseUrl}/api/mp/gov/review`, {
                method: 'POST',
                headers: { ...superHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyId: targetCompany.id,
                    reportMonth,
                    action: 'REJECT',
                    reason: 'perf-bench-regression',
                }),
            });
            const afterRejectDetail = await timedFetch(
                `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(targetCompany.id)}`,
                { headers: superHeaders }
            );
            const detailStatusRejected = afterRejectDetail.json?.latest?.status === 'REJECTED';

            const etagsPresent = Boolean(beforeBrief.etag && afterApproveBrief.etag);
            const etagChanged = etagsPresent ? beforeBrief.etag !== afterApproveBrief.etag : false;

            const stateVisibleOk =
                approveRes.status === 200 &&
                rejectRes.status === 200 &&
                inPendingBefore &&
                !inPendingAfterApprove &&
                detailStatusApproved &&
                detailStatusRejected;

            record(
                'S3-review-visibility',
                '审核通过/退回后政务接口立即可见最新状态',
                stateVisibleOk,
                `pendingBefore=${inPendingBefore}, pendingAfterApprove=${inPendingAfterApprove}, detailAfterApprove=${afterApproveDetail.json?.latest?.status}, detailAfterReject=${afterRejectDetail.json?.latest?.status}`
            );
            record(
                'S3-etag-change',
                '审核变更后 ETag 立即刷新',
                etagsPresent && etagChanged,
                etagsPresent
                    ? `before=${beforeBrief.etag}, after=${afterApproveBrief.etag}, changed=${etagChanged}`
                    : `ETag header absent (before=${beforeBrief.etag}, after=${afterApproveBrief.etag})`
            );
        } finally {
            // Restore original DB state cleanly
            if (origRow) {
                await pool.query(
                    `UPDATE monthly_reports SET status = $1, reject_reason = $2, updated_at = $3 WHERE id = $4::uuid`,
                    [origRow.status, origRow.reject_reason, origRow.updated_at, origRow.id]
                );
            } else {
                await pool.query(
                    `DELETE FROM monthly_reports WHERE company_id = $1::uuid AND report_month = $2::date`,
                    [targetCompany.id, reportMonth]
                );
            }
            // Invalidate cache after restore
            await timedFetch(`${baseUrl}/api/mp/gov/review`, {
                method: 'POST',
                headers: { ...superHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyId: ctx.triggerCompany.id,
                    reportMonth: ctx.triggerCompany.reportMonth,
                    action: 'APPROVE',
                }),
            }).catch(() => {});
        }
    }

    // === Redline 4: revealPhone=1 MUST bypass ETag/304 cache and return Cache-Control: no-store ===
    {
        const targetId = ctx.companyInTownA.id;
        // First fetch masked detail to obtain normal ETag
        const maskedRes = await timedFetch(
            `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(targetId)}`,
            { headers: superHeaders }
        );
        // Now request revealPhone=1 with If-None-Match set to the masked ETag
        const revealHeaders = { ...superHeaders };
        if (maskedRes.etag) {
            revealHeaders['If-None-Match'] = maskedRes.etag;
        }
        const revealRes = await timedFetch(
            `${baseUrl}/api/mp/gov/enterprises/detail?companyId=${encodeURIComponent(targetId)}&revealPhone=1`,
            { headers: revealHeaders }
        );
        const cc = String(revealRes.cacheControl || '').toLowerCase();
        const noStoreOk = cc.includes('no-store');
        const noEtagOk = !revealRes.etag;
        const statusOk = revealRes.status === 200;
        const revealedOk = Boolean(revealRes.json?.company?.phoneRevealed);
        record(
            'S4-reveal-phone-no-cache',
            'revealPhone=1 跳过缓存/304 并返回 Cache-Control: no-store',
            statusOk && noStoreOk && noEtagOk && revealedOk,
            `status=${revealRes.status}, cacheControl=${revealRes.cacheControl}, etag=${revealRes.etag}, phoneRevealed=${revealedOk}`
        );
    }

    return checks;
}

// -------------------- Markdown Printer --------------------
function printMarkdownSummary(report) {
    console.log('\n================================================================');
    console.log('PERFORMANCE BENCHMARK & SECURITY REGRESSION REPORT');
    console.log('================================================================\n');

    console.log(`- **Environment**: Node ${report.meta.nodeVersion}, ${report.meta.platform}/${report.meta.arch}, CPUs=${report.meta.cpus}, PG=${report.meta.pgMode}`);
    console.log(`- **Dataset**: companies=${report.meta.dataset.companies}, monthly_reports=${report.meta.dataset.monthlyReports}, auth_users=${report.meta.dataset.authUsers}`);
    console.log(`- **Config**: warmRounds=${report.meta.rounds}, coldRounds=${report.meta.coldRounds}\n`);

    if (report.dataLayer) {
        const d = report.dataLayer;
        console.log('### (a) `lib/data.ts` 数据层冷启 & 10并发击穿');
        console.log('| 场景 | 总耗时 | P50 | P95 | 实际触发 PG 查询数 | 说明 |');
        console.log('| :--- | ---: | ---: | ---: | ---: | :--- |');
        console.log(`| 单次冷启 (\`getRawMonitoringRows\`) | ${fmtMs(d.singleCold.totalMs)} | - | - | ${d.singleCold.pgQueries} | rows=${d.rowCount} |`);
        console.log(`| 10并发冷击穿 (\`getRawMonitoringRows\`) | ${fmtMs(d.conc10Raw.totalMs)} | ${fmtMs(d.conc10Raw.p50Ms)} | ${fmtMs(d.conc10Raw.p95Ms)} | ${d.conc10Raw.pgQueries} | 理想值=1 |`);
        console.log(`| 10并发冷击穿 (\`getReportSummary\`) | ${fmtMs(d.conc10Summary.totalMs)} | ${fmtMs(d.conc10Summary.p50Ms)} | ${fmtMs(d.conc10Summary.p95Ms)} | ${d.conc10Summary.pgQueries} | 含派生计算 |`);
        console.log(`| 热缓存命中 (\`getReportSummary\` ×20) | - | ${fmtMs(d.warmSummary.p50Ms)} | ${fmtMs(d.warmSummary.p95Ms)} | ${d.warmSummary.pgQueries} | 内存命中 |`);
        if (d.snapshotInfo?.exported) {
            const s = d.snapshotInfo;
            console.log(`| 单次冷启 (\`getCompanySnapshotMap\`) | ${fmtMs(s.coldMs)} | - | - | ${s.coldPgQueries} | companies=${s.size} |`);
            console.log(`| 10并发冷击穿 (\`getCompanySnapshotMap\`) | ${fmtMs(s.conc10TotalMs)} | ${fmtMs(s.conc10P50Ms)} | ${fmtMs(s.conc10P95Ms)} | ${s.conc10PgQueries} | 理想值=1~2 |`);
            console.log(`| 热缓存命中 (\`getCompanySnapshotMap\` ×20) | - | ${fmtMs(s.warmP50Ms)} | ${fmtMs(s.warmP95Ms)} | ${s.warmPgQueries} | 内存命中 |`);
        } else {
            console.log(`| \`getCompanySnapshotMap()\` | N/A | N/A | N/A | N/A | 未导出（优化前） |`);
        }
        console.log(`- \`getDataVersion()\`: ${d.dataVersionInfo?.exported ? `exported (changedOnInvalidate=${d.dataVersionInfo.changedOnInvalidate})` : 'not exported (优化前)'}\n`);
    }

    if (report.httpGov) {
        console.log('### (b) 关键 `/api/mp/gov/*` 接口冷/热耗时与 ETag/304');
        console.log('| 接口 | 冷态 P50 | 冷态 P95 | 热态 P50 | 热态 P95 | 响应体 | ETag / 304 P50 (状态码) |');
        console.log('| :--- | ---: | ---: | ---: | ---: | ---: | :--- |');
        for (const r of report.httpGov) {
            const etagCell = r.etag304
                ? `${fmtMs(r.etag304.p50Ms)} / P95 ${fmtMs(r.etag304.p95Ms)} (${r.etag304.status})`
                : '无 ETag';
            console.log(
                `| \`${r.name}\` | ${fmtMs(r.coldP50Ms)} | ${fmtMs(r.coldP95Ms)} | ${fmtMs(r.warmP50Ms)} | ${fmtMs(r.warmP95Ms)} | ${r.payloadKb.toFixed(1)} KB | ${etagCell} |`
            );
        }
        console.log('');
    }

    if (report.bcrypt) {
        const b = report.bcrypt.direct;
        console.log('### (c) 并发密码校验阻塞主线程延迟 (`monitorEventLoopDelay`)');
        console.log('| 测试项 | 模式 | 并发数 | 总耗时 | ELD Mean | ELD P99 | ELD Max | 10ms Timer 最大漂移 |');
        console.log('| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |');
        console.log(
            `| 直接密码校验 (cost=${b.cost}) | ${b.mode} | ${b.concurrency} | ${fmtMs(b.totalMs)} | ${fmtMs(b.eldMeanMs)} | ${fmtMs(b.eldP99Ms)} | ${fmtMs(b.eldMaxMs)} | ${fmtMs(b.timerDriftMaxMs)} |`
        );
        if (report.bcrypt.httpStorm) {
            const hs = report.bcrypt.httpStorm;
            console.log('');
            console.log('| 实时登录并发风暴伴随 `/api/health` 探测 | 并发数 | 登录成功 | 风暴总耗时 | 登录 P50/P95 | `/api/health` P50 | `/api/health` P95 | `/api/health` Max |');
            console.log('| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: |');
            console.log(
                `| \`POST /api/mp/auth/login\` | ${hs.concurrency} | ${hs.okCount}/${hs.concurrency} | ${fmtMs(hs.totalMs)} | ${fmtMs(hs.loginP50Ms)} / ${fmtMs(hs.loginP95Ms)} | ${fmtMs(hs.healthP50Ms)} | ${fmtMs(hs.healthP95Ms)} | ${fmtMs(hs.healthMaxMs)} |`
            );
        }
        console.log('');
    }

    if (report.security) {
        const passed = report.security.filter((c) => c.pass).length;
        console.log(`### (d) 安全红线回归 (${passed}/${report.security.length} PASS)`);
        console.log('| 用例 ID | 校验项 | 结果 | 详情 |');
        console.log('| :--- | :--- | :---: | :--- |');
        for (const c of report.security) {
            console.log(`| \`${c.id}\` | ${c.name} | ${c.pass ? 'PASS' : 'FAIL'} | ${c.detail} |`);
        }
        console.log('');
    }
}

// -------------------- Main Orchestration --------------------
async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const cleanups = [];
    const registerCleanup = (fn) => cleanups.push(fn);

    let cleaned = false;
    const runCleanups = async () => {
        if (cleaned) return;
        cleaned = true;
        for (let i = cleanups.length - 1; i >= 0; i--) {
            try {
                await cleanups[i]();
            } catch {
                // ignore cleanup errors
            }
        }
    };

    process.on('SIGINT', async () => {
        await runCleanups();
        process.exit(130);
    });
    process.on('SIGTERM', async () => {
        await runCleanups();
        process.exit(143);
    });

    const sessionSecret =
        process.env.SESSION_SECRET || 'perf-bench-ephemeral-session-secret-0123456789abcdef';

    let databaseUrl = opts.databaseUrl;
    let pgMode = 'external';

    try {
        if (!databaseUrl) {
            const ep = await startEphemeralPostgres();
            databaseUrl = ep.databaseUrl;
            pgMode = `ephemeral-docker-pg15 (${ep.containerName})`;
            registerCleanup(ep.cleanup);
        }

        const pool = new Pool({ connectionString: databaseUrl, max: 5 });
        registerCleanup(() => pool.end());

        // Inspect dataset scale
        const [cCountRes, mrCountRes, uCountRes] = await Promise.all([
            pool.query(`SELECT COUNT(*)::int AS c FROM companies WHERE name NOT ILIKE 'Security Test Corp%'`),
            pool.query(`SELECT COUNT(*)::int AS c FROM monthly_reports`),
            pool.query(`SELECT COUNT(*)::int AS c FROM auth_users`),
        ]);
        const dataset = {
            companies: cCountRes.rows[0].c,
            monthlyReports: mrCountRes.rows[0].c,
            authUsers: uCountRes.rows[0].c,
        };

        // Pick 2 real towns with companies for detail & security isolation tests
        const townSampleRes = await pool.query(`
            SELECT town, COUNT(*)::int AS cnt
            FROM companies
            WHERE town IS NOT NULL AND town <> '' AND name NOT ILIKE 'Security Test Corp%'
            GROUP BY town
            ORDER BY cnt DESC
            LIMIT 2
        `);
        if (townSampleRes.rows.length < 2) {
            throw new Error('Need at least 2 distinct towns in companies table for benchmark/security tests');
        }
        const townA = townSampleRes.rows[0].town;
        const townB = townSampleRes.rows[1].town;

        const [compARes, compBRes] = await Promise.all([
            pool.query(
                `SELECT id, name, town FROM companies WHERE town = $1 AND name NOT ILIKE 'Security Test Corp%' ORDER BY name ASC LIMIT 1`,
                [townA]
            ),
            pool.query(
                `SELECT id, name, town FROM companies WHERE town = $1 AND name NOT ILIKE 'Security Test Corp%' ORDER BY name ASC LIMIT 1`,
                [townB]
            ),
        ]);
        const companyInTownA = compARes.rows[0];
        const companyInTownB = compBRes.rows[0];
        const currentMonth = getShanghaiReportMonth();

        // Create isolated temporary benchmark credentials & trigger company (always cleaned up!)
        const suffix = crypto.randomBytes(4).toString('hex');
        const benchPass = 'PerfBench#2026';
        const benchHash = bcrypt.hashSync(benchPass, 10);
        const createdUserIds = [];

        const insertTempUser = async (username, role, town = null) => {
            const r = await pool.query(
                `INSERT INTO auth_users (username, password_hash, role, town, is_active, must_change_password)
                 VALUES ($1, $2, $3, $4, true, false)
                 RETURNING id, username, role, town`,
                [username, benchHash, role, town]
            );
            createdUserIds.push(r.rows[0].id);
            return { ...r.rows[0], password: benchPass };
        };

        const superUser = await insertTempUser(`__perf_super_${suffix}`, 'SUPER_ADMIN', null);
        const townUser = await insertTempUser(`__perf_town_${suffix}`, 'TOWN_ADMIN', townA);
        const revokeUser = await insertTempUser(`__perf_revoke_${suffix}`, 'TOWN_ADMIN', townA);
        const unbindUser = await insertTempUser(`__perf_unbind_${suffix}`, 'TOWN_ADMIN', townA);

        const loginUsers = [];
        if (opts.baseline) {
            for (let i = 0; i < 8; i++) {
                loginUsers.push(await insertTempUser(`__perf_login_${i}_${suffix}`, 'GOV_VIEWER', null));
            }
        }

        // Insert isolated Security Test Corp trigger company (filtered out from all analytics, used to trigger invalidateDataCache via /review)
        const triggerCompRes = await pool.query(
            `INSERT INTO companies (name, town, industry)
             VALUES ($1, $2, '其他')
             RETURNING id, name`,
            [`Security Test Corp PerfTrigger ${suffix}`, townA]
        );
        const triggerCompany = {
            id: triggerCompRes.rows[0].id,
            name: triggerCompRes.rows[0].name,
            reportMonth: currentMonth,
        };
        await pool.query(
            `INSERT INTO monthly_reports (company_id, report_month, employees_total, status)
             VALUES ($1::uuid, $2::date, 10, 'SUBMITTED')`,
            [triggerCompany.id, triggerCompany.reportMonth]
        );

        // Register DB cleanup (only relevant if external PG is used; harmless on ephemeral PG)
        registerCleanup(async () => {
            if (createdUserIds.length > 0) {
                await pool.query(`DELETE FROM admin_audit_logs WHERE admin_id = ANY($1::uuid[]) OR target_user_id = ANY($1::uuid[])`, [createdUserIds]).catch(() => {});
            }
            await pool.query(`DELETE FROM companies WHERE id = $1::uuid`, [triggerCompany.id]).catch(() => {});
            if (createdUserIds.length > 0) {
                await pool.query(`DELETE FROM auth_users WHERE id = ANY($1::uuid[])`, [createdUserIds]).catch(() => {});
            }
        });

        // Start Next.js server if baseUrl not provided
        let baseUrl = opts.baseUrl;
        if (!baseUrl) {
            const srv = await startNextServer(databaseUrl, sessionSecret, opts.forceBuild);
            baseUrl = srv.baseUrl;
            registerCleanup(srv.cleanup);
        }

        // Login as SUPER_ADMIN and TOWN_ADMIN
        const loginToken = async (u) => {
            const r = await timedFetch(`${baseUrl}/api/mp/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode: 'password',
                    username: u.username,
                    password: u.password,
                    bindWeChat: false,
                }),
            });
            if (r.status !== 200 || !r.json?.token) {
                throw new Error(`Login failed for ${u.username}: HTTP ${r.status} ${r.text}`);
            }
            return r.json.token;
        };

        const superToken = await loginToken(superUser);
        const townToken = await loginToken(townUser);

        const report = {
            meta: {
                timestamp: new Date().toISOString(),
                nodeVersion: process.version,
                platform: os.platform(),
                arch: os.arch(),
                cpus: os.cpus().length,
                pgMode,
                baseUrl,
                dataset,
                rounds: opts.rounds,
                coldRounds: opts.coldRounds,
            },
            dataLayer: null,
            httpGov: null,
            bcrypt: null,
            security: null,
        };

        if (opts.baseline) {
            report.dataLayer = await runDataLayerBenchmark(databaseUrl);
            report.httpGov = await runHttpGovBenchmark(
                baseUrl,
                superToken,
                triggerCompany,
                companyInTownA.id,
                opts
            );
            report.bcrypt = await runBcryptBenchmark(baseUrl, { loginUsers });
        }

        if (opts.security) {
            report.security = await runSecurityRegression(pool, baseUrl, {
                superToken,
                townToken,
                townA,
                townB,
                companyInTownA,
                companyInTownB,
                revokeUser,
                unbindUser,
                triggerCompany,
                currentMonth,
            });
        }

        printMarkdownSummary(report);

        if (opts.jsonPath) {
            fs.writeFileSync(opts.jsonPath, JSON.stringify(report, null, 2), 'utf8');
            console.log(`[done] JSON report written to ${opts.jsonPath}`);
        }
    } finally {
        await runCleanups();
    }
}

main().catch((err) => {
    console.error('[perf-bench] Fatal error:', err);
    process.exit(1);
});
