import 'server-only';
import fs from 'fs';
import path from 'path';
import {
  upsertSurveyResponsesBatch,
  type SurveyStorageMode,
  type UpsertSurveyRecordInput,
} from './survey-db';
import type { SurveyAnswers, SurveyOtherTexts } from './survey-schema';

export interface SurveySyncStatus {
  enabled: boolean;
  sourceOrigin: string;
  intervalMinutes: number;
  running: boolean;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  lastStatus: 'idle' | 'ok' | 'error';
  lastError: string | null;
  remoteTotal: number;
  addedCount: number;
  totalCount: number;
  storageMode: SurveyStorageMode | null;
}

const SYNC_STATUS_PATH = path.join(process.cwd(), 'data', 'survey_sync_status.json');

interface GlobalSyncHolder {
  status: SurveySyncStatus;
  inFlight: Promise<SurveySyncStatus> | null;
  timer: ReturnType<typeof setInterval> | null;
  bootScheduled: boolean;
  syncFn: (reason?: string) => Promise<SurveySyncStatus>;
}

const globalForSync = globalThis as unknown as {
  __etmSurveySync?: GlobalSyncHolder;
};

function getSyncConfig() {
  const sourceOrigin = (process.env.SURVEY_SYNC_ORIGIN || 'https://wenjuan.tmjyj.com')
    .trim()
    .replace(/\/+$/, '');
  const password = (process.env.SURVEY_SYNC_PASSWORD || 'tm2026').trim();
  const parsedInterval = Number(process.env.SURVEY_SYNC_INTERVAL_MINUTES ?? 10);
  const intervalMinutes =
    Number.isFinite(parsedInterval) && parsedInterval >= 1
      ? Math.min(1440, Math.round(parsedInterval))
      : 10;
  const enabled = process.env.SURVEY_SYNC_ENABLED !== 'false';
  return { sourceOrigin, password, intervalMinutes, enabled };
}

function loadPersistedStatus(): Partial<SurveySyncStatus> | null {
  if (!fs.existsSync(SYNC_STATUS_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(SYNC_STATUS_PATH, 'utf8')) as Partial<SurveySyncStatus>;
  } catch {
    return null;
  }
}

function savePersistedStatus(status: SurveySyncStatus): void {
  try {
    fs.mkdirSync(path.dirname(SYNC_STATUS_PATH), { recursive: true });
    const tmp = `${SYNC_STATUS_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(status, null, 2), 'utf8');
    fs.renameSync(tmp, SYNC_STATUS_PATH);
  } catch (err) {
    console.warn('[SurveySync] Failed to persist status:', (err as Error).message);
  }
}

function getHolder(): GlobalSyncHolder {
  const cfg = getSyncConfig();
  if (!globalForSync.__etmSurveySync) {
    const persisted = loadPersistedStatus();
    globalForSync.__etmSurveySync = {
      status: {
        enabled: cfg.enabled,
        sourceOrigin: cfg.sourceOrigin,
        intervalMinutes: cfg.intervalMinutes,
        running: false,
        lastSyncAt: persisted?.lastSyncAt ?? null,
        nextSyncAt: persisted?.nextSyncAt ?? null,
        lastStatus: persisted?.lastStatus ?? 'idle',
        lastError: persisted?.lastError ?? null,
        remoteTotal: persisted?.remoteTotal ?? 0,
        addedCount: persisted?.addedCount ?? 0,
        totalCount: persisted?.totalCount ?? 0,
        storageMode: persisted?.storageMode ?? null,
      },
      inFlight: null,
      timer: null,
      bootScheduled: false,
      syncFn: syncRemoteSurveyData,
    };
  }
  // Always refresh callback reference so Next.js HMR never runs a stale pre-reload closure
  globalForSync.__etmSurveySync.syncFn = syncRemoteSurveyData;
  return globalForSync.__etmSurveySync;
}

export function getSurveySyncStatus(): SurveySyncStatus {
  const cfg = getSyncConfig();
  const holder = getHolder();
  return {
    ...holder.status,
    enabled: cfg.enabled,
    sourceOrigin: cfg.sourceOrigin,
    intervalMinutes: cfg.intervalMinutes,
    running: holder.inFlight !== null,
  };
}

async function fetchRemoteResponses(
  origin: string,
  password: string
): Promise<UpsertSurveyRecordInput[]> {
  // 1. Authenticate against remote tRPC admin.login
  const loginRes = await fetch(`${origin}/api/trpc/admin.login?batch=1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ '0': { json: { password } } }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });

  if (!loginRes.ok) {
    throw new Error(`原站登录接口返回 HTTP ${loginRes.status}`);
  }
  const loginJson = (await loginRes.json()) as any;
  const token: string | undefined = loginJson?.[0]?.result?.data?.json?.token;
  if (!token) {
    const remoteMsg = loginJson?.[0]?.error?.json?.message;
    throw new Error(remoteMsg ? `原站认证失败: ${remoteMsg}` : '原站登录未返回有效 Token');
  }

  // 2. Fetch full dashboard responses JSON
  const inputParam = encodeURIComponent(JSON.stringify({ '0': { json: null } }));
  const dashRes = await fetch(
    `${origin}/api/trpc/admin.dashboard?batch=1&input=${inputParam}`,
    {
      method: 'GET',
      headers: { 'x-admin-token': token },
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!dashRes.ok) {
    throw new Error(`原站数据接口返回 HTTP ${dashRes.status}`);
  }
  const dashJson = (await dashRes.json()) as any;
  const payload = dashJson?.[0]?.result?.data?.json;
  const responses = payload?.responses;
  if (!Array.isArray(responses)) {
    throw new Error('原站返回数据结构异常，缺少 responses 数组');
  }

  return responses.map((r: any) => ({
    receiptCode: String(r.receiptCode || '').trim(),
    answers: (r.answers || {}) as SurveyAnswers,
    otherTexts: (r.otherTexts || {}) as SurveyOtherTexts,
    durationSeconds: Number(r.durationSeconds) || 0,
    submittedAt: String(r.submittedAt || new Date().toISOString()),
    userAgent: 'synced-from-wenjuan-tmjyj',
  }));
}

export async function syncRemoteSurveyData(reason = 'manual'): Promise<SurveySyncStatus> {
  const holder = getHolder();
  if (holder.inFlight) {
    return holder.inFlight;
  }

  const cfg = getSyncConfig();
  const run = async (): Promise<SurveySyncStatus> => {
    const now = new Date();
    const nextAt = new Date(now.getTime() + cfg.intervalMinutes * 60 * 1000).toISOString();

    try {
      const remoteItems = await fetchRemoteResponses(cfg.sourceOrigin, cfg.password);
      const result = await upsertSurveyResponsesBatch(remoteItems);

      holder.status = {
        enabled: cfg.enabled,
        sourceOrigin: cfg.sourceOrigin,
        intervalMinutes: cfg.intervalMinutes,
        running: false,
        lastSyncAt: now.toISOString(),
        nextSyncAt: cfg.enabled ? nextAt : null,
        lastStatus: 'ok',
        lastError: null,
        remoteTotal: remoteItems.length,
        addedCount: result.addedCount,
        totalCount: result.totalCount,
        storageMode: result.storageMode,
      };
      savePersistedStatus(holder.status);

      console.log(
        `[SurveySync] (${reason}) Synced from ${cfg.sourceOrigin}: remote=${remoteItems.length}, added=${result.addedCount}, total=${result.totalCount} [${result.storageMode}]`
      );
      return holder.status;
    } catch (err) {
      const msg = (err as Error).message || '同步失败';
      holder.status = {
        ...holder.status,
        enabled: cfg.enabled,
        sourceOrigin: cfg.sourceOrigin,
        intervalMinutes: cfg.intervalMinutes,
        running: false,
        lastSyncAt: now.toISOString(),
        nextSyncAt: cfg.enabled ? nextAt : null,
        lastStatus: 'error',
        lastError: msg,
      };
      savePersistedStatus(holder.status);
      console.error(`[SurveySync] (${reason}) Sync failed:`, msg);
      return holder.status;
    } finally {
      holder.inFlight = null;
    }
  };

  holder.inFlight = run();
  return holder.inFlight;
}

/**
 * Starts the built-in background periodic sync timer once per Node.js process.
 * Safe to call repeatedly across Next.js HMR / route invocations.
 */
export function ensureSurveySyncSchedulerStarted(): void {
  const cfg = getSyncConfig();
  if (!cfg.enabled) return;

  const holder = getHolder();
  const intervalMs = cfg.intervalMinutes * 60 * 1000;

  if (!holder.timer) {
    holder.timer = setInterval(() => {
      holder.syncFn('scheduled').catch(() => {});
    }, intervalMs);
    if (typeof holder.timer.unref === 'function') {
      holder.timer.unref();
    }
    const nextAt = new Date(Date.now() + intervalMs).toISOString();
    holder.status.nextSyncAt = nextAt;
    console.log(
      `[SurveySync] Background scheduler started: every ${cfg.intervalMinutes} min from ${cfg.sourceOrigin}`
    );
  }

  // Also kick off a non-blocking initial sync shortly after boot if last sync is older than interval
  if (!holder.bootScheduled) {
    holder.bootScheduled = true;
    const lastMs = holder.status.lastSyncAt ? new Date(holder.status.lastSyncAt).getTime() : 0;
    const isStale = !lastMs || Date.now() - lastMs >= intervalMs;
    if (isStale) {
      const t = setTimeout(() => {
        holder.syncFn('boot').catch(() => {});
      }, 2500);
      if (typeof t.unref === 'function') t.unref();
    }
  }
}

/**
 * Non-blocking stale-while-revalidate trigger when viewers open /admin/survey or /survey/view.
 */
export function triggerBackgroundSyncIfStale(): void {
  ensureSurveySyncSchedulerStarted();
  const cfg = getSyncConfig();
  if (!cfg.enabled) return;
  const holder = getHolder();
  if (holder.inFlight) return;
  const lastMs = holder.status.lastSyncAt ? new Date(holder.status.lastSyncAt).getTime() : 0;
  const intervalMs = cfg.intervalMinutes * 60 * 1000;
  if (!lastMs || Date.now() - lastMs >= intervalMs) {
    syncRemoteSurveyData('stale-revalidate').catch(() => {});
  }
}
