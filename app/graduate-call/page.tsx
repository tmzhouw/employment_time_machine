import type { Metadata } from 'next';
import { getGraduateCallerSession } from '@/lib/graduate-auth';
import { listAllGraduates } from '@/lib/graduate-db';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';
import {
  GraduateCallerClient,
  type CallerProgressSummary,
} from '@/components/Graduate/GraduateCallerClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '2026届高校毕业生电话回访工作台 · 天门市人社局',
  description: '2026届高校毕业生离校未就业实名制服务电话回访与就业去向登记系统',
  robots: { index: false, follow: false },
};

export default async function GraduateCallPage({
  searchParams,
}: {
  searchParams: Promise<{ idCard?: string }>;
}) {
  const session = await getGraduateCallerSession();
  const sp = await searchParams;
  let summary: CallerProgressSummary | null = null;

  if (session) {
    try {
      const { records } = await listAllGraduates();
      const analytics = computeGraduateAnalytics(records);
      const myStat = analytics.callerStats.find((c) => c.callerName === session.callerName);
      summary = {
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
      };
    } catch (err) {
      console.error('[/graduate-call] Failed to load initial summary:', err);
    }
  }

  return (
    <GraduateCallerClient
      initialCallerName={session?.callerName ?? null}
      initialSummary={summary}
      initialIdCard={typeof sp?.idCard === 'string' ? sp.idCard : null}
    />
  );
}
