import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { listAllGraduates } from '@/lib/graduate-db';
import { findGraduateTemplatePath } from '@/lib/graduate-excel';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';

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
    const { records, storageMode } = await listAllGraduates();
    const analytics = computeGraduateAnalytics(records);

    return NextResponse.json(
      {
        analytics,
        records,
        storageMode,
        hasTemplate: Boolean(findGraduateTemplatePath()),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[GET /api/admin/graduates] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '读取毕业生回访管理数据失败' },
      { status: 500 }
    );
  }
}
