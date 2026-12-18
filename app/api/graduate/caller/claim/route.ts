import { NextRequest, NextResponse } from 'next/server';
import { getGraduateCallerSession } from '@/lib/graduate-auth';
import { claimNextGraduate, listAllGraduates } from '@/lib/graduate-db';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const session = await getGraduateCallerSession();
  if (!session) {
    return NextResponse.json({ error: '请先输入口令与姓名登录坐席工作台' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const preferDifficulty = Boolean(body?.preferDifficulty);
    const poolMode = body?.poolMode === 'retry_only' ? 'retry_only' : 'pending_first';
    const excludeIdCard = typeof body?.excludeIdCard === 'string' ? body.excludeIdCard : undefined;

    const record = await claimNextGraduate(session.callerName, {
      preferDifficulty,
      poolMode,
      excludeIdCard,
    });

    const { records } = await listAllGraduates();
    const analytics = computeGraduateAnalytics(records);
    const myStat = analytics.callerStats.find((c) => c.callerName === session.callerName);

    return NextResponse.json(
      {
        record,
        summary: {
          totalRoster: analytics.totalRoster,
          pendingCount: analytics.pendingCount,
          retryCount: analytics.retryCount,
          completedCount: analytics.completedCount,
          unreachableCount: analytics.unreachableCount,
          settledCount: analytics.settledCount,
          completionRate: analytics.completionRate,
          difficultyTotal: analytics.difficultyTotal,
          difficultyCompleted: analytics.difficultyCompleted,
          difficultyRemaining: Math.max(
            0,
            analytics.difficultyTotal - analytics.difficultyCompleted - analytics.difficultyUnreachable
          ),
          myTodayCount: myStat?.todayCount ?? 0,
          myTotalHandled: myStat?.totalHandled ?? 0,
          myCompleted: myStat?.completed ?? 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[POST /api/graduate/caller/claim] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '领取下一位毕业生失败' },
      { status: 500 }
    );
  }
}
