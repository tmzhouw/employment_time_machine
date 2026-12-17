import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { listAllSurveyResponses } from '@/lib/survey-db';
import { computeSurveyAnalytics } from '@/lib/survey-schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const { records, storageMode } = await listAllSurveyResponses();
    const analytics = computeSurveyAnalytics(records);
    return NextResponse.json(
      {
        analytics,
        responses: records,
        storageMode,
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
