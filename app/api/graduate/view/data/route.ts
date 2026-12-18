import { NextResponse } from 'next/server';
import { isGraduateViewAuthenticated } from '@/lib/graduate-auth';
import { listAllGraduates } from '@/lib/graduate-db';
import { findGraduateTemplatePath } from '@/lib/graduate-excel';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  const authed = await isGraduateViewAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: '请先输入密码验证身份' }, { status: 401 });
  }

  try {
    const { records, storageMode } = await listAllGraduates();
    const analytics = computeGraduateAnalytics(records);

    // 面向就业局的实时看板：隐藏内部同事坐席工作量排名与个人姓名
    const sanitizedAnalytics = {
      ...analytics,
      callerStats: [],
    };
    const sanitizedRecords = records.map((r) => ({
      ...r,
      callerName: r.callerName ? '就业局回访专员' : '',
      lockedBy: null,
      lockedUntil: null,
      followupMeta: {
        ...(r.followupMeta || {}),
        callHistory: Array.isArray(r.followupMeta?.callHistory)
          ? r.followupMeta.callHistory.map((h) => ({ ...h, callerName: '回访专员' }))
          : [],
      },
    }));

    return NextResponse.json(
      {
        analytics: sanitizedAnalytics,
        records: sanitizedRecords,
        storageMode,
        hasTemplate: Boolean(findGraduateTemplatePath()),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[GET /api/graduate/view/data] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '读取毕业生回访看板数据失败' },
      { status: 500 }
    );
  }
}
