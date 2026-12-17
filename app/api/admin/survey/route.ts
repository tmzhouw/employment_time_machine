import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { listAllSurveyResponses } from '@/lib/survey-db';
import { computeSurveyAnalytics } from '@/lib/survey-schema';
import {
  getSurveySyncStatus,
  syncRemoteSurveyData,
  triggerBackgroundSyncIfStale,
} from '@/lib/survey-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const wantsSync = request.nextUrl.searchParams.get('sync') === '1';
    if (wantsSync) {
      const current = getSurveySyncStatus();
      const lastMs = current.lastSyncAt ? new Date(current.lastSyncAt).getTime() : 0;
      if (!lastMs || Date.now() - lastMs >= 10_000) {
        await syncRemoteSurveyData('admin-refresh').catch(() => {});
      }
    } else {
      triggerBackgroundSyncIfStale();
    }

    const { records, storageMode } = await listAllSurveyResponses();
    const analytics = computeSurveyAnalytics(records);
    return NextResponse.json(
      {
        analytics,
        responses: records,
        storageMode,
        syncStatus: getSurveySyncStatus(),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/admin/survey] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '读取问卷统计数据失败' },
      { status: 500 }
    );
  }
}
