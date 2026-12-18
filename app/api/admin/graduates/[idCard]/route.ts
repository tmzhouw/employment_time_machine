import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { resetGraduateRecord } from '@/lib/graduate-db';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ idCard: string }> }
) {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const { idCard } = await context.params;
    const cleanId = decodeURIComponent(idCard || '').trim().toUpperCase();
    if (!cleanId) {
      return NextResponse.json({ error: '缺少身份证号参数' }, { status: 400 });
    }

    const updated = await resetGraduateRecord(cleanId);
    if (!updated) {
      return NextResponse.json({ error: '未找到该毕业生记录' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, record: updated });
  } catch (err) {
    console.error('[DELETE /api/admin/graduates/[idCard]] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '重置回访状态失败' },
      { status: 500 }
    );
  }
}
