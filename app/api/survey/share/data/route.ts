import { NextRequest, NextResponse } from 'next/server';
import { isSurveyShareAuthenticated } from '@/lib/survey-share-auth';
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
  const authed = await isSurveyShareAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: '未验证访问密码或会话已过期' }, { status: 401 });
  }

  try {
    const wantsSync = request.nextUrl.searchParams.get('sync') === '1';
    if (wantsSync) {
      const current = getSurveySyncStatus();
      const lastMs = current.lastSyncAt ? new Date(current.lastSyncAt).getTime() : 0;
      // Avoid hammering remote server on rapid double-clicks (< 10s), otherwise sync live before returning
      if (!lastMs || Date.now() - lastMs >= 10_000) {
        await syncRemoteSurveyData('share-refresh').catch(() => {});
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
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[GET /api/survey/share/data] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '读取问卷数据失败' },
      { status: 500 }
    );
  }
}
